package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"regexp"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── So tiền điện thu của khách với hóa đơn điện lực ─────────────

// averageOf làm tròn xuống, để lấy giá này thu của khách thì không bao giờ vượt hóa đơn.
func averageOf(b repo.UtilityBill) int64 { return int64(math.Floor(float64(b.Amount) / b.Usage)) }

type priceOver struct {
	price, average int64
	month          day.Day
}

func (o priceOver) text() string {
	return fmt.Sprintf("Giá điện đang thu là %s/kWh, cao hơn giá bình quân %s/kWh trên hóa đơn tháng %s.", vnd(o.price), vnd(o.average), o.month.VN()[3:])
}

// electricOver trả nil khi giá đang thu không cao hơn hóa đơn điện gần nhất, hoặc chưa có hóa đơn để so.
func electricOver(ctx context.Context, q *repo.Queries) (*priceOver, error) {
	bill, err := q.LatestUtilityBill(ctx, "ELECTRIC")
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	c, e2 := q.GetSettings(ctx)
	if err := errors.Join(err, e2); err != nil {
		return nil, err
	}
	if c.ElectricUnitPrice == nil || *c.ElectricUnitPrice <= averageOf(bill) {
		return nil, nil
	}
	return &priceOver{*c.ElectricUnitPrice, averageOf(bill), bill.Month}, nil
}

type ElectricPriceInput struct {
	Price int64 `json:"price" binding:"min=0,max=1000000"`
}

// UseBillPrice lấy giá bình quân của hóa đơn gần nhất làm giá thu. Chỉ để đặt lần đầu hoặc hạ giá: tăng giá phải báo khách trước nên làm ở Cấu hình.
func (s *Service) UseBillPrice(ctx context.Context, actor *Actor, in ElectricPriceInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		c, e1 := q.LockSettings(ctx)
		bill, e2 := q.LatestUtilityBill(ctx, "ELECTRIC")
		if err := errors.Join(e1, e2); err != nil {
			return Log{}, err
		}
		// Giá trên màn hình phải đúng với hóa đơn lúc bấm.
		if averageOf(bill) != in.Price {
			return Log{}, apperr.Stale
		}
		from := ""
		if c.ElectricUnitPrice != nil {
			if *c.ElectricUnitPrice <= in.Price {
				return Log{}, apperr.Bad("Giá đang thu không cao hơn hóa đơn. Muốn tăng giá, hãy báo khách trước rồi sửa ở Cấu hình.")
			}
			from = "từ " + vnd(*c.ElectricUnitPrice) + " "
		}
		return Log{Action: "UPDATE", Entity: "settings", EntityID: 1, Summary: fmt.Sprintf("Đổi giá điện %sthành %s/kWh theo hóa đơn điện tháng %s", from, vnd(in.Price), bill.Month.VN()[3:])}, q.SetElectricPrice(ctx, &in.Price)
	})
}

type charged struct {
	lines  int64
	usage  float64
	amount int64
}

var readingSpan = regexp.MustCompile(`(\d{2})/(\d{2})/(\d{4}) – (\d{2})/(\d{2})/(\d{4})`)

// electricByMonth gom tiền điện đã lên phiếu theo tháng dùng điện: lấy ngày giữa kỳ, vì kỳ ghi hiếm khi trùng tháng dương lịch.
func electricByMonth(ctx context.Context, q *repo.Queries) (map[day.Day]charged, error) {
	items, err := q.ElectricItems(ctx)
	out := map[day.Day]charged{}
	for _, i := range items {
		m := readingSpan.FindStringSubmatch(i.Description)
		if m == nil {
			continue
		}
		from, to := day.Day(m[3]+"-"+m[2]+"-"+m[1]), day.Day(m[6]+"-"+m[5]+"-"+m[4])
		month := from.Add(day.Between(from, to) / 2).MonthStart()
		c := out[month]
		out[month] = charged{c.lines + 1, math.Round((c.usage+i.Quantity)*100) / 100, c.amount + i.Amount}
	}
	return out, err
}

// BillCheck so tiền điện đã tính cho khách với hóa đơn cả tòa. Khách thuê tháng chỉ dùng một phần số điện, nên mức được thu
// là số kWh của khách nhân giá bình quân trên hóa đơn.
type BillCheck struct {
	Usage   float64 `json:"usage"`
	Amount  int64   `json:"amount"`
	Allowed int64   `json:"allowed"`
	Over    int64   `json:"over"`     // phần thu dư, 0 khi không dư
	TooMuch bool    `json:"too_much"` // số kWh tính cho khách nhiều hơn cả tòa: có thể ghi nhầm chỉ số hoặc hóa đơn
}

func compareBill(b repo.UtilityBill, c charged) *BillCheck {
	v := &BillCheck{Usage: c.usage, Amount: c.amount, Allowed: int64(math.Round(c.usage * float64(b.Amount) / b.Usage)), TooMuch: c.usage > b.Usage}
	// Mỗi dòng phiếu làm tròn riêng nên cho lệch 1 đồng mỗi dòng.
	if over := c.amount - v.Allowed; over > c.lines {
		v.Over = over
	}
	return v
}

// ───────────── Ảnh đồng hồ ─────────────

// UploadMeterPhoto gắn ảnh vào một lần ghi chỉ số, thay ảnh cũ nếu có. kind là ELECTRIC hoặc WATER.
func (s *Service) UploadMeterPhoto(ctx context.Context, actor *Actor, readingID int64, kind string, body io.Reader) error {
	name := map[string]string{"ELECTRIC": "điện", "WATER": "nước"}[kind]
	if name == "" {
		return apperr.Bad("Hãy chọn đồng hồ điện hoặc đồng hồ nước.")
	}
	data, mime, isImage, err := s.readUpload(body)
	if err != nil {
		return err
	}
	if !isImage {
		return apperr.Bad("Ảnh đồng hồ phải là JPG, PNG hoặc WebP.")
	}
	id := uuid.NewString()
	if err := s.store.Put(ctx, id, s.files.Seal(data, id)); err != nil {
		return err
	}
	var old *string
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		r, err := q.GetReading(ctx, readingID)
		if err != nil {
			return Log{}, err
		}
		if err := q.InsertFile(ctx, repo.InsertFileParams{ID: id, BookingID: &r.BookingID, Kind: "METER", Mime: mime, Size: int64(len(data))}); err != nil {
			return Log{}, err
		}
		if old = r.ElectricPhoto; kind == "WATER" {
			old, err = r.WaterPhoto, q.SetWaterPhoto(ctx, repo.SetWaterPhotoParams{ID: r.ID, WaterPhoto: &id})
		} else {
			err = q.SetElectricPhoto(ctx, repo.SetElectricPhotoParams{ID: r.ID, ElectricPhoto: &id})
		}
		if err == nil && old != nil {
			err = q.DeleteFile(ctx, *old)
		}
		return Log{Action: "UPLOAD", Entity: "bookings", EntityID: r.BookingID, Summary: "Tải lên ảnh đồng hồ " + name + " ngày " + r.ReadDate.VN()}, err
	})
	if err != nil {
		_ = s.store.Delete(context.WithoutCancel(ctx), id)
		return err
	}
	if old != nil {
		return s.store.Delete(ctx, *old)
	}
	return nil
}

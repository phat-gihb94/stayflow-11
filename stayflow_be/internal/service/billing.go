package service

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strconv"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// File này chỉ có phép tính thuần, không đụng database, để kiểm thử được từng con số.

type Tier struct {
	MaxNights int   `json:"max_nights"`
	Percent   int64 `json:"percent"`
}

func parseTiers(raw []byte) (tiers []Tier, err error) {
	err = json.Unmarshal(raw, &tiers)
	return
}

type item struct {
	Type, Description string
	Quantity          float64
	UnitPrice, Amount int64
	Old, New          *float64
	NoTax             bool // số tiền cuối cùng, không tính thêm thuế
	Goods             bool // hàng bán từ kho, khai thuế riêng với dịch vụ
}

func sum(items []item) (total int64) {
	for _, i := range items {
		total += i.Amount
	}
	return
}

// monthCharge tính tiền phòng dài hạn của tháng chứa month.
// Ở trọn tháng = 100%. Tháng lẻ tính theo bậc số đêm; đúng mốc 7, 14, 21 thuộc bậc thấp hơn.
func monthCharge(price int64, tiers []Tier, checkIn, checkOut, month day.Day) (nights int, percent, amount int64) {
	start, end := month.MonthStart(), month.NextMonth()
	from, to := day.Max(checkIn, start), day.Min(checkOut, end)
	if nights = day.Between(from, to); nights <= 0 {
		return 0, 0, 0
	}
	percent = 100
	if from != start || to != end {
		for _, t := range tiers {
			if nights <= t.MaxNights {
				percent = t.Percent
				break
			}
		}
	}
	return nights, percent, (price*percent + 50) / 100
}

// rentAt là giá thuê của tháng chứa month. Phụ lục đổi giá từ một tháng về sau, nên tháng trước đó vẫn tính giá cũ.
// renewals xếp mới nhất đứng đầu.
func rentAt(b repo.Booking, renewals []repo.BookingRenewal, month day.Day) int64 {
	price := *b.MonthlyPrice
	for _, r := range renewals {
		if r.CancelledAt == nil && r.NewPrice != r.OldPrice && r.PriceFrom > month.MonthStart() {
			price = r.OldPrice
		}
	}
	return price
}

var billedMonth = regexp.MustCompile(`tháng (\d{2})/(\d{4})(?: \((\d+) đêm, \d+%\))?`)

// extraRent: tháng trả phòng đã lập phiếu theo số đêm cũ, sau đó khách ở thêm. Trả về phần còn thiếu của các tháng trước before.
func extraRent(b repo.Booking, tiers []Tier, renewals []repo.BookingRenewal, billed []repo.BilledRentRow, before day.Day) (out []item) {
	type done struct {
		nights int
		amount int64
	}
	months := map[day.Day]done{}
	for _, r := range billed {
		m := billedMonth.FindStringSubmatch(r.Description)
		if m == nil {
			continue
		}
		month := day.Day(m[2] + "-" + m[1] + "-01")
		n, _ := strconv.Atoi(m[3]) // biểu thức chỉ nhận chữ số
		if m[3] == "" {
			n = 31 // không ghi số đêm là đã tính trọn tháng
		}
		d := months[month]
		months[month] = done{max(d.nights, n), d.amount + r.Amount}
	}
	for month := b.CheckIn.MonthStart(); month < before; month = month.NextMonth() {
		d, ok := months[month]
		nights, percent, amount := monthCharge(rentAt(b, renewals, month), tiers, b.CheckIn, b.CheckOut, month)
		if more := amount - d.amount; ok && nights > d.nights && more > 0 {
			out = append(out, item{Type: "ROOM", Description: fmt.Sprintf("Tiền phòng ở thêm tháng %s (%d đêm, %d%%)", month.VN()[3:], nights, percent), Quantity: 1, UnitPrice: more, Amount: more})
		}
	}
	return
}

func roomItem(b repo.Booking, tiers []Tier, renewals []repo.BookingRenewal, month day.Day) (item, bool) {
	nights, percent, amount := monthCharge(rentAt(b, renewals, month), tiers, b.CheckIn, b.CheckOut, month)
	if nights == 0 {
		return item{}, false
	}
	desc := "Tiền phòng tháng " + month.VN()[3:]
	if percent != 100 {
		desc += fmt.Sprintf(" (%d đêm, %d%%)", nights, percent)
	}
	return item{Type: "ROOM", Description: desc, Quantity: 1, UnitPrice: amount, Amount: amount}, true
}

// utilityItems tính điện nước từ chỉ số đã tính tiền lần trước (after) tới chỉ số mới nhất.
// Đoạn giữa OLD_END và NEW_START là lúc thay đồng hồ hoặc chuyển phòng nên bỏ qua.
func utilityItems(readings []repo.MeterReading, after int64, electricPrice, waterPrice *int64) (items []item, last *int64, err error) {
	for i := 1; i < len(readings); i++ {
		a, b := readings[i-1], readings[i]
		if b.ID <= after {
			continue
		}
		last = ptr(b.ID)
		if b.Kind == "NEW_START" {
			continue
		}
		for _, u := range []struct {
			kind, name, unit string
			from, to         float64
			price            *int64
		}{{"ELECTRIC", "Tiền điện", "kWh", a.Electric, b.Electric, electricPrice}, {"WATER", "Tiền nước", "m³", a.Water, b.Water, waterPrice}} {
			used := math.Round((u.to-u.from)*100) / 100
			if used <= 0 {
				continue
			}
			if u.price == nil {
				return nil, nil, apperr.Bad("Chưa có đơn giá điện nước. Hãy nhập trong mục Cấu hình trước khi chốt.")
			}
			items = append(items, item{Type: u.kind, Description: fmt.Sprintf("%s %s – %s (%s)", u.name, a.ReadDate.VN(), b.ReadDate.VN(), u.unit),
				Quantity: used, UnitPrice: *u.price, Amount: int64(math.Round(used * float64(*u.price))), Old: ptr(u.from), New: ptr(u.to)})
		}
	}
	return items, last, nil
}

// dailyUse là mức dùng mỗi ngày của đoạn đo gần nhất dài ít nhất 5 ngày; chưa có thì trả 0.
func dailyUse(readings []repo.MeterReading) (electric, water float64) {
	for i := len(readings) - 1; i > 0; i-- {
		a, b := readings[i-1], readings[i]
		if days := day.Between(a.ReadDate, b.ReadDate); b.Kind != "NEW_START" && days >= 5 {
			return (b.Electric - a.Electric) / float64(days), (b.Water - a.Water) / float64(days)
		}
	}
	return 0, 0
}

type Night struct {
	Date  day.Day `json:"date"`
	Price int64   `json:"price"`
	Label string  `json:"label,omitempty"`
}

// nightPrices: giá riêng theo ngày (lễ, Tết) > giá cuối tuần > giá ngày thường.
func nightPrices(room repo.Room, rates []repo.RoomRate, weekend []int32, from, to day.Day) (nights []Night) {
	special := map[day.Day]repo.RoomRate{}
	for _, r := range rates {
		special[r.Date] = r
	}
	for d := from; d < to; d = d.Add(1) {
		n := Night{Date: d, Price: room.DailyPrice}
		for _, w := range weekend {
			if int(w) == d.Weekday() {
				n.Price, n.Label = room.WeekendPrice, "Cuối tuần"
			}
		}
		if r, ok := special[d]; ok {
			n.Price, n.Label = r.Price, r.Label
			if n.Label == "" {
				n.Label = "Giá riêng"
			}
		}
		nights = append(nights, n)
	}
	return
}

// stayItems gộp các đêm liền nhau cùng giá thành một dòng hóa đơn.
func stayItems(nights []repo.BookingNight) (items []item) {
	for i := 0; i < len(nights); {
		j := i
		for j < len(nights) && nights[j].Price == nights[i].Price && nights[j].Date == nights[i].Date.Add(j-i) {
			j++
		}
		n := int64(j - i)
		items = append(items, item{Type: "ROOM", Quantity: float64(n), UnitPrice: nights[i].Price, Amount: n * nights[i].Price,
			Description: fmt.Sprintf("Tiền phòng %s – %s", nights[i].Date.VN(), nights[i].Date.Add(j-i).VN())})
		i = j
	}
	return
}

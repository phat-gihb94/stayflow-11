package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"golang.org/x/text/unicode/norm"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// Tài sản trong phòng đi theo ba bước: danh sách của phòng, bản bàn giao chép lại lúc khách nhận phòng, rồi đối chiếu bản đó lúc trả phòng.

const (
	maxRoomAssets = 100
	// Kiểm tra trước lúc trả phòng quá lâu thì đồ đạc có thể đã khác.
	assetCheckFresh = 48 * time.Hour
)

var issueNames = map[string]string{"DAMAGED": "hỏng", "LOST": "mất"}

// assetKey để so hai món có trùng tên không, bỏ qua chữ hoa và khoảng trắng thừa.
func assetKey(name string) string {
	return strings.ToLower(strings.Join(strings.Fields(norm.NFC.String(name)), " "))
}

// ───────────── Danh sách của phòng ─────────────

type RoomAssets struct {
	Version int32                    `json:"version"`
	Items   []repo.ListRoomAssetsRow `json:"items"`
}

func (s *Service) ListRoomAssets(ctx context.Context, _ *Actor, roomID int64) (*RoomAssets, error) {
	room, err := s.q.GetRoom(ctx, roomID)
	if err != nil {
		return nil, err
	}
	items, err := s.q.ListRoomAssets(ctx, roomID)
	return &RoomAssets{Version: room.AssetsVersion, Items: items}, err
}

type AssetInput struct {
	ID        int64  `json:"id"` // 0 là món mới
	Name      string `json:"name" binding:"required,max=80"`
	NameEn    string `json:"name_en" binding:"max=80"`
	Quantity  int32  `json:"quantity" binding:"min=1,max=999"`
	Condition string `json:"condition" binding:"required,oneof=NEW GOOD WORN FAULTY"`
	Price     int64  `json:"price" binding:"min=0,max=1000000000"`
	Note      string `json:"note" binding:"max=200"`
}

type RoomAssetsInput struct {
	Version int32        `json:"version"`
	Items   []AssetInput `json:"items" binding:"max=100,dive"`
}

// SaveRoomAssets lưu cả bảng một lần: món không còn trong bảng thì xóa. Biên bản đã lập không đổi theo.
func (s *Service) SaveRoomAssets(ctx context.Context, actor *Actor, roomID int64, in RoomAssetsInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, roomID)
		if err != nil {
			return Log{}, err
		}
		if room.AssetsVersion != in.Version {
			return Log{}, apperr.Stale
		}
		old, err := q.ListRoomAssets(ctx, roomID)
		if err != nil {
			return Log{}, err
		}
		mine := map[int64]bool{}
		for _, a := range old {
			mine[a.ID] = true
		}
		seen, keep := map[string]bool{}, []int64{}
		for i := range in.Items {
			a := &in.Items[i]
			a.Name, a.NameEn, a.Note = strings.Join(strings.Fields(a.Name), " "), strings.TrimSpace(a.NameEn), strings.TrimSpace(a.Note)
			key := assetKey(a.Name)
			switch {
			case key == "":
				return Log{}, apperr.Field(fmt.Sprintf("items.%d.name", i), "Hãy nhập tên món.")
			case seen[key]:
				return Log{}, apperr.Field(fmt.Sprintf("items.%d.name", i), "Món “"+a.Name+"” bị ghi hai lần. Hãy gộp lại và sửa số lượng.")
			case a.ID != 0 && !mine[a.ID]:
				return Log{}, apperr.Stale
			}
			seen[key] = true
			if a.ID != 0 {
				keep = append(keep, a.ID)
				delete(mine, a.ID) // cùng một món gửi hai lần thì lần sau bị chặn
			}
		}
		if err := q.KeepRoomAssets(ctx, repo.KeepRoomAssetsParams{RoomID: roomID, Ids: keep}); err != nil {
			return Log{}, err
		}
		for i, a := range in.Items {
			if a.ID == 0 {
				err = q.InsertRoomAsset(ctx, repo.InsertRoomAssetParams{RoomID: roomID, Position: int32(i), Name: a.Name, NameEn: a.NameEn, Quantity: a.Quantity, Condition: a.Condition, Price: a.Price, Note: a.Note})
			} else {
				err = q.UpdateRoomAsset(ctx, repo.UpdateRoomAssetParams{ID: a.ID, RoomID: roomID, Position: int32(i), Name: a.Name, NameEn: a.NameEn, Quantity: a.Quantity, Condition: a.Condition, Price: a.Price, Note: a.Note})
			}
			if err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "UPDATE", Entity: "rooms", EntityID: roomID, Summary: fmt.Sprintf("Sửa danh sách tài sản phòng %s: %d món, trước đó %d món", room.RoomNumber, len(in.Items), len(old))}, q.BumpRoomAssets(ctx, roomID)
	})
}

type CopyAssetsInput struct {
	RoomIDs []int64 `json:"room_ids" binding:"required,min=1,max=100"`
	Update  bool    `json:"update"` // sửa cả tên tiếng Anh, số lượng, giá đền của món trùng tên
}

type CopyAssetsResult struct {
	Rooms   int `json:"rooms"`
	Added   int `json:"added"`
	Updated int `json:"updated"`
}

// CopyRoomAssets chỉ thêm món còn thiếu, không xóa món nào của phòng nhận. Ghi chú và lỗi của phòng gốc không mang theo.
func (s *Service) CopyRoomAssets(ctx context.Context, actor *Actor, roomID int64, in CopyAssetsInput) (*CopyAssetsResult, error) {
	out := &CopyAssetsResult{}
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		from, err := q.GetRoom(ctx, roomID)
		if err != nil {
			return Log{}, err
		}
		source, err := q.ListRoomAssets(ctx, roomID)
		if err != nil {
			return Log{}, err
		}
		if len(source) == 0 {
			return Log{}, apperr.Bad("Phòng này chưa có món nào để chép.")
		}
		var names []string
		done := map[int64]bool{roomID: true}
		for _, id := range in.RoomIDs {
			if done[id] {
				continue
			}
			done[id] = true
			room, err := q.LockRoom(ctx, id)
			if err != nil {
				return Log{}, err
			}
			have, err := q.ListRoomAssets(ctx, id)
			if err != nil {
				return Log{}, err
			}
			by := map[string]repo.ListRoomAssetsRow{}
			for _, a := range have {
				by[assetKey(a.Name)] = a
			}
			next := int32(len(have))
			for _, a := range source {
				if x, ok := by[assetKey(a.Name)]; ok {
					if !in.Update || (x.NameEn == a.NameEn && x.Quantity == a.Quantity && x.Price == a.Price) {
						continue
					}
					err = q.UpdateRoomAsset(ctx, repo.UpdateRoomAssetParams{ID: x.ID, RoomID: id, Position: x.Position, Name: x.Name, NameEn: a.NameEn, Quantity: a.Quantity, Condition: x.Condition, Price: a.Price, Note: x.Note})
					out.Updated++
				} else {
					condition := a.Condition
					if condition == "FAULTY" {
						condition = "GOOD"
					}
					err = q.InsertRoomAsset(ctx, repo.InsertRoomAssetParams{RoomID: id, Position: next, Name: a.Name, NameEn: a.NameEn, Quantity: a.Quantity, Condition: condition, Price: a.Price})
					next++
					out.Added++
				}
				if err != nil {
					return Log{}, err
				}
			}
			if next > maxRoomAssets {
				return Log{}, apperr.Bad(fmt.Sprintf("Phòng %s sẽ có hơn %d món. Hãy bớt món trước khi chép.", room.RoomNumber, maxRoomAssets))
			}
			if err := q.BumpRoomAssets(ctx, id); err != nil {
				return Log{}, err
			}
			names = append(names, room.RoomNumber)
		}
		if len(names) == 0 {
			return Log{}, apperr.Field("room_ids", "Hãy chọn phòng khác phòng này.")
		}
		out.Rooms = len(names)
		return Log{Action: "UPDATE", Entity: "rooms", EntityID: roomID, Summary: fmt.Sprintf("Chép danh sách tài sản phòng %s sang phòng %s: thêm %d món, sửa %d món", from.RoomNumber, strings.Join(names, ", "), out.Added, out.Updated)}, nil
	})
	return out, err
}

// ───────────── Bàn giao ─────────────

// handedOver là những gì khách thật sự nhận: bớt món đang mất chờ mua bù, ghi rõ món đang hỏng chờ sửa.
func handedOver(list []repo.ListRoomAssetsRow) []repo.ListRoomAssetsRow {
	out := []repo.ListRoomAssetsRow{}
	for _, a := range list {
		if a.Quantity -= a.Lost; a.Quantity <= 0 {
			continue
		}
		if n := min(a.Damaged, a.Quantity); n > 0 {
			a.Condition = "FAULTY"
			a.Note = strings.Join(filled(fmt.Sprintf("%d cái đang hỏng, chờ sửa / %d awaiting repair", n, n), a.Note), ". ")
		}
		out = append(out, a)
	}
	return out
}

// handOver chép danh sách của phòng vào booking. Món của phòng trước vẫn giữ để đối chiếu khi chuyển phòng.
func handOver(ctx context.Context, q *repo.Queries, bookingID, roomID int64) (int, error) {
	list, err := q.ListRoomAssets(ctx, roomID)
	if err != nil {
		return 0, err
	}
	if err := q.ClearBookingAssets(ctx, repo.ClearBookingAssetsParams{BookingID: bookingID, RoomID: roomID}); err != nil {
		return 0, err
	}
	list = handedOver(list)
	for _, a := range list {
		if err := q.InsertBookingAsset(ctx, repo.InsertBookingAssetParams{BookingID: bookingID, RoomID: roomID, AssetID: &a.ID, Name: a.Name, NameEn: a.NameEn, Quantity: a.Quantity, Condition: a.Condition, Price: a.Price, Note: a.Note}); err != nil {
			return 0, err
		}
	}
	return len(list), q.ResetAssetsChecked(ctx, bookingID)
}

type BookingAsset struct {
	repo.ListBookingAssetsRow
	Issues []repo.ListAssetIssuesRow `json:"issues"`
}

type BookingAssets struct {
	Items     []BookingAsset `json:"items"`
	Draft     bool           `json:"draft"` // khách chưa nhận phòng: xem trước theo danh sách hiện có của phòng
	Version   int32          `json:"version"`
	RoomCount int            `json:"room_count"` // số món đang có trong danh sách của phòng
	CheckedAt *time.Time     `json:"checked_at"`
	CheckedBy string         `json:"checked_by"`
	Unchecked bool           `json:"unchecked"` // có món cần đối chiếu mà chưa kiểm tra, hoặc kiểm tra đã lâu
}

func unchecked(b repo.Booking, items int) bool {
	return items > 0 && (b.AssetsCheckedAt == nil || time.Since(*b.AssetsCheckedAt) > assetCheckFresh)
}

func bookingAssets(ctx context.Context, q *repo.Queries, id int64) ([]BookingAsset, error) {
	rows, e1 := q.ListBookingAssets(ctx, id)
	issues, e2 := q.ListAssetIssues(ctx, id)
	out, at := make([]BookingAsset, len(rows)), map[int64]int{}
	for i, r := range rows {
		out[i], at[r.ID] = BookingAsset{ListBookingAssetsRow: r, Issues: []repo.ListAssetIssuesRow{}}, i
	}
	for _, x := range issues {
		if i, ok := at[x.BookingAssetID]; ok {
			out[i].Issues = append(out[i].Issues, x)
		}
	}
	return out, errors.Join(e1, e2)
}

func (s *Service) GetBookingAssets(ctx context.Context, _ *Actor, id int64) (*BookingAssets, error) {
	b, err := s.q.GetBooking(ctx, id)
	if err != nil {
		return nil, err
	}
	room, err := s.q.ListRoomAssets(ctx, b.RoomID)
	if err != nil {
		return nil, err
	}
	out := &BookingAssets{Items: []BookingAsset{}, Version: b.Version, RoomCount: len(room), CheckedAt: b.AssetsCheckedAt}
	if b.Status == "CONFIRMED" {
		out.Draft = true
		for _, a := range handedOver(room) {
			out.Items = append(out.Items, BookingAsset{Issues: []repo.ListAssetIssuesRow{}, ListBookingAssetsRow: repo.ListBookingAssetsRow{ID: a.ID, BookingID: id, RoomID: a.RoomID, RoomNumber: b.RoomNumber, Name: a.Name, NameEn: a.NameEn, Quantity: a.Quantity, Condition: a.Condition, Price: a.Price, Note: a.Note}})
		}
		return out, nil
	}
	if out.Items, err = bookingAssets(ctx, s.q, id); err != nil {
		return nil, err
	}
	out.Unchecked = b.Status == "CHECKED_IN" && unchecked(repo.Booking{AssetsCheckedAt: b.AssetsCheckedAt}, len(out.Items))
	if b.AssetsCheckedBy != nil {
		out.CheckedBy, err = s.q.UserName(ctx, *b.AssetsCheckedBy)
	}
	return out, err
}

// RefreshHandover lấy lại danh sách mới của phòng, khi lúc nhận phòng chưa lập danh sách hoặc vừa sửa lại.
func (s *Service) RefreshHandover(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CHECKED_IN" {
			return Log{}, apperr.Bad("Chỉ lấy lại danh sách khi khách đang ở.")
		}
		list, err := bookingAssets(ctx, q, id)
		if err != nil {
			return Log{}, err
		}
		for _, a := range list {
			if a.RoomID == b.RoomID && len(a.Issues) > 0 {
				return Log{}, apperr.Bad("Đã ghi món hỏng hoặc mất. Hãy bỏ các món đó trước rồi mới lấy lại danh sách.")
			}
		}
		n, err := handOver(ctx, q, id, b.RoomID)
		if err == nil && n == 0 {
			err = apperr.Bad("Phòng này chưa có danh sách tài sản. Hãy lập ở màn hình của phòng trước.")
		}
		return Log{Action: "UPDATE", Entity: "bookings", EntityID: id, Summary: fmt.Sprintf("Lập lại bản bàn giao tài sản booking %s: %d món", b.Code, n)}, err
	})
}

// ───────────── Đối chiếu ─────────────

type AssetIssueInput struct {
	ID       int64  `json:"id" binding:"required"` // món trong bản bàn giao
	Kind     string `json:"kind" binding:"required,oneof=DAMAGED LOST"`
	Quantity int32  `json:"quantity" binding:"min=1,max=999"`
	Amount   int64  `json:"amount" binding:"min=0,max=1000000000"` // cả khoản, 0 là không bắt đền
	Note     string `json:"note" binding:"max=200"`
}

type CheckAssetsInput struct {
	Version int32             `json:"version"`
	Issues  []AssetIssueInput `json:"issues" binding:"max=200,dive"`
}

// damageText là tên khoản trên hóa đơn. itemDetail đọc lại câu này để viết cho khách nước ngoài, nên sửa thì sửa cả hai.
func damageText(kind, name, nameEn string, quantity int32) string {
	out := "Bồi thường " + issueNames[kind] + ": " + name
	if nameEn != "" {
		out += " (" + nameEn + ")"
	}
	if quantity > 1 {
		out += fmt.Sprintf(" × %d", quantity)
	}
	return out
}

// CheckAssets ghi kết quả đối chiếu. Mỗi món hỏng hoặc mất tự thành một khoản bồi thường và một việc bảo trì. Không có món nào nghĩa là đủ và tốt.
func (s *Service) CheckAssets(ctx context.Context, actor *Actor, id int64, in CheckAssetsInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CHECKED_IN" && b.Status != "CHECKED_OUT" {
			return Log{}, apperr.Bad("Chỉ kiểm tra tài sản khi khách đã nhận phòng.")
		}
		if b.Version != in.Version {
			return Log{}, apperr.Stale
		}
		list, err := bookingAssets(ctx, q, id)
		if err != nil {
			return Log{}, err
		}
		if len(list) == 0 {
			return Log{}, apperr.Bad("Booking này chưa có bản bàn giao tài sản.")
		}
		left, by := map[int64]int32{}, map[int64]BookingAsset{}
		for _, a := range list {
			by[a.ID], left[a.ID] = a, a.Quantity
			for _, x := range a.Issues {
				left[a.ID] -= x.Quantity
			}
		}
		total, found := int64(0), []string{}
		for i, x := range in.Issues {
			a, ok := by[x.ID]
			if !ok {
				return Log{}, apperr.Stale
			}
			if x.Quantity > left[x.ID] {
				return Log{}, apperr.Field(fmt.Sprintf("issues.%d.quantity", i), fmt.Sprintf("%s: tối đa %d.", a.Name, max(left[x.ID], 0)))
			}
			left[x.ID] -= x.Quantity
			x.Note = strings.TrimSpace(x.Note)
			issue := repo.InsertAssetIssueParams{BookingAssetID: a.ID, Kind: x.Kind, Quantity: x.Quantity, Note: x.Note}
			if x.Amount > 0 {
				c, err := s.addCharge(ctx, q, b, ChargeInput{Type: "DAMAGE", Description: damageText(x.Kind, a.Name, a.NameEn, x.Quantity), Quantity: 1, UnitPrice: x.Amount})
				if err == nil && b.Status == "CHECKED_OUT" && b.Type == "LONG_TERM" {
					err = billLate(ctx, q, c)
				}
				if err != nil {
					return Log{}, err
				}
				issue.ChargeID = &c.ID
			}
			work := fmt.Sprintf("Hỏng %d cái", x.Quantity)
			if x.Kind == "LOST" {
				work = fmt.Sprintf("Mất %d cái, cần mua bù", x.Quantity)
			}
			m, err := q.CreateMaintenance(ctx, repo.CreateMaintenanceParams{RoomID: &a.RoomID, Equipment: a.Name, Description: strings.Join(filled(work, "Đặt phòng "+b.Code, x.Note), ". ")})
			if err != nil {
				return Log{}, err
			}
			issue.MaintenanceID = &m
			if err := q.InsertAssetIssue(ctx, issue); err != nil {
				return Log{}, err
			}
			total += x.Amount
			found = append(found, fmt.Sprintf("%s %s %d", a.Name, issueNames[x.Kind], x.Quantity))
		}
		summary := "Kiểm tra tài sản booking " + b.Code + ": " + cmp.Or(strings.Join(found, ", "), "đầy đủ")
		if total > 0 {
			summary += ". Bồi thường " + vnd(total)
		}
		return Log{Action: "UPDATE", Entity: "bookings", EntityID: id, Summary: summary}, q.SetAssetsChecked(ctx, repo.SetAssetsCheckedParams{ID: id, By: actor.ID})
	})
}

// billLate: khách theo tháng đã trả phòng thì không còn phiếu kế tiếp, nên khoản phát hiện muộn cộng vào phiếu cuối.
func billLate(ctx context.Context, q *repo.Queries, c repo.BookingCharge) error {
	list, err := q.ListInvoicesOfBooking(ctx, c.BookingID)
	if err != nil {
		return err
	}
	for i := len(list) - 1; i >= 0; i-- {
		if list[i].Status == "VOID" {
			continue
		}
		id := list[i].ID
		if err := errors.Join(q.AddInvoiceItem(ctx, itemParams(id, chargeItem(c))), q.BillCharge(ctx, repo.BillChargeParams{ID: c.ID, InvoiceID: &id})); err != nil {
			return err
		}
		_, err = q.RefreshInvoice(ctx, id)
		return err
	}
	return apperr.Bad("Khách đã trả phòng và không còn hóa đơn nào để cộng tiền bồi thường. Hãy để số tiền bằng 0.")
}

// RemoveAssetIssue bỏ một món ghi nhầm. Tiền đã vào hóa đơn thì thêm dòng trừ lại, không xóa dòng cũ.
func (s *Service) RemoveAssetIssue(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		bookingID, err := q.AssetIssueBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		b, err := q.LockBooking(ctx, bookingID)
		if err != nil {
			return Log{}, err
		}
		x, err := q.GetAssetIssue(ctx, id) // đọc lại sau khi khóa, phòng hai người cùng bấm
		if err != nil {
			return Log{}, err
		}
		if x.ChargeID != nil {
			c, err := q.GetCharge(ctx, *x.ChargeID)
			if err != nil {
				return Log{}, err
			}
			if c.InvoiceID != nil {
				if err := reverseCharge(ctx, q, c); err != nil {
					return Log{}, err
				}
			}
			if err := q.DeleteCharge(ctx, c.ID); err != nil {
				return Log{}, err
			}
		}
		if err := q.DeleteAssetIssue(ctx, id); err != nil {
			return Log{}, err
		}
		if x.MaintenanceID != nil {
			if err := q.DropPendingMaintenance(ctx, *x.MaintenanceID); err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "UPDATE", Entity: "bookings", EntityID: bookingID, Summary: fmt.Sprintf("Bỏ món ghi %s ở booking %s: %s %d", issueNames[x.Kind], b.Code, x.Name, x.Quantity)}, q.BumpBooking(ctx, bookingID)
	})
}

func reverseCharge(ctx context.Context, q *repo.Queries, c repo.BookingCharge) error {
	inv, err := q.LockInvoice(ctx, *c.InvoiceID)
	if err != nil {
		return err
	}
	n, err := q.ReverseCharge(ctx, repo.ReverseChargeParams{ID: c.ID, Description: removedPrefix + c.Description})
	if err != nil {
		return err
	}
	if n == 0 {
		return apperr.Bad("Không tìm thấy khoản này trên hóa đơn " + inv.Number + ". Hãy sửa số tiền ở hóa đơn.")
	}
	paid := inv.Paid
	if inv, err = q.RefreshInvoice(ctx, inv.ID); err == nil && inv.Total < paid {
		err = apperr.Bad("Khách đã trả " + vnd(paid) + " cho hóa đơn " + inv.Number + ". Hãy hoàn tiền trước khi bỏ khoản này.")
	}
	return err
}

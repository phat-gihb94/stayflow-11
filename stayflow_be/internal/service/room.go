package service

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type RoomView struct {
	repo.Room
	// State theo thứ tự ưu tiên: MAINTENANCE > OCCUPIED > DIRTY > READY. "Có khách" suy ra từ booking, không nhập tay.
	State       string                `json:"state"`
	BlockReason string                `json:"block_reason,omitempty"`
	BlockID     int64                 `json:"block_id,omitempty"`
	BlockEnd    day.Day               `json:"block_end,omitempty"`
	Status      *repo.Lookup          `json:"status,omitempty"` // tình trạng nhân viên tự đặt, xem danh mục ROOM_STATUS
	Cover       string                `json:"cover,omitempty"`
	Stay        *StayView             `json:"stay,omitempty"`
	NextArrival *repo.NextArrivalsRow `json:"next_arrival,omitempty"`
	Reserved    bool                  `json:"reserved"` // phòng trống nhưng đã có người đặt, xem NextArrival
	Tonight     Night                 `json:"tonight"`  // giá niêm yết đêm nay, có tính cuối tuần và giá riêng
}

// empty là phòng không có khách và không bị khóa.
func (r RoomView) empty() bool { return r.State == "READY" || r.State == "DIRTY" }

type StayView struct {
	repo.ActiveStaysRow
	Overdue bool  `json:"overdue"`
	Price   int64 `json:"price"` // giá khách đang trả: mỗi tháng, hoặc đêm nay
}

func (s *Service) ListRooms(ctx context.Context, actor *Actor) ([]RoomView, error) {
	today := day.Today()
	rooms, e1 := s.q.ListRooms(ctx)
	stays, e2 := s.q.ActiveStays(ctx, today)
	blocks, e3 := s.q.ListBlocks(ctx, repo.ListBlocksParams{FromDate: today, ToDate: today.Add(1)})
	next, e4 := s.q.NextArrivals(ctx)
	lookups, e5 := s.q.ListLookups(ctx)
	covers, e6 := s.q.ListCovers(ctx)
	renewals, e7 := s.q.StayingRenewals(ctx)
	rates, e8 := s.q.ListRates(ctx, repo.ListRatesParams{FromDate: today, ToDate: today.Add(1)})
	settings, e9 := s.q.GetSettings(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6, e7, e8, e9); err != nil {
		return nil, err
	}
	out := make([]RoomView, len(rooms))
	for i, r := range rooms {
		own := slices.DeleteFunc(slices.Clone(rates), func(x repo.RoomRate) bool { return x.RoomID != r.ID })
		v := RoomView{Room: r, State: "READY", Tonight: nightPrices(r, own, settings.WeekendDays, today, today.Add(1))[0]}
		if r.CleanStatus == "DIRTY" {
			v.State = "DIRTY"
		}
		for _, l := range lookups {
			if r.StatusID != nil && *r.StatusID == l.ID {
				v.Status = &l
			}
		}
		for _, p := range covers {
			if p.RoomID == r.ID {
				v.Cover = p.SmallID
			}
		}
		for _, st := range stays {
			if st.RoomID == r.ID {
				price := st.NightPrice
				if st.MonthlyPrice != nil {
					signed := slices.DeleteFunc(slices.Clone(renewals), func(x repo.BookingRenewal) bool { return x.BookingID != st.ID })
					price = rentAt(repo.Booking{MonthlyPrice: st.MonthlyPrice}, signed, today)
				}
				if !actor.Can("invoices:view") {
					st.Debt, st.NightPrice, st.MonthlyPrice, price = 0, 0, nil, 0
				}
				if !actor.SeesNames() {
					st.GuestName, st.Nationality = "", ""
				}
				v.Stay, v.State = &StayView{st, st.CheckOut < today, price}, "OCCUPIED"
			}
		}
		for _, b := range blocks {
			if b.RoomID == r.ID {
				v.State, v.BlockReason, v.BlockID, v.BlockEnd = "MAINTENANCE", b.Reason, b.ID, b.EndDate
			}
		}
		for _, n := range next {
			if n.RoomID == r.ID {
				if !actor.SeesNames() {
					n.GuestName = ""
				}
				v.NextArrival = &n
			}
		}
		v.Reserved = v.NextArrival != nil && v.empty()
		out[i] = v
	}
	return out, nil
}

type RoomInput struct {
	RoomNumber   string `json:"room_number" binding:"max=10"`
	Floor        int32  `json:"floor" binding:"min=0,max=60"`
	Position     int32  `json:"position" binding:"min=0,max=20"`
	RoomType     string `json:"room_type" binding:"required,max=40"`
	AreaM2       int32  `json:"area_m2" binding:"min=1,max=1000"`
	MaxGuests    int32  `json:"max_guests" binding:"min=1,max=20"`
	DailyPrice   int64  `json:"daily_price" binding:"min=0,max=1000000000"`
	WeekendPrice int64  `json:"weekend_price" binding:"min=0,max=1000000000"`
	MonthlyPrice int64  `json:"monthly_price" binding:"min=0,max=1000000000"`
	Notes        string `json:"notes" binding:"max=1000"`
	Version      int32  `json:"version"`
}

func (s *Service) SaveRoom(ctx context.Context, actor *Actor, id int64, in RoomInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if !roomTypeExists(ctx, q, in.RoomType) {
			return Log{}, apperr.Field("room_type", "Loại phòng này chưa có. Hãy thêm trong Danh mục trước.")
		}
		if id == 0 {
			if in.RoomNumber == "" || in.Floor < 1 || in.Position < 1 {
				return Log{}, apperr.Field("room_number", "Hãy nhập số phòng, tầng và vị trí trên tầng.")
			}
			id, err := q.CreateRoom(ctx, repo.CreateRoomParams{RoomNumber: strings.ToUpper(in.RoomNumber), Floor: in.Floor, Position: in.Position, RoomType: in.RoomType,
				AreaM2: in.AreaM2, MaxGuests: in.MaxGuests, DailyPrice: in.DailyPrice, WeekendPrice: in.WeekendPrice, MonthlyPrice: in.MonthlyPrice, Notes: in.Notes})
			return Log{Action: "CREATE", Entity: "rooms", EntityID: id, Summary: "Thêm phòng " + in.RoomNumber}, err
		}
		room, err := q.LockRoom(ctx, id)
		if err != nil {
			return Log{}, err
		}
		summary := "Sửa phòng " + room.RoomNumber
		if room.DailyPrice != in.DailyPrice || room.WeekendPrice != in.WeekendPrice || room.MonthlyPrice != in.MonthlyPrice {
			summary += fmt.Sprintf(" (giá mới: ngày %s, cuối tuần %s, tháng %s)", vnd(in.DailyPrice), vnd(in.WeekendPrice), vnd(in.MonthlyPrice))
		}
		return Log{Action: "UPDATE", Entity: "rooms", EntityID: id, Summary: summary}, stale(q.UpdateRoom(ctx, repo.UpdateRoomParams{ID: id, RoomType: in.RoomType,
			AreaM2: in.AreaM2, MaxGuests: in.MaxGuests, DailyPrice: in.DailyPrice, WeekendPrice: in.WeekendPrice, MonthlyPrice: in.MonthlyPrice, Notes: in.Notes, Version: in.Version}))
	})
}

func vnd(n int64) string {
	raw := fmt.Sprint(max(n, -n))
	var b strings.Builder
	if n < 0 {
		b.WriteByte('-')
	}
	for i, c := range raw {
		if i > 0 && (len(raw)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(c)
	}
	return b.String() + " ₫"
}

func (s *Service) SetClean(ctx context.Context, actor *Actor, id int64, clean bool) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if clean {
			return Log{Action: "CLEAN", Entity: "rooms", EntityID: id, Summary: "Đã dọn xong phòng " + room.RoomNumber},
				errors.Join(q.SetCleanStatus(ctx, repo.SetCleanStatusParams{ID: id, CleanStatus: "CLEAN"}), q.InsertCleaningLog(ctx, repo.InsertCleaningLogParams{RoomID: id, UserID: actor.ID}), q.ClearStatusOnClean(ctx, id))
		}
		return Log{Action: "DIRTY", Entity: "rooms", EntityID: id, Summary: "Báo cần dọn phòng " + room.RoomNumber}, q.SetCleanStatus(ctx, repo.SetCleanStatusParams{ID: id, CleanStatus: "DIRTY"})
	})
}

func doorContext(roomID int64) string { return fmt.Sprintf("door:%d", roomID) }

func (s *Service) DoorCode(ctx context.Context, id int64) (string, error) {
	room, err := s.q.GetRoom(ctx, id)
	if err != nil || len(room.DoorCodeEnc) == 0 {
		return "", err
	}
	plain, err := s.pii.Open(room.DoorCodeEnc, doorContext(id))
	return string(plain), err
}

func (s *Service) SetDoorCode(ctx context.Context, actor *Actor, id int64, code string) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, id)
		if err != nil {
			return Log{}, err
		}
		return Log{Action: "DOOR_CODE", Entity: "rooms", EntityID: id, Summary: "Đổi mã cửa phòng " + room.RoomNumber},
			q.SetDoorCode(ctx, repo.SetDoorCodeParams{ID: id, DoorCodeEnc: s.pii.Seal([]byte(code), doorContext(id))})
	})
}

type BlockInput struct {
	RoomID int64   `json:"room_id" binding:"required"`
	From   day.Day `json:"from" binding:"required"`
	To     day.Day `json:"to" binding:"required"`
	Reason string  `json:"reason" binding:"required,max=200"`
}

func (s *Service) CreateBlock(ctx context.Context, actor *Actor, in BlockInput) error {
	if in.To <= in.From {
		return apperr.Field("to", "Phải sau ngày bắt đầu.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, in.RoomID) // khóa dòng phòng để không đua với lúc tạo booking
		if err != nil {
			return Log{}, err
		}
		n, err := q.CountBookingsOverlap(ctx, repo.CountBookingsOverlapParams{RoomID: in.RoomID, FromDate: in.From, ToDate: in.To})
		if err != nil {
			return Log{}, err
		}
		if n > 0 {
			return Log{}, apperr.Conflict("Phòng đã có người đặt trong khoảng ngày này, chưa khóa được.")
		}
		id, err := q.CreateBlock(ctx, repo.CreateBlockParams{RoomID: in.RoomID, StartDate: in.From, EndDate: in.To, Reason: in.Reason})
		return Log{Action: "BLOCK", Entity: "room_blocks", EntityID: id, Summary: fmt.Sprintf("Khóa phòng %s từ %s đến %s: %s", room.RoomNumber, in.From.VN(), in.To.VN(), in.Reason)}, err
	})
}

func (s *Service) DeleteBlock(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		roomID, err := q.DeleteBlock(ctx, id)
		if err != nil {
			return Log{}, err
		}
		room, err := q.GetRoom(ctx, roomID)
		return Log{Action: "UNBLOCK", Entity: "room_blocks", EntityID: id, Summary: "Mở khóa phòng " + room.RoomNumber}, err
	})
}

type RatesInput struct {
	RoomIDs []int64 `json:"room_ids" binding:"required,min=1,max=100"`
	From    day.Day `json:"from" binding:"required"`
	To      day.Day `json:"to" binding:"required"` // tính cả ngày này
	Price   int64   `json:"price" binding:"min=0,max=1000000000"`
	Label   string  `json:"label" binding:"max=60"`
	Remove  bool    `json:"remove"`
}

func (s *Service) SetRates(ctx context.Context, actor *Actor, in RatesInput) error {
	if in.To < in.From || day.Between(in.From, in.To) > 366 {
		return apperr.Field("to", "Khoảng ngày không hợp lệ (tối đa 1 năm).")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if in.Remove {
			_, err := q.DeleteRates(ctx, repo.DeleteRatesParams{RoomIds: in.RoomIDs, FromDate: in.From, ToDate: in.To.Add(1)})
			return Log{Action: "RATES", Entity: "room_rates", Summary: fmt.Sprintf("Bỏ giá riêng %s – %s cho %d phòng", in.From.VN(), in.To.VN(), len(in.RoomIDs))}, err
		}
		for _, id := range in.RoomIDs {
			for d := in.From; d <= in.To; d = d.Add(1) {
				if err := q.UpsertRate(ctx, repo.UpsertRateParams{RoomID: id, Date: d, Price: in.Price, Label: in.Label}); err != nil {
					return Log{}, err
				}
			}
		}
		return Log{Action: "RATES", Entity: "room_rates", Summary: fmt.Sprintf("Đặt giá %s cho %d phòng, %s – %s %s", vnd(in.Price), len(in.RoomIDs), in.From.VN(), in.To.VN(), in.Label)}, nil
	})
}

type Calendar struct {
	Rooms    []RoomView                 `json:"rooms"`
	Bookings []repo.CalendarBookingsRow `json:"bookings"`
	Blocks   []repo.ListBlocksRow       `json:"blocks"`
	Rates    []repo.RoomRate            `json:"rates"`
}

func (s *Service) Calendar(ctx context.Context, actor *Actor, from, to day.Day) (*Calendar, error) {
	if n := day.Between(from, to); n < 1 || n > 92 {
		return nil, apperr.Bad("Khoảng ngày không hợp lệ.")
	}
	rooms, e1 := s.ListRooms(ctx, actor)
	bookings, e2 := s.q.CalendarBookings(ctx, repo.CalendarBookingsParams{FromDate: from, ToDate: to})
	blocks, e3 := s.q.ListBlocks(ctx, repo.ListBlocksParams{FromDate: from, ToDate: to})
	rates, e4 := s.q.ListRates(ctx, repo.ListRatesParams{FromDate: from, ToDate: to})
	return &Calendar{rooms, bookings, blocks, rates}, errors.Join(e1, e2, e3, e4)
}

// ───────────── Bảo trì ─────────────

type MaintenanceInput struct {
	RoomID       *int64   `json:"room_id"` // bỏ trống là khu vực chung
	Equipment    string   `json:"equipment" binding:"required,max=100"`
	Description  string   `json:"description" binding:"max=1000"`
	DueDate      *day.Day `json:"due_date"`
	IntervalDays *int32   `json:"interval_days" binding:"omitempty,min=1,max=3650"`
}

func (s *Service) ListMaintenances(ctx context.Context, _ *Actor, in Query) (List[repo.ListMaintenancesRow], error) {
	limit, offset := in.bounds()
	rows, err := s.q.ListMaintenances(ctx, repo.ListMaintenancesParams{Status: in.Status, Search: in.Search, Lim: limit, Off: offset})
	return listOf(rows, err, func(r repo.ListMaintenancesRow) int64 { return r.TotalCount })
}

func (s *Service) CreateMaintenance(ctx context.Context, actor *Actor, in MaintenanceInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		id, err := q.CreateMaintenance(ctx, repo.CreateMaintenanceParams(in))
		return Log{Action: "CREATE", Entity: "maintenances", EntityID: id, Summary: "Báo bảo trì: " + in.Equipment}, err
	})
}

type FinishInput struct {
	Date day.Day `json:"date" binding:"required"`
	Cost int64   `json:"cost" binding:"min=0,max=10000000000"`
}

// FinishMaintenance ghi chi phí vào sổ chi (nếu có) và tự tạo lần kế tiếp cho việc định kỳ.
func (s *Service) FinishMaintenance(ctx context.Context, actor *Actor, id int64, in FinishInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		m, err := q.LockMaintenance(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if m.Status == "DONE" {
			return Log{}, apperr.Bad("Việc này đã hoàn thành rồi.")
		}
		err = q.FinishMaintenance(ctx, repo.FinishMaintenanceParams{ID: id, PerformedDate: &in.Date})
		if err == nil && in.Cost > 0 {
			_, err = q.CreateExpense(ctx, repo.CreateExpenseParams{Date: in.Date, Category: "REPAIR", Amount: in.Cost, RoomID: m.RoomID, MaintenanceID: &id, Description: m.Equipment})
		}
		if err == nil && m.IntervalDays != nil {
			_, err = q.CreateMaintenance(ctx, repo.CreateMaintenanceParams{RoomID: m.RoomID, Equipment: m.Equipment, Description: m.Description,
				DueDate: ptr(in.Date.Add(int(*m.IntervalDays))), IntervalDays: m.IntervalDays})
		}
		return Log{Action: "FINISH", Entity: "maintenances", EntityID: id, Summary: "Hoàn thành bảo trì: " + m.Equipment}, err
	})
}

// ───────────── Cấu hình ─────────────

type SettingsView struct {
	repo.Setting
	OddMonthTiers []Tier            `json:"odd_month_tiers"`
	Banks         map[string]string `json:"banks"`
}

type SettingsInput struct {
	PropertyName           string  `json:"property_name" binding:"required,max=100"`
	PropertyAddress        string  `json:"property_address" binding:"max=300"`
	ContactPhone           string  `json:"contact_phone" binding:"max=20"`
	ContactZalo            string  `json:"contact_zalo" binding:"max=20"`
	ContactEmail           string  `json:"contact_email" binding:"omitempty,email,max=100"`
	RequestEmails          string  `json:"request_emails" binding:"max=600"`
	CheckInTime            string  `json:"check_in_time" binding:"required"`
	CheckOutTime           string  `json:"check_out_time" binding:"required"`
	WeekendDays            []int32 `json:"weekend_days" binding:"max=7,dive,min=0,max=6"`
	OddMonthTiers          []Tier  `json:"odd_month_tiers" binding:"required,min=1,max=6"`
	BankBin                string  `json:"bank_bin" binding:"max=6"`
	BankAccountNo          string  `json:"bank_account_no" binding:"omitempty,alphanum,max=19"`
	BankAccountName        string  `json:"bank_account_name" binding:"max=100"`
	ElectricUnitPrice      *int64  `json:"electric_unit_price" binding:"omitempty,min=1,max=1000000"`
	WaterUnitPrice         *int64  `json:"water_unit_price" binding:"omitempty,min=1,max=10000000"`
	IDPhotoRetentionMonths int32   `json:"id_photo_retention_months" binding:"min=1,max=120"`
	Version                int32   `json:"version" binding:"required"`
}

func validTime(v string) bool { _, err := time.Parse("15:04", v); return err == nil && len(v) == 5 }

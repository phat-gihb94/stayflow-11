package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type QuoteInput struct {
	RoomID   int64   `json:"room_id" form:"room_id" binding:"required"`
	Type     string  `json:"type" form:"type" binding:"required,oneof=SHORT_TERM LONG_TERM"`
	CheckIn  day.Day `json:"check_in" form:"check_in" binding:"required"`
	CheckOut day.Day `json:"check_out" form:"check_out" binding:"required"`
}

type Quote struct {
	Nights       []Night `json:"nights,omitempty"`
	Total        int64   `json:"total"`
	MonthlyPrice int64   `json:"monthly_price,omitempty"`
	FirstMonth   int64   `json:"first_month,omitempty"`
	FirstNights  int     `json:"first_nights,omitempty"`
	FirstPercent int64   `json:"first_percent,omitempty"`
	TaxMode      string  `json:"tax_mode"`
}

func checkRange(kind string, from, to day.Day) error {
	n := day.Between(from, to)
	switch {
	case n < 1:
		return apperr.Field("check_out", "Ngày trả phải sau ngày nhận.")
	case kind == "SHORT_TERM" && n > 180:
		return apperr.Field("check_out", "Thuê theo đêm tối đa 180 đêm. Hãy chọn thuê dài hạn.")
	case n > 3660:
		return apperr.Field("check_out", "Thời gian thuê quá dài.")
	}
	return nil
}

func (s *Service) quoteNights(ctx context.Context, q *repo.Queries, roomID int64, from, to day.Day) ([]Night, error) {
	room, e1 := q.GetRoom(ctx, roomID)
	rates, e2 := q.ListRates(ctx, repo.ListRatesParams{FromDate: from, ToDate: to, RoomID: roomID})
	c, e3 := q.GetSettings(ctx)
	return nightPrices(room, rates, c.WeekendDays, from, to), errors.Join(e1, e2, e3)
}

func (s *Service) Quote(ctx context.Context, in QuoteInput) (*Quote, error) {
	if err := checkRange(in.Type, in.CheckIn, in.CheckOut); err != nil {
		return nil, err
	}
	cfg, err := s.config(ctx)
	if err != nil {
		return nil, err
	}
	if in.Type == "SHORT_TERM" {
		nights, err := s.quoteNights(ctx, s.q, in.RoomID, in.CheckIn, in.CheckOut)
		out := &Quote{Nights: nights, TaxMode: cfg["tax.mode"]}
		for _, n := range nights {
			out.Total += n.Price
		}
		return out, err
	}
	room, e1 := s.q.GetRoom(ctx, in.RoomID)
	c, e2 := s.Settings(ctx)
	if err := errors.Join(e1, e2); err != nil {
		return nil, err
	}
	n, p, amount := monthCharge(room.MonthlyPrice, c.OddMonthTiers, in.CheckIn, in.CheckOut, in.CheckIn)
	return &Quote{MonthlyPrice: room.MonthlyPrice, FirstMonth: amount, FirstNights: n, FirstPercent: p, Total: amount, TaxMode: cfg["tax.mode"]}, nil
}

type FeeInput struct {
	Name     string `json:"name" binding:"required,max=60"`
	Amount   int64  `json:"amount" binding:"min=0,max=100000000"`
	Quantity int32  `json:"quantity" binding:"min=0,max=100"` // bỏ trống là 1
}

type BookingInput struct {
	RoomIDs         []int64           `json:"room_ids" binding:"required,min=1,max=20"` // nhiều phòng = đặt theo đoàn
	Type            string            `json:"type" binding:"required,oneof=SHORT_TERM LONG_TERM"`
	Source          string            `json:"source" binding:"required,max=40"`
	ExternalID      string            `json:"external_id" binding:"max=100"` // mã đặt phòng trên Agoda, Booking.com...
	CheckIn         day.Day           `json:"check_in" binding:"required"`
	CheckOut        day.Day           `json:"check_out" binding:"required"`
	GuestID         int64             `json:"guest_id"`
	Guest           *GuestInput       `json:"guest"`
	StayPurpose     string            `json:"stay_purpose" binding:"max=60"`
	NightPrices     map[day.Day]int64 `json:"night_prices" binding:"max=180,dive,min=0,max=1000000000"` // giá sửa tay
	MonthlyPrice    int64             `json:"monthly_price" binding:"min=0,max=1000000000"`
	DepositRequired *int64            `json:"deposit_required" binding:"omitempty,min=0,max=10000000000"`
	Fees            []FeeInput        `json:"fees" binding:"max=20,dive"`
	Prepaid         *MoneyInput       `json:"prepaid"`
	Notes           string            `json:"notes" binding:"max=1000"`
	Confirm         bool              `json:"confirm"`
}

type MoneyInput struct {
	Amount int64  `json:"amount" binding:"min=0,max=100000000000"`
	Method string `json:"method" binding:"required,oneof=CASH TRANSFER CARD OTA"`
}

// CreateBooking tạo một hoặc nhiều phòng trong CÙNG một giao dịch: một phòng kẹt thì cả đoàn không lưu.
func (s *Service) CreateBooking(ctx context.Context, actor *Actor, in BookingInput) (ids []int64, err error) {
	if err := checkRange(in.Type, in.CheckIn, in.CheckOut); err != nil {
		return nil, err
	}
	if in.Prepaid != nil && in.Prepaid.Amount > 0 {
		if in.Type != "SHORT_TERM" || len(in.RoomIDs) > 1 {
			return nil, apperr.Bad("Chỉ ghi trả trước khi đặt một phòng ngắn hạn. Với đoàn, hãy thu tiền ở hóa đơn từng phòng.")
		}
		if !actor.Can("payments:create") {
			return nil, apperr.Forbidden
		}
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if err := useLookup(ctx, q, "SOURCE", in.Source, "source"); err != nil {
			return Log{}, err
		}
		in.ExternalID = strings.TrimSpace(in.ExternalID)
		if err := assertExternalID(ctx, q, in.Source, in.ExternalID, 0, ""); err != nil {
			return Log{}, err
		}
		guestID, guestName := in.GuestID, ""
		if in.Guest != nil {
			if !actor.Can("guests:update") {
				return Log{}, apperr.Forbidden
			}
			if strings.TrimSpace(in.Guest.Phone) == "" && in.Guest.Email == "" {
				return Log{}, apperr.Field("guest.phone", "Cần số điện thoại hoặc email để liên lạc với người đặt.")
			}
			if guestID, err = s.insertGuest(ctx, q, *in.Guest); err != nil {
				return Log{}, err
			}
		}
		g, err := q.GetGuest(ctx, guestID)
		if err != nil {
			return Log{}, apperr.Field("guest", "Hãy chọn khách hoặc nhập khách mới.")
		}
		guestName = g.FullName
		group := ""
		var codes string
		for i, roomID := range in.RoomIDs {
			b, room, err := s.createOne(ctx, q, actor, in, roomID, guestID, group)
			if err != nil {
				return Log{}, err
			}
			if i == 0 && len(in.RoomIDs) > 1 {
				group = "D" + b.Code // các phòng sau mang mã này; phòng đầu cập nhật ngay dưới
				if err := q.SetGroupCode(ctx, repo.SetGroupCodeParams{ID: b.ID, GroupCode: group}); err != nil {
					return Log{}, err
				}
			}
			ids = append(ids, b.ID)
			codes += fmt.Sprintf(" %s (phòng %s)", b.Code, room.RoomNumber)
		}
		return Log{Action: "CREATE", Entity: "bookings", EntityID: ids[0], Summary: fmt.Sprintf("Đặt phòng%s cho %s, %s – %s", codes, guestName, in.CheckIn.VN(), in.CheckOut.VN())}, nil
	})
	return ids, err
}

func (s *Service) assertRoomFree(ctx context.Context, q *repo.Queries, roomID, exceptBooking int64, from, to day.Day) (repo.Room, error) {
	room, err := q.LockRoom(ctx, roomID)
	if err != nil {
		return room, err
	}
	blocks, e1 := q.CountBlocksOverlap(ctx, repo.CountBlocksOverlapParams{RoomID: roomID, FromDate: from, ToDate: to})
	over, e2 := q.OverstayInRoom(ctx, repo.OverstayInRoomParams{RoomID: roomID, ExceptID: exceptBooking, Today: day.Today()})
	if err := errors.Join(e1, e2); err != nil {
		return room, err
	}
	if blocks > 0 {
		return room, apperr.Conflict("Phòng " + room.RoomNumber + " đang bị khóa để sửa chữa trong khoảng ngày này.")
	}
	// Khách ở quá ngày trả mà chưa trả phòng thì phòng vẫn bị giữ.
	if over > 0 && from <= day.Today() {
		return room, apperr.Conflict("Phòng " + room.RoomNumber + " còn khách ở quá ngày trả. Hãy trả phòng cho khách đó trước.")
	}
	return room, nil
}

// assertExternalID chặn nhập hai lần cùng một mã của kênh. Khóa trước khi tìm để hai người lưu cùng lúc không cùng lọt.
func assertExternalID(ctx context.Context, q *repo.Queries, source, externalID string, except int64, group string) error {
	if externalID == "" {
		return nil
	}
	if err := q.LockExternalID(ctx, repo.LockExternalIDParams{Source: source, ExternalID: externalID}); err != nil {
		return err
	}
	code, err := q.BookingByExternalID(ctx, repo.BookingByExternalIDParams{Source: source, ExternalID: externalID, ExceptID: except, ExceptGroup: group})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return apperr.Field("external_id", "Mã này đã nhập ở đặt phòng "+code+".")
}

type ExternalIDInput struct {
	ExternalID string `json:"external_id" binding:"max=100"`
	Version    int32  `json:"version"`
}

// SetExternalID ghi hoặc sửa mã của kênh. Đặt theo đoàn thì cả đoàn dùng chung một mã.
func (s *Service) SetExternalID(ctx context.Context, actor *Actor, id int64, in ExternalIDInput) error {
	if !actor.Can("guests:sensitive") {
		return apperr.Forbidden
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Version != in.Version {
			return Log{}, apperr.Stale
		}
		in.ExternalID = strings.TrimSpace(in.ExternalID)
		if err := assertExternalID(ctx, q, b.Source, in.ExternalID, id, b.GroupCode); err != nil {
			return Log{}, err
		}
		return Log{Action: "UPDATE", Entity: "bookings", EntityID: id, Summary: "Sửa mã trên kênh của đặt phòng " + b.Code}, q.SetExternalID(ctx, repo.SetExternalIDParams{ID: id, GroupCode: b.GroupCode, ExternalID: in.ExternalID})
	})
}

func (s *Service) createOne(ctx context.Context, q *repo.Queries, actor *Actor, in BookingInput, roomID, guestID int64, group string) (b repo.Booking, room repo.Room, err error) {
	if room, err = s.assertRoomFree(ctx, q, roomID, 0, in.CheckIn, in.CheckOut); err != nil {
		return
	}
	p := repo.CreateBookingParams{RoomID: roomID, PrimaryGuestID: guestID, Type: in.Type, Source: in.Source, CheckIn: in.CheckIn, CheckOut: in.CheckOut,
		Notes: in.Notes, GroupCode: group, StayPurpose: in.StayPurpose, ExternalID: in.ExternalID}
	if in.Type == "LONG_TERM" {
		price := in.MonthlyPrice
		if price == 0 {
			price = room.MonthlyPrice
		}
		p.MonthlyPrice, p.DepositRequired = &price, price
		if in.DepositRequired != nil {
			p.DepositRequired = *in.DepositRequired
		}
		if p.DepositRequired < price && !in.Confirm {
			err = apperr.Confirm("confirm", "Tiền cọc thấp hơn 1 tháng tiền phòng. Vẫn tiếp tục?")
			return
		}
	}
	// Ký tự đầu theo kênh, số thứ tự chạy chung cho mọi kênh: đổi ký tự đầu cũng không bao giờ trùng mã cũ.
	n, e1 := q.NextCounter(ctx, "booking")
	source, e2 := q.GetLookupByCode(ctx, repo.GetLookupByCodeParams{Kind: "SOURCE", Code: in.Source})
	if err = errors.Join(e1, e2); err != nil {
		return
	}
	p.Code = fmt.Sprintf("%s%05d", cmp.Or(source.CodePrefix, defaultPrefix), n)
	if b, err = q.CreateBooking(ctx, p); err != nil {
		return
	}
	if _, err = q.AddBookingGuest(ctx, repo.AddBookingGuestParams{BookingID: b.ID, GuestID: guestID}); err != nil {
		return
	}
	if in.Type == "LONG_TERM" {
		for _, f := range in.Fees {
			if err = q.AddFee(ctx, repo.AddFeeParams{BookingID: b.ID, Name: f.Name, Amount: f.Amount, Quantity: cmp.Or(f.Quantity, 1)}); err != nil {
				return
			}
		}
		return
	}
	nights, err := s.quoteNights(ctx, q, roomID, in.CheckIn, in.CheckOut)
	if err != nil {
		return
	}
	for _, night := range nights {
		if manual, ok := in.NightPrices[night.Date]; ok {
			night.Price = manual
		}
		if err = q.UpsertNight(ctx, repo.UpsertNightParams{BookingID: b.ID, Date: night.Date, Price: night.Price}); err != nil {
			return
		}
	}
	inv, err := s.createInvoice(ctx, q, b.ID, invoiceDraft{kind: "STAY", title: "Tiền phòng " + b.Code, from: b.CheckIn, to: b.CheckOut, due: b.CheckIn})
	if err != nil {
		return
	}
	if err = s.syncStay(ctx, q, inv.ID, b.ID, b.CheckOut); err != nil {
		return
	}
	for _, f := range in.Fees { // phụ thu một lần
		if err = q.AddInvoiceItem(ctx, itemParams(inv.ID, item{Type: "EXTRA", Description: f.Name, Quantity: 1, UnitPrice: f.Amount, Amount: f.Amount})); err != nil {
			return
		}
	}
	if _, err = q.RefreshInvoice(ctx, inv.ID); err == nil && in.Prepaid != nil && in.Prepaid.Amount > 0 {
		err = s.pay(ctx, q, actor, inv.ID, PaymentInput{Amount: in.Prepaid.Amount, Method: in.Prepaid.Method, Direction: "IN", Date: day.Today(), Notes: "Trả trước"})
	}
	return
}

// syncStay viết lại các dòng tiền phòng của hóa đơn ngắn hạn theo số đêm hiện tại.
func (s *Service) syncStay(ctx context.Context, q *repo.Queries, invoiceID, bookingID int64, checkOut day.Day) error {
	nights, err := q.ListNights(ctx, bookingID)
	if err != nil {
		return err
	}
	oldRates, err := q.DeleteRoomItems(ctx, invoiceID)
	if err != nil {
		return err
	}
	for _, it := range stayItems(nights) {
		if err := q.AddInvoiceItem(ctx, itemParams(invoiceID, it)); err != nil {
			return err
		}
	}
	if len(oldRates) > 0 { // gia hạn hay đổi phòng vẫn theo thuế suất lúc đặt
		if err := q.KeepRoomTax(ctx, repo.KeepRoomTaxParams{InvoiceID: invoiceID, TaxRate: oldRates[0]}); err != nil {
			return err
		}
	}
	if err := q.SetStayPeriod(ctx, repo.SetStayPeriodParams{ID: invoiceID, PeriodEnd: checkOut}); err != nil {
		return err
	}
	_, err = q.RefreshInvoice(ctx, invoiceID)
	return err
}

func stayInvoice(ctx context.Context, q *repo.Queries, bookingID int64) (repo.Invoice, error) {
	list, err := q.ListInvoicesOfBooking(ctx, bookingID)
	if err != nil {
		return repo.Invoice{}, err
	}
	for _, i := range list {
		if i.Kind == "STAY" && i.Status != "VOID" {
			return i, nil
		}
	}
	return repo.Invoice{}, apperr.Bad("Booking này không có hóa đơn tiền phòng.")
}

type BookingFilter struct {
	Page
	Range         // có ở ít nhất một ngày trong khoảng, tính cả ngày trả phòng
	Status string `form:"status"` // một trạng thái, hoặc ARRIVING, UPCOMING, ENDED
	Type   string `form:"type"`
	Search string `form:"search" binding:"max=60"`
}

func (f BookingFilter) params(actor *Actor) (repo.ListBookingsParams, error) {
	return repo.ListBookingsParams{Status: f.Status, Type: f.Type, Search: f.Search, Today: day.Today(), FromDate: cmp.Or(f.From, "1900-01-01"), ToDate: cmp.Or(f.To, "2199-12-31"), Private: actor.Can("guests:sensitive")}, f.check()
}

func (s *Service) ListBookings(ctx context.Context, actor *Actor, f BookingFilter) (*List[repo.ListBookingsRow], error) {
	p, err := f.params(actor)
	if err != nil {
		return nil, err
	}
	p.Lim, p.Off = f.bounds()
	rows, err := s.q.ListBookings(ctx, p)
	out := &List[repo.ListBookingsRow]{Items: rows}
	for i := range rows {
		out.Total = rows[i].TotalCount
		if !actor.Can("invoices:view") {
			rows[i].Debt, rows[i].Billed, rows[i].Paid = 0, 0, 0
		}
		if !p.Private {
			rows[i].ExternalID = ""
		}
	}
	return out, err
}

type BookingDetail struct {
	repo.GetBookingRow
	Guests   []repo.ListBookingGuestsRow `json:"guests"`
	Nights   []repo.BookingNight         `json:"nights"`
	Fees     []repo.BookingFee           `json:"fees"`
	Changes  []repo.BookingChange        `json:"changes"`
	Readings []repo.MeterReading         `json:"readings"`
	Charges  []repo.BookingCharge        `json:"pending_charges"`
	Files    []repo.File                 `json:"files"`
	Renewals []repo.BookingRenewal       `json:"renewals"` // mới nhất đứng đầu
	Money    *BookingMoney               `json:"money,omitempty"`
}

type BookingMoney struct {
	Invoices    []repo.Invoice         `json:"invoices"`
	Payments    []repo.ListPaymentsRow `json:"payments"`
	Deposits    []repo.DepositEntry    `json:"deposits"`
	DepositHeld int64                  `json:"deposit_held"`
	Debt        int64                  `json:"debt"`
}

func debtOf(invoices []repo.Invoice) (debt int64) {
	for _, i := range invoices {
		if i.Status == "UNPAID" || i.Status == "PARTIAL" {
			debt += i.Total - i.Paid
		}
	}
	return
}

func (s *Service) GetBooking(ctx context.Context, actor *Actor, id int64) (*BookingDetail, error) {
	b, err := s.q.GetBooking(ctx, id)
	if err != nil {
		return nil, err
	}
	if !actor.Can("guests:sensitive") {
		b.ExternalID = ""
	}
	d := &BookingDetail{GetBookingRow: b, Files: []repo.File{}}
	var errs [13]error
	d.Renewals, errs[11] = s.q.ListRenewals(ctx, id)
	d.Guests, errs[0] = s.q.ListBookingGuests(ctx, id)
	d.Nights, errs[1] = s.q.ListNights(ctx, id)
	d.Fees, errs[2] = s.q.ListFees(ctx, id)
	d.Changes, errs[3] = s.q.ListBookingChanges(ctx, id)
	d.Readings, errs[4] = s.q.ListReadings(ctx, id)
	d.Charges, errs[5] = s.q.PendingCharges(ctx, id)
	if !actor.Can("guests:sensitive") {
		for i := range d.Readings {
			d.Readings[i].ElectricPhoto, d.Readings[i].WaterPhoto = nil, nil
		}
	} else {
		d.Files, errs[6] = s.q.ListFiles(ctx, repo.ListFilesParams{BookingID: &id})
	}
	if actor.Can("invoices:view") {
		m := &BookingMoney{}
		m.Invoices, errs[7] = s.q.ListInvoicesOfBooking(ctx, id)
		m.Payments, errs[8] = s.q.ListPayments(ctx, id)
		m.Deposits, errs[9] = s.q.ListDeposits(ctx, id)
		m.DepositHeld, errs[10] = s.q.DepositHeld(ctx, id)
		m.Debt = debtOf(m.Invoices)
		d.Money = m
	}
	return d, errors.Join(errs[:]...)
}

// ───────────── Nhận phòng ─────────────

type CheckInInput struct {
	Electric *float64    `json:"electric" binding:"omitempty,min=0,max=10000000"`
	Water    *float64    `json:"water" binding:"omitempty,min=0,max=10000000"`
	Deposit  *MoneyInput `json:"deposit"`
	Confirm  bool        `json:"confirm"`
}

func (s *Service) CheckIn(ctx context.Context, actor *Actor, id int64, in CheckInInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		today := day.Today()
		if b.Status != "CONFIRMED" {
			return Log{}, apperr.Bad("Chỉ nhận phòng cho booking đang chờ.")
		}
		if b.CheckIn > today {
			return Log{}, apperr.Bad("Chưa tới ngày nhận phòng (" + b.CheckIn.VN() + "). Khách đến sớm thì đổi ngày nhận trước.")
		}
		if b.CheckOut <= today {
			return Log{}, apperr.Bad("Đã qua ngày trả phòng. Hãy gia hạn, hoặc hủy và đánh dấu khách không tới.")
		}
		room, err := s.assertRoomFree(ctx, q, b.RoomID, b.ID, today, b.CheckOut)
		if err != nil {
			return Log{}, err
		}
		// Gom mọi cảnh báo vào một câu, để người bấm "Vẫn nhận phòng" thấy đủ.
		warnings, e1 := roomWarnings(ctx, q, room)
		missing, e2 := guestWarnings(ctx, q, b)
		if err := errors.Join(e1, e2); err != nil {
			return Log{}, err
		}
		warnings = append(warnings, missing...)
		held := int64(0)
		if b.Type == "LONG_TERM" {
			if in.Electric == nil || in.Water == nil {
				return Log{}, apperr.Field("electric", "Khách dài hạn: bắt buộc ghi chỉ số điện và nước lúc nhận phòng.")
			}
			if held, err = q.DepositHeld(ctx, id); err != nil {
				return Log{}, err
			}
			if in.Deposit != nil {
				held += in.Deposit.Amount
			}
			if held < b.DepositRequired {
				warnings = append(warnings, fmt.Sprintf("Mới nhận cọc %s, còn thiếu %s.", vnd(held), vnd(b.DepositRequired-held)))
			}
		}
		if len(warnings) > 0 && !in.Confirm {
			return Log{}, apperr.Confirm("confirm", strings.Join(warnings, " ")+" Vẫn nhận phòng?")
		}
		if b.Type == "LONG_TERM" {
			if _, err := q.InsertReading(ctx, repo.InsertReadingParams{RoomID: b.RoomID, BookingID: id, ReadDate: today, Kind: "MOVE_IN", Electric: *in.Electric, Water: *in.Water}); err != nil {
				return Log{}, err
			}
			if in.Deposit != nil && in.Deposit.Amount > 0 {
				if !actor.Can("payments:create") {
					return Log{}, apperr.Forbidden
				}
				if _, err := q.AddDeposit(ctx, repo.AddDepositParams{BookingID: id, Type: "RECEIVED", Amount: in.Deposit.Amount, Date: today, Method: in.Deposit.Method}); err != nil {
					return Log{}, err
				}
			}
			if _, err := s.billMonth(ctx, q, b, b.CheckIn, today); err != nil {
				return Log{}, err
			}
		}
		err = errors.Join(q.SetBookingStatus(ctx, repo.SetBookingStatusParams{ID: id, Status: "CHECKED_IN"}), q.ArriveGuests(ctx, id))
		if err == nil {
			_, err = handOver(ctx, q, id, b.RoomID)
		}
		return Log{Action: "CHECK_IN", Entity: "bookings", EntityID: id, Summary: fmt.Sprintf("Nhận phòng %s, booking %s", room.RoomNumber, b.Code)}, err
	})
}

type AddGuestInput struct {
	GuestID int64       `json:"guest_id"`
	Guest   *GuestInput `json:"guest"`
}

// AddGuestToBooking trả về mã hồ sơ khách, để giao diện tải ảnh giấy tờ vào đúng người.
func (s *Service) AddGuestToBooking(ctx context.Context, actor *Actor, id int64, in AddGuestInput) (int64, error) {
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CONFIRMED" && b.Status != "CHECKED_IN" {
			return Log{}, apperr.Bad("Booking này đã kết thúc.")
		}
		if in.Guest != nil {
			if in.GuestID, err = s.insertGuest(ctx, q, *in.Guest); err != nil {
				return Log{}, err
			}
		}
		g, err := q.GetGuest(ctx, in.GuestID)
		if err != nil {
			return Log{}, err
		}
		var arrived *time.Time
		if b.Status == "CHECKED_IN" {
			arrived = ptr(time.Now())
		}
		_, err = q.AddBookingGuest(ctx, repo.AddBookingGuestParams{BookingID: id, GuestID: g.ID, ArrivedAt: arrived})
		return Log{Action: "ADD_GUEST", Entity: "bookings", EntityID: id, Summary: fmt.Sprintf("Thêm %s vào booking %s", g.FullName, b.Code)}, err
	})
	return in.GuestID, err
}

// ───────────── Trả phòng ─────────────

type ChargeInput struct {
	Type        string `json:"type" binding:"required,oneof=EXTRA DAMAGE SERVICE DISCOUNT"`
	Description string `json:"description" binding:"required,max=200"`
	Quantity    int32  `json:"quantity" binding:"min=1,max=10000"`
	UnitPrice   int64  `json:"unit_price" binding:"min=0,max=1000000000"`
	goods       bool   // chỉ kho đặt: hàng hóa có tỷ lệ thuế khác dịch vụ
}

type CheckOutInput struct {
	Electric      *float64      `json:"electric" binding:"omitempty,min=0,max=10000000"`
	Water         *float64      `json:"water" binding:"omitempty,min=0,max=10000000"`
	Charges       []ChargeInput `json:"charges" binding:"max=30,dive"`
	ApplyDeposit  bool          `json:"apply_deposit"`
	RefundDeposit bool          `json:"refund_deposit"`
	RefundMethod  string        `json:"refund_method" binding:"omitempty,oneof=CASH TRANSFER"`
	Confirm       bool          `json:"confirm"`
	DryRun        bool          `json:"dry_run"`
}

type Settlement struct {
	Items         []repo.InvoiceItem `json:"items"`
	Total         int64              `json:"total"`
	TaxMode       string             `json:"tax_mode"`
	TaxTotal      int64              `json:"tax_total"`
	OldDebt       int64              `json:"old_debt"`
	DepositUsed   int64              `json:"deposit_used"`
	DepositRefund int64              `json:"deposit_refund"`
	RentCredit    []MoneyLine        `json:"rent_credit"` // trả phòng sớm: tiền phòng trừ lại trên từng phiếu cũ
	Overpaid      int64              `json:"overpaid"`    // khách đã trả nhiều hơn phải trả
	RentRefund    int64              `json:"rent_refund"` // phần của Overpaid hoàn ngay lúc này
	Remaining     int64              `json:"remaining"`
	// Có bản bàn giao mà chưa đối chiếu: nhắc người bấm trả phòng.
	AssetsUnchecked bool `json:"assets_unchecked"`
}

type MoneyLine struct {
	Label  string `json:"label"`
	Amount int64  `json:"amount"`
}

var errDryRun = errors.New("dry run")

// CheckOut quyết toán. DryRun chạy đúng các bước thật rồi hủy giao dịch, nên bản xem trước luôn khớp kết quả.
func (s *Service) CheckOut(ctx context.Context, actor *Actor, id int64, in CheckOutInput) (*Settlement, error) {
	out := &Settlement{Items: []repo.InvoiceItem{}, RentCredit: []MoneyLine{}}
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CHECKED_IN" {
			return Log{}, apperr.Bad("Chỉ trả phòng cho khách đang ở.")
		}
		today := day.Today()
		invoices, err := q.ListInvoicesOfBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		out.OldDebt = debtOf(invoices)
		for _, c := range in.Charges {
			if _, err := s.addCharge(ctx, q, b, c); err != nil {
				return Log{}, err
			}
		}
		if b.Type == "LONG_TERM" {
			if in.Electric == nil || in.Water == nil {
				return Log{}, apperr.Field("electric", "Bắt buộc ghi chỉ số điện và nước lúc trả phòng.")
			}
			if _, err := s.addReading(ctx, q, b, today, "MOVE_OUT", *in.Electric, *in.Water); err != nil {
				return Log{}, err
			}
			until := day.Max(today, b.CheckIn.Add(1))
			if out.RentCredit, err = s.creditRent(ctx, q, b, until); err != nil {
				return Log{}, err
			}
			final, err := s.billFinal(ctx, q, b, until)
			if err != nil {
				return Log{}, err
			}
			if final != nil {
				out.Total, out.TaxMode, out.TaxTotal = final.Total, final.TaxMode, final.TaxTotal
				if out.Items, err = q.ListInvoiceItems(ctx, final.ID); err != nil {
					return Log{}, err
				}
			}
			if err := s.settleDeposit(ctx, q, actor, b, in, today, out); err != nil {
				return Log{}, err
			}
		}
		if invoices, err = q.ListInvoicesOfBooking(ctx, id); err != nil {
			return Log{}, err
		}
		out.Remaining = debtOf(invoices)
		assets, err := q.ListBookingAssets(ctx, id)
		if err != nil {
			return Log{}, err
		}
		out.AssetsUnchecked = unchecked(b, len(assets))
		if in.DryRun {
			return Log{}, errDryRun
		}
		var warnings []string
		if out.Remaining > 0 {
			warnings = append(warnings, "Khách còn nợ "+vnd(out.Remaining)+".")
		}
		if left := out.Overpaid - out.RentRefund; left > 0 {
			warnings = append(warnings, "Còn phải hoàn khách "+vnd(left)+" tiền phòng trả thừa.")
		}
		if out.AssetsUnchecked {
			warnings = append(warnings, "Chưa kiểm tra tài sản trong phòng.")
		}
		if len(warnings) > 0 && !in.Confirm {
			return Log{}, apperr.Confirm("confirm", strings.Join(warnings, " ")+" Vẫn cho trả phòng?")
		}
		err = errors.Join(q.SetBookingStatus(ctx, repo.SetBookingStatusParams{ID: id, Status: "CHECKED_OUT"}), q.LeaveGuests(ctx, id), q.LeaveVisitors(ctx, id),
			q.SetCleanStatus(ctx, repo.SetCleanStatusParams{ID: b.RoomID, CleanStatus: "DIRTY"}))
		summary := fmt.Sprintf("Trả phòng booking %s, còn nợ %s", b.Code, vnd(out.Remaining))
		if out.RentRefund > 0 {
			summary += ", hoàn tiền phòng " + vnd(out.RentRefund)
		}
		if out.AssetsUnchecked {
			summary += ", chưa kiểm tra tài sản"
		}
		return Log{Action: "CHECK_OUT", Entity: "bookings", EntityID: id, Summary: summary}, err
	})
	if errors.Is(err, errDryRun) {
		err = nil
	}
	return out, err
}

func (s *Service) settleDeposit(ctx context.Context, q *repo.Queries, actor *Actor, b repo.Booking, in CheckOutInput, today day.Day, out *Settlement) error {
	held, err := q.DepositHeld(ctx, b.ID)
	if err != nil {
		return err
	}
	list, err := q.ListInvoicesOfBooking(ctx, b.ID)
	if err != nil {
		return err
	}
	for _, i := range list {
		if over := i.Paid - max(i.Total, 0); i.Status != "VOID" && over > 0 {
			out.Overpaid += over
		}
	}
	if held == 0 && out.Overpaid == 0 {
		return nil
	}
	if (in.ApplyDeposit || in.RefundDeposit) && !actor.Can("payments:create") {
		return apperr.Forbidden
	}
	if in.ApplyDeposit {
		for _, i := range list {
			amount := min(held, i.Total-i.Paid)
			if i.Status == "VOID" || amount <= 0 {
				continue
			}
			if err := s.pay(ctx, q, actor, i.ID, PaymentInput{Amount: amount, Method: "DEPOSIT", Direction: "IN", Date: today, Notes: "Cấn trừ tiền cọc"}); err != nil {
				return err
			}
			held -= amount
			out.DepositUsed += amount
		}
	}
	if !in.RefundDeposit {
		return nil
	}
	if in.RefundMethod == "" && held+out.Overpaid > 0 {
		return apperr.Field("refund_method", "Hãy chọn cách hoàn tiền.")
	}
	for _, i := range list {
		if over := i.Paid - max(i.Total, 0); i.Status != "VOID" && over > 0 {
			if err := s.pay(ctx, q, actor, i.ID, PaymentInput{Amount: over, Method: in.RefundMethod, Direction: "REFUND", Date: today, Notes: "Hoàn tiền phòng do trả phòng sớm"}); err != nil {
				return err
			}
			out.RentRefund += over
		}
	}
	if held > 0 {
		out.DepositRefund = held
		_, err = q.AddDeposit(ctx, repo.AddDepositParams{BookingID: b.ID, Type: "REFUNDED", Amount: held, Date: today, Method: in.RefundMethod, Notes: "Hoàn cọc khi trả phòng"})
	}
	return err
}

// creditRent trừ lại tiền phòng của những đêm khách không ở, ngay trên phiếu đã tính những đêm đó.
func (s *Service) creditRent(ctx context.Context, q *repo.Queries, b repo.Booking, until day.Day) ([]MoneyLine, error) {
	out := []MoneyLine{}
	_, tiers, err := s.unbilled(ctx, q, b)
	if err != nil {
		return out, err
	}
	billed, err := q.BilledRent(ctx, b.ID)
	if err != nil {
		return out, err
	}
	b.CheckOut = until
	credits := leaveCredit(b, tiers, billed)
	for _, id := range slices.Sorted(maps.Keys(credits)) {
		before, err := q.LockInvoice(ctx, id)
		if err != nil {
			return out, err
		}
		for _, i := range credits[id] {
			if err := q.AddInvoiceItem(ctx, itemParams(id, i)); err != nil {
				return out, err
			}
		}
		after, err := q.RefreshInvoice(ctx, id)
		if err != nil {
			return out, err
		}
		out = append(out, MoneyLine{Label: credits[id][0].Description, Amount: after.Total - before.Total})
	}
	return out, nil
}

// ───────────── Gia hạn, chuyển phòng, hủy ─────────────

type ChangeDatesInput struct {
	CheckIn  day.Day `json:"check_in"` // bỏ trống thì giữ nguyên; chỉ đổi được khi khách chưa nhận phòng
	CheckOut day.Day `json:"check_out" binding:"required"`
	Notes    string  `json:"notes" binding:"max=300"`
	Confirm  bool    `json:"confirm"`
}

func (s *Service) ChangeDates(ctx context.Context, actor *Actor, id int64, in ChangeDatesInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CONFIRMED" && b.Status != "CHECKED_IN" {
			return Log{}, apperr.Bad("Booking này đã kết thúc.")
		}
		from := cmp.Or(in.CheckIn, b.CheckIn)
		if from != b.CheckIn && b.Status != "CONFIRMED" {
			return Log{}, apperr.Field("check_in", "Khách đã nhận phòng nên không đổi được ngày nhận.")
		}
		if err := checkRange(b.Type, from, in.CheckOut); err != nil {
			return Log{}, err
		}
		if from == b.CheckIn && in.CheckOut == b.CheckOut {
			return Log{}, apperr.Field("check_out", "Ngày chưa thay đổi.")
		}
		kind, word, before, after := "SHORTEN", "Rút ngắn", string(b.CheckOut), string(in.CheckOut)
		if in.CheckOut > b.CheckOut {
			kind, word = "EXTEND", "Gia hạn"
			if err := assertPermit(ctx, q, b, in.CheckOut, in.Confirm); err != nil {
				return Log{}, err
			}
		}
		free := b.CheckOut // phần thêm vào phải còn trống
		if from != b.CheckIn {
			kind, word, free = "DATES", "Đổi ngày", from
			before, after = b.CheckIn.VN()+" – "+b.CheckOut.VN(), from.VN()+" – "+in.CheckOut.VN()
		}
		if kind != "SHORTEN" {
			if _, err := s.assertRoomFree(ctx, q, b.RoomID, b.ID, free, in.CheckOut); err != nil {
				return Log{}, err
			}
		}
		if err := q.SetBookingDates(ctx, repo.SetBookingDatesParams{ID: id, CheckIn: from, CheckOut: in.CheckOut}); err != nil {
			return Log{}, err
		}
		if b.Type == "SHORT_TERM" {
			if err := q.KeepNights(ctx, repo.KeepNightsParams{BookingID: id, FromDate: from, ToDate: in.CheckOut}); err != nil {
				return Log{}, err
			}
			nights, err := s.quoteNights(ctx, q, b.RoomID, from, in.CheckOut)
			if err != nil {
				return Log{}, err
			}
			for _, n := range nights {
				if n.Date >= b.CheckIn && n.Date < b.CheckOut {
					continue // đêm đã thỏa thuận giá thì giữ nguyên giá
				}
				if err := q.UpsertNight(ctx, repo.UpsertNightParams{BookingID: id, Date: n.Date, Price: n.Price}); err != nil {
					return Log{}, err
				}
			}
			inv, err := stayInvoice(ctx, q, id)
			if err != nil {
				return Log{}, err
			}
			if kind == "DATES" {
				if err := q.MoveStayPeriod(ctx, repo.MoveStayPeriodParams{ID: inv.ID, CheckIn: from, CheckOut: in.CheckOut}); err != nil {
					return Log{}, err
				}
			}
			if err := s.syncStay(ctx, q, inv.ID, id, in.CheckOut); err != nil {
				return Log{}, err
			}
		}
		err = q.InsertBookingChange(ctx, repo.InsertBookingChangeParams{BookingID: id, Type: kind, OldValue: before, NewValue: after, Notes: in.Notes})
		if kind != "DATES" {
			before, after = b.CheckOut.VN(), in.CheckOut.VN()
		}
		return Log{Action: kind, Entity: "bookings", EntityID: id, Summary: fmt.Sprintf("%s booking %s: %s → %s", word, b.Code, before, after)}, err
	})
}

type MoveInput struct {
	RoomID int64 `json:"room_id" binding:"required"`
	// Khách dài hạn đang ở: chỉ số cuối phòng cũ và chỉ số đầu phòng mới.
	OldElectric *float64 `json:"old_electric" binding:"omitempty,min=0"`
	OldWater    *float64 `json:"old_water" binding:"omitempty,min=0"`
	NewElectric *float64 `json:"new_electric" binding:"omitempty,min=0"`
	NewWater    *float64 `json:"new_water" binding:"omitempty,min=0"`
	Notes       string   `json:"notes" binding:"max=300"`
}

func (s *Service) MoveRoom(ctx context.Context, actor *Actor, id int64, in MoveInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CONFIRMED" && b.Status != "CHECKED_IN" {
			return Log{}, apperr.Bad("Booking này đã kết thúc.")
		}
		if in.RoomID == b.RoomID {
			return Log{}, apperr.Field("room_id", "Hãy chọn phòng khác phòng hiện tại.")
		}
		old, err := q.GetRoom(ctx, b.RoomID)
		if err != nil {
			return Log{}, err
		}
		today := day.Today()
		room, err := s.assertRoomFree(ctx, q, in.RoomID, b.ID, day.Max(b.CheckIn, today), day.Max(b.CheckOut, today.Add(1)))
		if err != nil {
			return Log{}, err
		}
		if b.Status == "CHECKED_IN" {
			if b.Type == "LONG_TERM" {
				if in.OldElectric == nil || in.OldWater == nil || in.NewElectric == nil || in.NewWater == nil {
					return Log{}, apperr.Field("old_electric", "Khách dài hạn: hãy ghi chỉ số điện nước của cả phòng cũ và phòng mới.")
				}
				if _, err := s.addReading(ctx, q, b, today, "OLD_END", *in.OldElectric, *in.OldWater); err != nil {
					return Log{}, err
				}
				if _, err := q.InsertReading(ctx, repo.InsertReadingParams{RoomID: in.RoomID, BookingID: id, ReadDate: today, Kind: "NEW_START", Electric: *in.NewElectric, Water: *in.NewWater}); err != nil {
					return Log{}, err
				}
			}
			if err := q.SetCleanStatus(ctx, repo.SetCleanStatusParams{ID: b.RoomID, CleanStatus: "DIRTY"}); err != nil {
				return Log{}, err
			}
		}
		err = errors.Join(q.SetBookingRoom(ctx, repo.SetBookingRoomParams{ID: id, RoomID: in.RoomID}))
		if err == nil && b.Status == "CHECKED_IN" {
			_, err = handOver(ctx, q, id, in.RoomID)
		}
		if err == nil {
			err = q.InsertBookingChange(ctx, repo.InsertBookingChangeParams{BookingID: id, Type: "MOVE_ROOM", OldValue: old.RoomNumber, NewValue: room.RoomNumber, Notes: in.Notes})
		}
		return Log{Action: "MOVE_ROOM", Entity: "bookings", EntityID: id, Summary: fmt.Sprintf("Chuyển booking %s từ phòng %s sang %s", b.Code, old.RoomNumber, room.RoomNumber)}, err
	})
}

type CancelInput struct {
	Reason string `json:"reason" binding:"required,max=300"`
	NoShow bool   `json:"no_show"`
	Refund int64  `json:"refund" binding:"min=0"`
	Method string `json:"method" binding:"omitempty,oneof=CASH TRANSFER CARD OTA"`
}

// CancelBooking: tiền đã nhận được giữ lại hoặc hoàn một phần, tùy người quản lý.
func (s *Service) CancelBooking(ctx context.Context, actor *Actor, id int64, in CancelInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CONFIRMED" {
			return Log{}, apperr.Bad("Chỉ hủy được booking chưa nhận phòng. Khách đang ở thì hãy dùng Trả phòng.")
		}
		today, refund := day.Today(), in.Refund
		if refund > 0 && (in.Method == "" || !actor.Can("payments:create")) {
			return Log{}, apperr.Field("method", "Hãy chọn cách hoàn tiền.")
		}
		invoices, err := q.ListInvoicesOfBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		for _, i := range invoices {
			if i.Status == "VOID" {
				continue
			}
			if back := min(refund, i.Paid); back > 0 {
				if err := s.pay(ctx, q, actor, i.ID, PaymentInput{Amount: back, Method: in.Method, Direction: "REFUND", Date: today, Notes: "Hoàn tiền khi hủy"}); err != nil {
					return Log{}, err
				}
				refund -= back
			}
			if err := q.VoidInvoice(ctx, repo.VoidInvoiceParams{ID: i.ID, VoidReason: "Hủy đặt phòng: " + in.Reason}); err != nil {
				return Log{}, err
			}
		}
		held, err := q.DepositHeld(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if refund > held {
			return Log{}, apperr.Field("refund", "Số tiền hoàn lớn hơn số đã nhận.")
		}
		if refund > 0 {
			if _, err := q.AddDeposit(ctx, repo.AddDepositParams{BookingID: id, Type: "REFUNDED", Amount: refund, Date: today, Method: in.Method, Notes: "Hoàn cọc khi hủy"}); err != nil {
				return Log{}, err
			}
		}
		if keep := held - refund; keep > 0 {
			if _, err := q.AddDeposit(ctx, repo.AddDepositParams{BookingID: id, Type: "FORFEITED", Amount: keep, Date: today, Method: "DEPOSIT", Notes: "Giữ cọc khi hủy"}); err != nil {
				return Log{}, err
			}
		}
		status := "CANCELLED"
		if in.NoShow {
			status = "NO_SHOW"
		}
		return Log{Action: status, Entity: "bookings", EntityID: id, Summary: fmt.Sprintf("Hủy booking %s, hoàn %s. Lý do: %s", b.Code, vnd(in.Refund), in.Reason)},
			q.SetBookingStatus(ctx, repo.SetBookingStatusParams{ID: id, Status: status})
	})
}

func (s *Service) SetFees(ctx context.Context, actor *Actor, id int64, fees []FeeInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Type != "LONG_TERM" {
			return Log{}, apperr.Bad("Phí hằng tháng chỉ dùng cho khách dài hạn.")
		}
		if err := q.DeleteFees(ctx, id); err != nil {
			return Log{}, err
		}
		for _, f := range fees {
			if err := q.AddFee(ctx, repo.AddFeeParams{BookingID: id, Name: f.Name, Amount: f.Amount, Quantity: cmp.Or(f.Quantity, 1)}); err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "FEES", Entity: "bookings", EntityID: id, Summary: "Sửa phí hằng tháng của booking " + b.Code}, nil
	})
}

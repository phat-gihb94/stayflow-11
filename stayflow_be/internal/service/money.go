package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/vietqr"
)

func itemParams(invoiceID int64, i item) repo.AddInvoiceItemParams {
	return repo.AddInvoiceItemParams{InvoiceID: invoiceID, Type: i.Type, Description: i.Description, Quantity: i.Quantity, UnitPrice: i.UnitPrice, Amount: i.Amount, OldReading: i.Old, NewReading: i.New, NoTax: i.NoTax, Goods: i.Goods}
}

type invoiceDraft struct {
	kind, title   string
	from, to, due day.Day
	items         []item
	charges       []repo.BookingCharge
	lastReading   *int64
}

func (s *Service) createInvoice(ctx context.Context, q *repo.Queries, bookingID int64, d invoiceDraft) (repo.Invoice, error) {
	n, err := q.NextCounter(ctx, "invoice")
	if err != nil {
		return repo.Invoice{}, err
	}
	for _, c := range d.charges {
		d.items = append(d.items, chargeItem(c))
	}
	if sum(d.items) < 0 {
		return repo.Invoice{}, apperr.Bad("Giảm giá lớn hơn tổng tiền hóa đơn.")
	}
	inv, err := q.CreateInvoice(ctx, repo.CreateInvoiceParams{Number: fmt.Sprintf("HD%06d", n), BookingID: bookingID, Kind: d.kind, Title: d.title,
		PeriodStart: d.from, PeriodEnd: d.to, DueDate: d.due, LastReadingID: d.lastReading})
	if err != nil {
		return inv, err
	}
	for _, i := range d.items {
		if err := q.AddInvoiceItem(ctx, itemParams(inv.ID, i)); err != nil {
			return inv, err
		}
	}
	for _, c := range d.charges {
		if err := q.BillCharge(ctx, repo.BillChargeParams{ID: c.ID, InvoiceID: &inv.ID}); err != nil {
			return inv, err
		}
	}
	return q.RefreshInvoice(ctx, inv.ID)
}

func chargeItem(c repo.BookingCharge) item {
	return item{Type: c.Type, Description: c.Description, Quantity: float64(c.Quantity), UnitPrice: c.UnitPrice, Amount: int64(c.Quantity) * c.UnitPrice, Goods: c.Goods}
}

// addCharge: ngắn hạn cộng thẳng vào hóa đơn đang mở; dài hạn chờ tới phiếu kế tiếp.
func (s *Service) addCharge(ctx context.Context, q *repo.Queries, b repo.Booking, in ChargeInput) (repo.BookingCharge, error) {
	if in.Type == "DISCOUNT" {
		in.UnitPrice = -in.UnitPrice
	}
	c, err := q.AddCharge(ctx, repo.AddChargeParams{BookingID: b.ID, Type: in.Type, Description: in.Description, Quantity: in.Quantity, UnitPrice: in.UnitPrice, Goods: in.goods})
	if err != nil || b.Type == "LONG_TERM" {
		return c, err
	}
	inv, err := stayInvoice(ctx, q, b.ID)
	if err != nil {
		return c, err
	}
	if err := errors.Join(q.AddInvoiceItem(ctx, itemParams(inv.ID, chargeItem(c)))); err != nil {
		return c, err
	}
	if err := q.BillCharge(ctx, repo.BillChargeParams{ID: c.ID, InvoiceID: &inv.ID}); err != nil {
		return c, err
	}
	inv, err = q.RefreshInvoice(ctx, inv.ID)
	if err == nil && inv.Total < 0 {
		err = apperr.Bad("Giảm giá lớn hơn tổng tiền hóa đơn.")
	}
	return c, err
}

func (s *Service) AddCharge(ctx context.Context, actor *Actor, bookingID int64, in ChargeInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := activeBooking(ctx, q, bookingID)
		if err != nil {
			return Log{}, err
		}
		_, err = s.addCharge(ctx, q, b, in)
		return Log{Action: "CHARGE", Entity: "bookings", EntityID: b.ID, Summary: fmt.Sprintf("Thêm vào booking %s: %s, %s", b.Code, in.Description, vnd(int64(in.Quantity)*in.UnitPrice))}, err
	})
}

func activeBooking(ctx context.Context, q *repo.Queries, id int64) (repo.Booking, error) {
	b, err := q.LockBooking(ctx, id)
	if err == nil && b.Status != "CONFIRMED" && b.Status != "CHECKED_IN" {
		err = apperr.Bad("Booking này đã kết thúc.")
	}
	return b, err
}

// addReading chặn chỉ số nhỏ hơn lần trước. Trả về mã lần ghi, để ảnh đồng hồ gắn vào đúng chỗ.
func (s *Service) addReading(ctx context.Context, q *repo.Queries, b repo.Booking, date day.Day, kind string, electric, water float64) (int64, error) {
	list, err := q.ListReadings(ctx, b.ID)
	if err != nil {
		return 0, err
	}
	if len(list) > 0 {
		last := list[len(list)-1]
		if electric < last.Electric {
			return 0, apperr.Field("electric", fmt.Sprintf("Số điện mới nhỏ hơn số cũ (%g). Nếu đã thay đồng hồ, hãy dùng mục Thay đồng hồ.", last.Electric))
		}
		if water < last.Water {
			return 0, apperr.Field("water", fmt.Sprintf("Số nước mới nhỏ hơn số cũ (%g). Nếu đã thay đồng hồ, hãy dùng mục Thay đồng hồ.", last.Water))
		}
	}
	r, err := q.InsertReading(ctx, repo.InsertReadingParams{RoomID: b.RoomID, BookingID: b.ID, ReadDate: date, Kind: kind, Electric: electric, Water: water})
	return r.ID, err
}

type MeterInput struct {
	OldElectric float64 `json:"old_electric" binding:"min=0"`
	OldWater    float64 `json:"old_water" binding:"min=0"`
	NewElectric float64 `json:"new_electric" binding:"min=0"`
	NewWater    float64 `json:"new_water" binding:"min=0"`
}

func (s *Service) ReplaceMeter(ctx context.Context, actor *Actor, bookingID int64, in MeterInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := activeBooking(ctx, q, bookingID)
		if err != nil {
			return Log{}, err
		}
		if b.Type != "LONG_TERM" || b.Status != "CHECKED_IN" {
			return Log{}, apperr.Bad("Chỉ ghi thay đồng hồ cho khách dài hạn đang ở.")
		}
		if _, err := s.addReading(ctx, q, b, day.Today(), "OLD_END", in.OldElectric, in.OldWater); err != nil {
			return Log{}, err
		}
		_, err = q.InsertReading(ctx, repo.InsertReadingParams{RoomID: b.RoomID, BookingID: b.ID, ReadDate: day.Today(), Kind: "NEW_START", Electric: in.NewElectric, Water: in.NewWater})
		return Log{Action: "METER", Entity: "bookings", EntityID: b.ID, Summary: "Thay đồng hồ điện nước, booking " + b.Code}, err
	})
}

// unbilled gom điện nước chưa tính, và các khoản phát sinh đang chờ.
func (s *Service) unbilled(ctx context.Context, q *repo.Queries, b repo.Booking) (d invoiceDraft, tiers []Tier, err error) {
	c, e1 := q.GetSettings(ctx)
	readings, e2 := q.ListReadings(ctx, b.ID)
	after, e3 := q.LastBilledReading(ctx, b.ID)
	charges, e4 := q.PendingCharges(ctx, b.ID)
	if err = errors.Join(e1, e2, e3, e4); err != nil {
		return
	}
	if tiers, err = parseTiers(c.OddMonthTiers); err != nil {
		return
	}
	d.charges = charges
	d.items, d.lastReading, err = utilityItems(readings, after, c.ElectricUnitPrice, c.WaterUnitPrice)
	return
}

func (s *Service) billMonth(ctx context.Context, q *repo.Queries, b repo.Booking, month, due day.Day) (*repo.Invoice, error) {
	d, tiers, err := s.unbilled(ctx, q, b)
	if err != nil {
		return nil, err
	}
	rent, err := newRentBook(ctx, q, b.ID)
	if err != nil {
		return nil, err
	}
	room, ok := roomItem(b, tiers, rent.renewals, month)
	if !ok {
		return nil, apperr.Bad("Booking " + b.Code + " không ở trong tháng này.")
	}
	fees, err := q.ListFees(ctx, b.ID)
	if err != nil {
		return nil, err
	}
	items := append([]item{room}, extraRent(b, tiers, rent.renewals, rent.billed, month.MonthStart())...)
	for _, f := range fees {
		items = append(items, item{Type: "SERVICE", Description: f.Name, Quantity: float64(f.Quantity), UnitPrice: f.Amount, Amount: int64(f.Quantity) * f.Amount})
	}
	d.items = append(items, d.items...)
	d.kind, d.title, d.due = "MONTHLY", "Phiếu tháng "+month.VN()[3:], due
	d.from, d.to = month.MonthStart(), month.NextMonth()
	inv, err := s.createInvoice(ctx, q, b.ID, d)
	return &inv, err
}

// rentBook là các phụ lục và tiền phòng đã lên phiếu, đủ để biết mỗi tháng tính giá nào và còn thiếu bao nhiêu.
type rentBook struct {
	renewals []repo.BookingRenewal
	billed   []repo.BilledRentRow
}

func newRentBook(ctx context.Context, q *repo.Queries, bookingID int64) (r rentBook, err error) {
	var e1, e2 error
	r.renewals, e1 = q.ListRenewals(ctx, bookingID)
	r.billed, e2 = q.BilledRent(ctx, bookingID)
	return r, errors.Join(e1, e2)
}

// billFinal: điện nước cuối, khoản phát sinh, và tiền phòng của các tháng chưa lập phiếu.
func (s *Service) billFinal(ctx context.Context, q *repo.Queries, b repo.Booking, until day.Day) (*repo.Invoice, error) {
	d, tiers, err := s.unbilled(ctx, q, b)
	if err != nil {
		return nil, err
	}
	invoices, err := q.ListInvoicesOfBooking(ctx, b.ID)
	if err != nil {
		return nil, err
	}
	billed := map[day.Day]bool{}
	for _, i := range invoices {
		if i.Kind == "MONTHLY" && i.Status != "VOID" {
			billed[i.PeriodStart] = true
		}
	}
	rent, err := newRentBook(ctx, q, b.ID)
	if err != nil {
		return nil, err
	}
	stay := b
	stay.CheckOut = until
	rooms := extraRent(stay, tiers, rent.renewals, rent.billed, until)
	for m := b.CheckIn.MonthStart(); m < until; m = m.NextMonth() {
		if it, ok := roomItem(stay, tiers, rent.renewals, m); ok && !billed[m] {
			rooms = append(rooms, it)
		}
	}
	d.items = append(rooms, d.items...)
	if len(d.items)+len(d.charges) == 0 {
		return nil, nil
	}
	d.kind, d.title, d.from, d.to, d.due = "FINAL", "Quyết toán trả phòng "+b.Code, until.MonthStart(), until, day.Today()
	inv, err := s.createInvoice(ctx, q, b.ID, d)
	return &inv, err
}

// ───────────── Chốt điện nước hằng tháng ─────────────

type MonthlyRow struct {
	BookingID    int64   `json:"booking_id"`
	Code         string  `json:"code"`
	RoomNumber   string  `json:"room_number"`
	GuestName    string  `json:"guest_name"`
	LastElectric float64 `json:"last_electric"`
	LastWater    float64 `json:"last_water"`
	LastDate     day.Day `json:"last_date"`
	// Mức dùng bình quân mỗi ngày của kỳ trước, để màn hình cảnh báo khi kỳ này tăng bất thường.
	DailyElectric float64            `json:"daily_electric"`
	DailyWater    float64            `json:"daily_water"`
	Billed        bool               `json:"billed"`
	Items         []repo.InvoiceItem `json:"items,omitempty"`
	Total         int64              `json:"total"`
	TaxMode       string             `json:"tax_mode,omitempty"`
	TaxTotal      int64              `json:"tax_total"`
	InvoiceID     int64              `json:"invoice_id,omitempty"`
	ReadingID     int64              `json:"reading_id,omitempty"` // lần ghi vừa lập, để gửi ảnh đồng hồ
}

func (s *Service) monthlyRows(ctx context.Context, q *repo.Queries, month day.Day) ([]MonthlyRow, error) {
	rows, err := q.LongTermInMonth(ctx, repo.LongTermInMonthParams{MonthStart: month.MonthStart(), MonthEnd: month.NextMonth()})
	if err != nil {
		return nil, err
	}
	out := make([]MonthlyRow, len(rows))
	for i, r := range rows {
		m := MonthlyRow{BookingID: r.ID, Code: r.Code, RoomNumber: r.RoomNumber, GuestName: r.GuestName}
		readings, e1 := q.ListReadings(ctx, r.ID)
		invoices, e2 := q.ListInvoicesOfBooking(ctx, r.ID)
		if err := errors.Join(e1, e2); err != nil {
			return nil, err
		}
		if n := len(readings); n > 0 {
			m.LastElectric, m.LastWater, m.LastDate = readings[n-1].Electric, readings[n-1].Water, readings[n-1].ReadDate
			m.DailyElectric, m.DailyWater = dailyUse(readings)
		}
		for _, inv := range invoices {
			if inv.Kind == "MONTHLY" && inv.Status != "VOID" && inv.PeriodStart == month.MonthStart() {
				m.Billed, m.Total, m.InvoiceID = true, inv.Total, inv.ID
			}
		}
		out[i] = m
	}
	return out, nil
}

func (s *Service) MonthlyPreview(ctx context.Context, month day.Day) ([]MonthlyRow, error) {
	return s.monthlyRows(ctx, s.q, month)
}

type MonthlyInput struct {
	Month    day.Day `json:"month" binding:"required"`
	DueDate  day.Day `json:"due_date" binding:"required"`
	Readings []struct {
		BookingID int64   `json:"booking_id" binding:"required"`
		Electric  float64 `json:"electric" binding:"min=0,max=10000000"`
		Water     float64 `json:"water" binding:"min=0,max=10000000"`
	} `json:"readings" binding:"required,min=1,max=200,dive"`
	DryRun  bool `json:"dry_run"`
	Confirm bool `json:"confirm"` // đã đọc cảnh báo giá điện cao hơn hóa đơn mà vẫn lập
}

func (s *Service) BillMonthly(ctx context.Context, actor *Actor, in MonthlyInput) ([]MonthlyRow, error) {
	var out []MonthlyRow
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		over, e1 := electricOver(ctx, q)
		rows, e2 := s.monthlyRows(ctx, q, in.Month)
		if err := errors.Join(e1, e2); err != nil {
			return Log{}, err
		}
		if over != nil && !in.DryRun && !in.Confirm {
			return Log{}, apperr.Confirm("confirm", over.text()+" Thu cao hơn hóa đơn điện lực có thể bị phạt và phải trả lại phần thu dư. Vẫn lập phiếu?")
		}
		for _, r := range in.Readings {
			for _, row := range rows {
				if row.BookingID != r.BookingID || row.Billed {
					continue
				}
				b, err := q.LockBooking(ctx, r.BookingID)
				if err != nil {
					return Log{}, err
				}
				if row.ReadingID, err = s.addReading(ctx, q, b, day.Today(), "MONTHLY", r.Electric, r.Water); err != nil {
					var e *apperr.Error
					if errors.As(err, &e) {
						return Log{}, apperr.Field(fmt.Sprintf("booking_%d", b.ID), "Phòng "+row.RoomNumber+": "+e.Message)
					}
					return Log{}, err
				}
				inv, err := s.billMonth(ctx, q, b, in.Month, in.DueDate)
				if err != nil {
					return Log{}, err
				}
				row.Total, row.InvoiceID, row.TaxMode, row.TaxTotal = inv.Total, inv.ID, inv.TaxMode, inv.TaxTotal
				if row.Items, err = q.ListInvoiceItems(ctx, inv.ID); err != nil {
					return Log{}, err
				}
				out = append(out, row)
			}
		}
		if len(out) == 0 {
			return Log{}, apperr.Bad("Các phòng đã chọn đều có phiếu tháng này rồi.")
		}
		if in.DryRun {
			return Log{}, errDryRun
		}
		note := fmt.Sprintf("Lập %d phiếu tháng %s", len(out), in.Month.VN()[3:])
		if over != nil {
			note += ". Đã xác nhận vẫn thu: " + over.text()
		}
		return Log{Action: "BILL_MONTH", Entity: "invoices", Summary: note}, nil
	})
	if errors.Is(err, errDryRun) {
		for i := range out {
			out[i].InvoiceID, out[i].ReadingID = 0, 0
		}
		err = nil
	}
	return out, err
}

// ───────────── Hóa đơn và khoản thu ─────────────

type InvoiceFilter struct {
	Page
	Status string `form:"status"`
	Search string `form:"search" binding:"max=60"`
	Range
}

func (s *Service) ListInvoices(ctx context.Context, f InvoiceFilter) (*List[repo.ListInvoicesRow], error) {
	from, to, err := f.times()
	if err != nil {
		return nil, err
	}
	limit, offset := f.bounds()
	rows, err := s.q.ListInvoices(ctx, repo.ListInvoicesParams{Status: f.Status, Search: f.Search, Today: day.Today(), FromAt: from, ToAt: to, Lim: limit, Off: offset})
	out := &List[repo.ListInvoicesRow]{Items: rows}
	if len(rows) > 0 {
		out.Total = rows[0].TotalCount
	}
	return out, err
}

type InvoiceDetail struct {
	repo.GetInvoiceRow
	Items    []repo.InvoiceItem     `json:"items"`
	Payments []repo.ListPaymentsRow `json:"payments"`
	Property InvoiceProperty        `json:"property"`
	QR       string                 `json:"qr,omitempty"`
	PayNote  string                 `json:"pay_note,omitempty"` // thay cho QR khi khách không dùng được VietQR
	Texts    map[string]string      `json:"texts"`              // tên thuế và lời cảm ơn, lấy từ Thông số hệ thống
}

type InvoiceProperty struct {
	Name        string `json:"name"`
	Address     string `json:"address"`
	Phone       string `json:"phone"`
	BankName    string `json:"bank_name"`
	BankAccount string `json:"bank_account_no"`
	BankHolder  string `json:"bank_account_name"`
}

func (s *Service) GetInvoice(ctx context.Context, id int64) (*InvoiceDetail, error) {
	inv, err := s.q.GetInvoice(ctx, id)
	if err != nil {
		return nil, err
	}
	d := &InvoiceDetail{GetInvoiceRow: inv, Payments: []repo.ListPaymentsRow{}}
	var e1 error
	d.Items, e1 = s.q.ListInvoiceItems(ctx, id)
	payments, e2 := s.q.ListPayments(ctx, inv.BookingID)
	c, e3 := s.Settings(ctx)
	cfg, e4 := s.config(ctx)
	guest, e5 := s.q.InvoiceGuest(ctx, id)
	if err := errors.Join(e1, e2, e3, e4, e5); err != nil {
		return nil, err
	}
	d.Texts = map[string]string{"tax_vi": cfg["tax.name_vi"], "tax_en": cfg["tax.name_en"], "thanks_vi": cfg["invoice.thanks_vi"], "thanks_en": cfg["invoice.thanks_en"]}
	for _, p := range payments {
		if p.InvoiceID == id {
			d.Payments = append(d.Payments, p)
		}
	}
	d.Property = InvoiceProperty{c.PropertyName, c.PropertyAddress, c.ContactPhone, c.Banks[c.BankBin], c.BankAccountNo, c.BankAccountName}
	if due := inv.Total - inv.Paid; due > 0 && inv.Status != "VOID" {
		// VietQR cần app ngân hàng Việt Nam. Khách nước ngoài thuê theo tháng thường đã có, khách du lịch thì không.
		if guest.Nationality != "VN" && inv.BookingType == "SHORT_TERM" {
			d.PayNote = cfg["invoice.pay_foreign_en"]
		} else if c.BankBin != "" {
			d.QR = vietqr.Payload(c.BankBin, c.BankAccountNo, due, inv.Number)
		}
	}
	return d, nil
}

type PaymentInput struct {
	Amount    int64   `json:"amount" binding:"required,min=1,max=100000000000"`
	Method    string  `json:"method" binding:"required,oneof=CASH TRANSFER CARD OTA DEPOSIT"`
	Direction string  `json:"direction" binding:"required,oneof=IN REFUND"`
	Date      day.Day `json:"date" binding:"required"`
	Notes     string  `json:"notes" binding:"max=300"`
}

func (s *Service) pay(ctx context.Context, q *repo.Queries, actor *Actor, invoiceID int64, in PaymentInput) error {
	inv, err := q.LockInvoice(ctx, invoiceID)
	if err != nil {
		return err
	}
	switch {
	case inv.Status == "VOID":
		return apperr.Bad("Hóa đơn này đã hủy.")
	case in.Date > day.Today():
		return apperr.Field("date", "Ngày thu không được ở tương lai.")
	case in.Direction == "IN" && in.Amount > inv.Total-inv.Paid:
		return apperr.Field("amount", "Số tiền lớn hơn số còn phải thu ("+vnd(max(inv.Total-inv.Paid, 0))+").")
	case in.Direction == "REFUND" && (in.Amount > inv.Paid || in.Method == "DEPOSIT"):
		return apperr.Field("amount", "Không hoàn được quá số đã thu ("+vnd(inv.Paid)+").")
	}
	id, err := q.CreatePayment(ctx, repo.CreatePaymentParams{BookingID: inv.BookingID, InvoiceID: inv.ID, Direction: in.Direction, Amount: in.Amount,
		Method: in.Method, PaidDate: in.Date, ReceivedBy: &actor.ID, Notes: in.Notes})
	if err != nil {
		return err
	}
	if in.Method == "DEPOSIT" {
		held, err := q.DepositHeld(ctx, inv.BookingID)
		if err != nil {
			return err
		}
		if in.Amount > held {
			return apperr.Field("amount", "Tiền cọc đang giữ chỉ còn "+vnd(held)+".")
		}
		if _, err := q.AddDeposit(ctx, repo.AddDepositParams{BookingID: inv.BookingID, Type: "APPLIED", Amount: in.Amount, Date: in.Date, Method: "DEPOSIT", PaymentID: &id}); err != nil {
			return err
		}
	}
	_, err = q.RefreshInvoice(ctx, inv.ID)
	return err
}

func (s *Service) Pay(ctx context.Context, actor *Actor, invoiceID int64, in PaymentInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		inv, err := s.q.GetInvoice(ctx, invoiceID)
		if err != nil {
			return Log{}, err
		}
		if _, err := q.LockBooking(ctx, inv.BookingID); err != nil { // giữ thứ tự khóa: booking trước, hóa đơn sau
			return Log{}, err
		}
		word := "Thu "
		if in.Direction == "REFUND" {
			word = "Hoàn "
		}
		return Log{Action: "PAYMENT", Entity: "invoices", EntityID: invoiceID, Summary: word + vnd(in.Amount) + " cho hóa đơn " + inv.Number}, s.pay(ctx, q, actor, invoiceID, in)
	})
}

type ReasonInput struct {
	Reason string `json:"reason" binding:"required,min=3,max=300"`
}

func (s *Service) VoidPayment(ctx context.Context, actor *Actor, id int64, reason string) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		p, err := q.LockPayment(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if p.VoidedAt != nil {
			return Log{}, apperr.Bad("Khoản này đã hủy rồi.")
		}
		if err := q.VoidPayment(ctx, repo.VoidPaymentParams{ID: id, VoidReason: reason}); err != nil {
			return Log{}, err
		}
		if err := q.VoidDepositOfPayment(ctx, &id); err != nil {
			return Log{}, err
		}
		inv, err := q.RefreshInvoice(ctx, p.InvoiceID)
		return Log{Action: "VOID_PAYMENT", Entity: "invoices", EntityID: inv.ID, Summary: fmt.Sprintf("Hủy khoản %s của hóa đơn %s. Lý do: %s", vnd(p.Amount), inv.Number, reason)}, err
	})
}

func (s *Service) VoidInvoice(ctx context.Context, actor *Actor, id int64, reason string) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		inv, err := q.LockInvoice(ctx, id)
		if err != nil {
			return Log{}, err
		}
		after, err := q.LastBilledReading(ctx, inv.BookingID)
		if err != nil {
			return Log{}, err
		}
		switch {
		case inv.Status == "VOID":
			return Log{}, apperr.Bad("Hóa đơn này đã hủy rồi.")
		case inv.Kind == "STAY":
			return Log{}, apperr.Bad("Hóa đơn tiền phòng ngắn hạn đi theo booking. Hãy hủy booking, hoặc thêm khoản giảm giá.")
		case inv.Paid != 0:
			return Log{}, apperr.Bad("Hóa đơn đã thu tiền. Hãy hủy các khoản thu trước.")
		case inv.LastReadingID != nil && after > *inv.LastReadingID:
			return Log{}, apperr.Bad("Đã có phiếu mới hơn dùng chỉ số điện nước sau đó. Hãy hủy phiếu mới nhất trước.")
		}
		err = errors.Join(q.VoidInvoice(ctx, repo.VoidInvoiceParams{ID: id, VoidReason: reason}), q.ReleaseCharges(ctx, &id))
		return Log{Action: "VOID", Entity: "invoices", EntityID: id, Summary: "Hủy hóa đơn " + inv.Number + ". Lý do: " + reason}, err
	})
}

type DepositInput struct {
	Type   string  `json:"type" binding:"required,oneof=RECEIVED REFUNDED FORFEITED"`
	Amount int64   `json:"amount" binding:"required,min=1,max=10000000000"`
	Method string  `json:"method" binding:"required,oneof=CASH TRANSFER CARD"`
	Date   day.Day `json:"date" binding:"required"`
	Notes  string  `json:"notes" binding:"max=300"`
}

func (s *Service) AddDeposit(ctx context.Context, actor *Actor, bookingID int64, in DepositInput) error {
	if in.Date > day.Today() {
		return apperr.Field("date", "Ngày không được ở tương lai.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, bookingID)
		if err != nil {
			return Log{}, err
		}
		if b.Type != "LONG_TERM" {
			return Log{}, apperr.Bad("Tiền cọc chỉ dùng cho khách dài hạn. Khách ngắn hạn hãy ghi khoản thu vào hóa đơn.")
		}
		held, err := q.DepositHeld(ctx, bookingID)
		if err != nil {
			return Log{}, err
		}
		if in.Type != "RECEIVED" && in.Amount > held {
			return Log{}, apperr.Field("amount", "Tiền cọc đang giữ chỉ còn "+vnd(held)+".")
		}
		_, err = q.AddDeposit(ctx, repo.AddDepositParams{BookingID: bookingID, Type: in.Type, Amount: in.Amount, Date: in.Date, Method: in.Method, Notes: in.Notes})
		word := map[string]string{"RECEIVED": "Nhận cọc", "REFUNDED": "Hoàn cọc", "FORFEITED": "Giữ cọc"}[in.Type]
		return Log{Action: "DEPOSIT", Entity: "bookings", EntityID: bookingID, Summary: fmt.Sprintf("%s %s, booking %s", word, vnd(in.Amount), b.Code)}, err
	})
}

// ───────────── Chi phí ─────────────

type ExpenseInput struct {
	Date        day.Day `json:"date" binding:"required"`
	Category    string  `json:"category" binding:"required,max=40"`
	Amount      int64   `json:"amount" binding:"required,min=1,max=100000000000"`
	RoomID      *int64  `json:"room_id"`
	Description string  `json:"description" binding:"max=300"`
}

type ExpenseQuery struct {
	Query
	Range
	Category string `form:"category" binding:"max=40"`
}

type Expenses struct {
	List[repo.ListExpensesRow]
	Totals []repo.ExpenseTotalsRow `json:"totals"` // tổng theo loại của mọi dòng khớp, không chỉ trang đang xem
}

func (s *Service) ListExpenses(ctx context.Context, _ *Actor, in ExpenseQuery) (*Expenses, error) {
	if err := in.check(); err != nil {
		return nil, err
	}
	if in.From == "" || in.To == "" {
		return nil, apperr.Field("from", "Hãy chọn đủ hai ngày.")
	}
	limit, offset := in.bounds()
	rows, e1 := s.q.ListExpenses(ctx, repo.ListExpensesParams{FromDate: in.From, ToDate: in.To.Add(1), Category: in.Category, Search: in.Search, Lim: limit, Off: offset})
	totals, e2 := s.q.ExpenseTotals(ctx, repo.ExpenseTotalsParams{FromDate: in.From, ToDate: in.To.Add(1), Category: in.Category, Search: in.Search})
	list, err := listOf(rows, errors.Join(e1, e2), func(r repo.ListExpensesRow) int64 { return r.TotalCount })
	return &Expenses{list, totals}, err
}

func (s *Service) CreateExpense(ctx context.Context, actor *Actor, in ExpenseInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if err := useLookup(ctx, q, "EXPENSE", in.Category, "category"); err != nil {
			return Log{}, err
		}
		id, err := q.CreateExpense(ctx, repo.CreateExpenseParams{Date: in.Date, Category: in.Category, Amount: in.Amount, RoomID: in.RoomID, Description: in.Description})
		return Log{Action: "CREATE", Entity: "expenses", EntityID: id, Summary: strings.TrimSpace("Ghi chi " + vnd(in.Amount) + " " + in.Description)}, err
	})
}

func (s *Service) DeleteExpense(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		e, err := q.DeleteExpense(ctx, id)
		return Log{Action: "DELETE", Entity: "expenses", EntityID: id, Summary: strings.TrimSpace("Xóa khoản chi " + vnd(e.Amount) + " " + e.Description)}, err
	})
}

// ───────────── Kho ─────────────

type ProductInput struct {
	Name      string `json:"name" binding:"required,max=100"`
	Unit      string `json:"unit" binding:"required,max=20"`
	SalePrice int64  `json:"sale_price" binding:"min=0,max=1000000000"`
	MinStock  int32  `json:"min_stock" binding:"min=0,max=100000"`
	IsActive  bool   `json:"is_active"`
	Version   int32  `json:"version"`
}

func (s *Service) ListProducts(ctx context.Context) ([]repo.ListProductsRow, error) {
	return s.q.ListProducts(ctx)
}

// StockQuery: ngày để trống là không giới hạn phía đó.
// Range là khoảng ngày trong query, tính cả hai đầu, theo giờ Việt Nam. Bỏ trống đầu nào thì không giới hạn đầu đó.
type Range struct {
	From day.Day `form:"from"`
	To   day.Day `form:"to"`
}

func (r Range) check() error {
	for name, d := range map[string]day.Day{"from": r.From, "to": r.To} {
		if d == "" {
			continue
		}
		if _, err := day.Parse(string(d)); err != nil {
			return apperr.Field(name, "Ngày không hợp lệ.")
		}
	}
	if r.To != "" && r.To < r.From {
		return apperr.Field("to", "Ngày cuối phải từ ngày đầu trở đi.")
	}
	return nil
}

func (r Range) times() (from, to time.Time, err error) {
	if err = r.check(); err != nil {
		return
	}
	first, last := r.From, r.To
	if first == "" {
		first = "1900-01-01"
	}
	if last == "" {
		last = "2199-12-31"
	}
	return first.Start(), last.Add(1).Start(), nil
}

// period là khoảng ngày viết cho người đọc.
func (r Range) period() string {
	switch {
	case r.From != "" && r.To != "":
		return "Từ " + r.From.VN() + " đến " + r.To.VN()
	case r.From != "":
		return "Từ " + r.From.VN()
	case r.To != "":
		return "Đến " + r.To.VN()
	}
	return ""
}

type StockQuery struct {
	Query
	Range
	ProductID int64  `form:"product_id"`
	Type      string `form:"type" binding:"omitempty,oneof=IN OUT SALE ADJUST"`
}

func (q *StockQuery) check() error {
	if q.From == "" {
		q.From = "2000-01-01"
	}
	if q.To == "" {
		q.To = day.Today()
	}
	return q.Range.check()
}

func (q StockQuery) rows(limit, offset int32) repo.ListStockMovementsParams {
	return repo.ListStockMovementsParams{ProductID: q.ProductID, Type: q.Type, FromDate: q.From, ToDate: q.To, Search: q.Search, Lim: limit, Off: offset}
}

func (s *Service) StockHistory(ctx context.Context, _ *Actor, in StockQuery) (List[repo.ListStockMovementsRow], error) {
	if err := in.check(); err != nil {
		return List[repo.ListStockMovementsRow]{}, err
	}
	rows, err := s.q.ListStockMovements(ctx, in.rows(in.bounds()))
	return listOf(rows, err, func(r repo.ListStockMovementsRow) int64 { return r.TotalCount })
}

// StockSummary tính đủ mọi loại nhập xuất trong khoảng ngày, dù màn hình đang lọc một loại.
func (s *Service) StockSummary(ctx context.Context, _ *Actor, in StockQuery) (List[repo.StockSummaryRow], error) {
	if err := in.check(); err != nil {
		return List[repo.StockSummaryRow]{}, err
	}
	rows, err := s.q.StockSummary(ctx, repo.StockSummaryParams{FromDate: in.From, ToDate: in.To, ProductID: in.ProductID})
	return PageOf(rows, in.Page), err
}

type stockBook struct {
	Rows    []repo.ListStockMovementsRow
	Summary []repo.StockSummaryRow
}

func (s *Service) stockBook(ctx context.Context, in StockQuery) (h stockBook, err error) {
	if err = in.check(); err != nil {
		return h, err
	}
	var e1, e2 error
	h.Rows, e1 = s.q.ListStockMovements(ctx, in.rows(maxExportRows+1, 0))
	h.Summary, e2 = s.q.StockSummary(ctx, repo.StockSummaryParams{FromDate: in.From, ToDate: in.To, ProductID: in.ProductID})
	return h, errors.Join(e1, e2, tooMany(h.Rows, maxExportRows))
}

func (s *Service) SaveProduct(ctx context.Context, actor *Actor, id int64, in ProductInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if id == 0 {
			id, err := q.CreateProduct(ctx, repo.CreateProductParams{Name: in.Name, Unit: in.Unit, SalePrice: in.SalePrice, MinStock: in.MinStock})
			return Log{Action: "CREATE", Entity: "products", EntityID: id, Summary: "Thêm sản phẩm " + in.Name}, err
		}
		return Log{Action: "UPDATE", Entity: "products", EntityID: id, Summary: "Sửa sản phẩm " + in.Name}, stale(q.UpdateProduct(ctx, repo.UpdateProductParams{
			ID: id, Name: in.Name, Unit: in.Unit, SalePrice: in.SalePrice, MinStock: in.MinStock, IsActive: in.IsActive, Version: in.Version}))
	})
}

type StockInput struct {
	Type      string `json:"type" binding:"required,oneof=IN OUT SALE COUNT"`
	Quantity  int32  `json:"quantity" binding:"min=0,max=1000000"` // COUNT: số đếm thực tế
	UnitCost  int64  `json:"unit_cost" binding:"min=0,max=1000000000"`
	BookingID *int64 `json:"booking_id"`
	Notes     string `json:"notes" binding:"max=300"`
}

// MoveStock: nhập kho tự ghi một khoản chi; bán vào phòng tự cộng vào hóa đơn của khách.
func (s *Service) MoveStock(ctx context.Context, actor *Actor, productID int64, in StockInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		var b repo.Booking
		var err error
		if in.Type == "SALE" {
			if in.BookingID == nil {
				return Log{}, apperr.Field("booking_id", "Hãy chọn phòng của khách mua.")
			}
			if !actor.Can("bookings:update") {
				return Log{}, apperr.Forbidden
			}
			if b, err = activeBooking(ctx, q, *in.BookingID); err != nil {
				return Log{}, err
			}
		} else {
			in.BookingID = nil
		}
		p, err := q.LockProduct(ctx, productID)
		if err != nil {
			return Log{}, err
		}
		stock, err := q.StockOf(ctx, productID)
		if err != nil {
			return Log{}, err
		}
		kind, delta, word := in.Type, int64(in.Quantity), "Nhập kho"
		switch in.Type {
		case "OUT":
			delta, word = -delta, "Xuất dùng"
		case "SALE":
			delta, word = -delta, "Bán cho booking "+b.Code
		case "COUNT":
			kind, delta, word = "ADJUST", delta-stock, "Kiểm kho, chênh lệch"
		}
		if delta == 0 {
			return Log{}, apperr.Field("quantity", "Số lượng không thay đổi.")
		}
		if stock+delta < 0 {
			return Log{}, apperr.Field("quantity", fmt.Sprintf("Trong kho chỉ còn %d %s.", stock, p.Unit))
		}
		if err := q.AddStockMovement(ctx, repo.AddStockMovementParams{ProductID: productID, Type: kind, Quantity: int32(delta), UnitCost: in.UnitCost, BookingID: in.BookingID, UserID: &actor.ID, Notes: in.Notes}); err != nil {
			return Log{}, err
		}
		if cost := delta * in.UnitCost; in.Type == "IN" && cost > 0 {
			_, err = q.CreateExpense(ctx, repo.CreateExpenseParams{Date: day.Today(), Category: "AMENITIES", Amount: cost, Description: fmt.Sprintf("Nhập %d %s %s", delta, p.Unit, p.Name)})
		}
		if in.Type == "SALE" {
			_, err = s.addCharge(ctx, q, b, ChargeInput{Type: "EXTRA", Description: p.Name, Quantity: in.Quantity, UnitPrice: p.SalePrice, goods: true})
		}
		return Log{Action: "STOCK_" + kind, Entity: "products", EntityID: productID, Summary: fmt.Sprintf("%s: %+d %s %s", word, delta, p.Unit, p.Name)}, err
	})
}

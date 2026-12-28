package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/papers"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/vietqr"
)

// ───────────── Phiếu xác nhận đặt phòng ─────────────

// slipPlaceholders: cố ý không có số giấy tờ, vì phiếu này đi ra ngoài hệ thống.
var slipPlaceholders = []string{"ten_khach", "ma", "phong", "ngay_nhan", "ngay_tra", "co_so", "dien_thoai"}

// slipDefaults là câu dùng khi người quản lý chưa soạn riêng.
var slipDefaults = repo.ConfirmTemplate{
	TitleVi: "Xác nhận đặt phòng", TitleEn: "Booking confirmation",
	GreetingVi: "Chào {ten_khach},\n\nCảm ơn bạn đã chọn {co_so}. Phòng của bạn đã được giữ, mã đặt phòng {ma}.",
	GreetingEn: "Dear {ten_khach},\n\nThank you for choosing {co_so}. Your room is reserved, booking code {ma}.",
	ClosingVi:  "Bạn nhắn giúp chúng tôi giờ đến dự kiến nhé. Hẹn gặp bạn!",
	ClosingEn:  "Please let us know your expected arrival time. See you soon!",
}

type ConfirmSettings struct {
	repo.ConfirmTemplate
	Defaults     repo.ConfirmTemplate `json:"defaults"`
	Placeholders []string             `json:"placeholders"`
}

func (s *Service) ConfirmSettings(ctx context.Context, _ *Actor) (*ConfirmSettings, error) {
	t, err := s.q.GetConfirmTemplate(ctx)
	return &ConfirmSettings{t, slipDefaults, slipPlaceholders}, err
}

type ConfirmInput struct {
	TitleVi    string `json:"title_vi" binding:"max=120"`
	TitleEn    string `json:"title_en" binding:"max=120"`
	GreetingVi string `json:"greeting_vi" binding:"max=2000"`
	GreetingEn string `json:"greeting_en" binding:"max=2000"`
	ClosingVi  string `json:"closing_vi" binding:"max=2000"`
	ClosingEn  string `json:"closing_en" binding:"max=2000"`
	CancelVi   string `json:"cancel_vi" binding:"max=3000"`
	CancelEn   string `json:"cancel_en" binding:"max=3000"`
	Version    int32  `json:"version"`
}

func checkPlaceholders(body, field string, known []string) error {
	for _, m := range placeholder.FindAllStringSubmatch(body, -1) {
		if !slices.Contains(known, m[1]) {
			return apperr.Field(field, "Không có chỗ điền "+m[0]+". Hãy chọn trong danh sách bên dưới.")
		}
	}
	return nil
}

func (s *Service) SaveConfirmSettings(ctx context.Context, actor *Actor, in ConfirmInput) error {
	for _, f := range [][2]string{{"title_vi", in.TitleVi}, {"title_en", in.TitleEn}, {"greeting_vi", in.GreetingVi}, {"greeting_en", in.GreetingEn}, {"closing_vi", in.ClosingVi}, {"closing_en", in.ClosingEn}} {
		if err := checkPlaceholders(f[1], f[0], slipPlaceholders); err != nil {
			return err
		}
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPDATE", Entity: "confirm_template", EntityID: 1, Summary: "Sửa câu chữ phiếu xác nhận đặt phòng"}, stale(q.SaveConfirmTemplate(ctx, repo.SaveConfirmTemplateParams(in)))
	})
}

type Bi = papers.Bi

type SlipFact struct {
	Label Bi `json:"label"`
	Value Bi `json:"value"`
}

type SlipLine struct {
	Label  Bi     `json:"label"`
	Detail string `json:"detail"`
	Amount int64  `json:"amount"`
	Strong bool   `json:"strong"`
}

type SlipBlock struct {
	Title Bi   `json:"title"`
	Items []Bi `json:"items"`
}

// Slip dựng một lần ở đây cho trang in, thư và đoạn chữ chép sang Zalo, nên ba bản không lệch nhau.
type Slip struct {
	Code      string      `json:"code"`
	BookingID int64       `json:"booking_id"`
	Guest     string      `json:"guest"`
	Foreign   bool        `json:"foreign"` // khách nước ngoài: tiếng Anh trước, tiếng Việt sau
	Title     Bi          `json:"title"`
	Greeting  Bi          `json:"greeting"`
	Closing   Bi          `json:"closing"`
	Facts     []SlipFact  `json:"facts"`
	Lines     []SlipLine  `json:"lines"`
	Sums      []SlipLine  `json:"sums"`
	Notes     []Bi        `json:"notes"`
	Blocks    []SlipBlock `json:"blocks"`
	Text      string      `json:"text"`
	CoverID   string      `json:"cover_id"`
	Missing   []string    `json:"missing"`
	SentAt    *time.Time  `json:"sent_at"`
	SentVia   string      `json:"sent_via"`
	SentBy    string      `json:"sent_by"`
	Property  string      `json:"property"`
	Address   string      `json:"address"`
	Phone     string      `json:"phone"`
	ReplyTo   string      `json:"-"`
}

func same(v string) Bi { return Bi{Vi: v, En: v} }

func fillText(body string, values map[string]string) string {
	return placeholder.ReplaceAllStringFunc(body, func(p string) string {
		if v, ok := values[p[1:len(p)-1]]; ok {
			return v
		}
		return p
	})
}

func (s *Service) ConfirmSlip(ctx context.Context, _ *Actor, id int64) (*Slip, error) {
	b, err := s.q.GetBooking(ctx, id)
	if err != nil {
		return nil, err
	}
	if b.Status == "CANCELLED" || b.Status == "NO_SHOW" {
		return nil, apperr.Bad("Đặt phòng đã hủy nên không có phiếu xác nhận.")
	}
	c, e1 := s.q.GetSettings(ctx)
	t, e2 := s.q.GetConfirmTemplate(ctx)
	site, e3 := s.q.GetSite(ctx)
	guests, e4 := s.q.ListBookingGuests(ctx, id)
	room, e5 := s.q.GetRoom(ctx, b.RoomID)
	photos, e6 := s.q.ListSitePhotos(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6); err != nil {
		return nil, err
	}
	x := &Slip{Code: b.Code, BookingID: b.ID, Guest: b.GuestName, Foreign: b.Nationality != "VN", Lines: []SlipLine{}, Notes: []Bi{}, Blocks: []SlipBlock{}, Missing: []string{},
		SentAt: b.ConfirmSentAt, SentVia: b.ConfirmSentVia, Property: c.PropertyName, Address: c.PropertyAddress, Phone: c.ContactPhone, ReplyTo: c.ContactEmail}
	if b.ConfirmSentBy != nil {
		x.SentBy, _ = s.q.UserName(ctx, *b.ConfirmSentBy) // tài khoản đã xóa thì chỉ mất tên người gửi
	}
	for _, p := range photos {
		if p.Slot == slipCoverSlot && p.PhotoID != nil {
			x.CoverID = *p.PhotoID
		}
	}

	in, out := Bi{Vi: b.CheckIn.VN(), En: longDate(b.CheckIn)}, Bi{Vi: b.CheckOut.VN(), En: longDate(b.CheckOut)}
	values := map[string]string{"ten_khach": b.GuestName, "ma": b.Code, "phong": b.RoomNumber, "co_so": c.PropertyName, "dien_thoai": c.ContactPhone}
	text := func(vi, en, defVi, defEn string) Bi {
		values["ngay_nhan"], values["ngay_tra"] = in.Vi, out.Vi
		a := fillText(cmp.Or(strings.TrimSpace(vi), defVi), values)
		values["ngay_nhan"], values["ngay_tra"] = in.En, out.En
		return Bi{Vi: a, En: fillText(cmp.Or(strings.TrimSpace(en), defEn), values)}
	}
	x.Title = text(t.TitleVi, t.TitleEn, slipDefaults.TitleVi, slipDefaults.TitleEn)
	x.Greeting = text(t.GreetingVi, t.GreetingEn, slipDefaults.GreetingVi, slipDefaults.GreetingEn)
	x.Closing = text(t.ClosingVi, t.ClosingEn, slipDefaults.ClosingVi, slipDefaults.ClosingEn)

	x.Facts = []SlipFact{
		{Bi{Vi: "Mã đặt phòng", En: "Booking code"}, same(b.Code)},
		{Bi{Vi: "Khách", En: "Guest"}, same(b.GuestName)},
		{Bi{Vi: "Số người", En: "Guests"}, same(strconv.Itoa(len(guests)))},
		{Bi{Vi: "Phòng", En: "Room"}, same(b.RoomNumber + ", " + room.RoomType)},
		{Bi{Vi: "Nhận phòng", En: "Check-in"}, Bi{Vi: "từ " + c.CheckInTime + ", " + in.Vi, En: "from " + c.CheckInTime + ", " + in.En}},
		{Bi{Vi: "Trả phòng", En: "Check-out"}, Bi{Vi: "trước " + c.CheckOutTime + ", " + out.Vi, En: "before " + c.CheckOutTime + ", " + out.En}},
	}
	if b.Type == "SHORT_TERM" {
		n := day.Between(b.CheckIn, b.CheckOut)
		x.Facts = append(x.Facts, SlipFact{Bi{Vi: "Thời gian ở", En: "Length of stay"}, Bi{Vi: fmt.Sprintf("%d đêm", n), En: plural(n, "night")}})
		err = s.shortSlip(ctx, x)
	} else {
		err = s.longSlip(ctx, x, b)
	}
	if err != nil {
		return nil, err
	}

	for _, v := range []struct {
		title  Bi
		vi, en string
		name   string
	}{{Bi{Vi: "Chính sách hủy", En: "Cancellation policy"}, t.CancelVi, t.CancelEn, "chính sách hủy"}, {Bi{Vi: "Nội quy", En: "House rules"}, site.HouseRulesVi, site.HouseRulesEn, "nội quy"}} {
		if items := papers.Pairs(v.vi, v.en); len(items) > 0 {
			x.Blocks = append(x.Blocks, SlipBlock{v.title, items})
		} else {
			x.Missing = append(x.Missing, v.name)
		}
	}
	if c.PropertyAddress == "" {
		x.Missing = append(x.Missing, "địa chỉ tòa nhà")
	}
	if c.ContactPhone == "" {
		x.Missing = append(x.Missing, "số điện thoại")
	}
	x.Text = x.text("vi")
	if x.Foreign {
		x.Text = x.text("en") + "\n\n---\n\n" + x.Text
	}
	return x, nil
}

func longDate(d day.Day) string { return d.Start().Format("2 January 2006") }

func plural(n int, word string) string {
	if n != 1 {
		word += "s"
	}
	return fmt.Sprintf("%d %s", n, word)
}

// shortSlip lấy đúng các khoản trên hóa đơn tiền phòng.
func (s *Service) shortSlip(ctx context.Context, x *Slip) error {
	inv, err := stayInvoice(ctx, s.q, x.BookingID)
	if err != nil {
		return err
	}
	d, e1 := s.GetInvoice(ctx, inv.ID)
	services, e2 := s.q.ListServices(ctx)
	if err := errors.Join(e1, e2); err != nil {
		return err
	}
	w := words("en")
	for _, it := range d.Items {
		en := it.Description
		if name := w("item_" + it.Type); name != "" {
			en = strings.Join(filled(name, itemDetail(it, "en", services)), ", ")
		}
		l := SlipLine{Label: Bi{Vi: it.Description, En: en}, Amount: it.Amount}
		if it.Quantity != 1 {
			l.Detail = quantity(it.Quantity) + " × " + vnd(it.UnitPrice)
		}
		x.Lines = append(x.Lines, l)
	}
	if d.TaxMode == "ADDED" && d.TaxTotal != 0 { // giá chưa gồm thuế thì phải ghi riêng, không thì cộng không khớp
		x.Lines = append(x.Lines, SlipLine{Label: Bi{Vi: "Thuế", En: "Tax"}, Amount: d.TaxTotal})
	}
	x.Sums = []SlipLine{{Label: Bi{Vi: "Tổng tiền", En: "Total"}, Amount: d.Total}, {Label: Bi{Vi: "Đã trả trước", En: "Paid"}, Amount: d.Paid}}
	if due := d.Total - d.Paid; due >= 0 {
		x.Sums = append(x.Sums, SlipLine{Label: Bi{Vi: "Còn phải trả", En: "Left to pay"}, Amount: due, Strong: true})
	} else {
		x.Sums = append(x.Sums, SlipLine{Label: Bi{Vi: "Hoàn lại khách", En: "Refund to guest"}, Amount: -due, Strong: true})
	}
	return nil
}

func (s *Service) longSlip(ctx context.Context, x *Slip, b repo.GetBookingRow) error {
	fees, e1 := s.q.ListFees(ctx, b.ID)
	held, e2 := s.q.DepositHeld(ctx, b.ID)
	if err := errors.Join(e1, e2); err != nil {
		return err
	}
	x.Lines = append(x.Lines, SlipLine{Label: Bi{Vi: "Tiền phòng mỗi tháng", En: "Monthly rent"}, Amount: *b.MonthlyPrice})
	for _, f := range fees {
		l := SlipLine{Label: Bi{Vi: f.Name + " mỗi tháng", En: f.Name + ", monthly"}, Amount: f.Amount * int64(f.Quantity)}
		if f.Quantity > 1 {
			l.Detail = fmt.Sprintf("%d × %s", f.Quantity, vnd(f.Amount))
		}
		x.Lines = append(x.Lines, l)
	}
	x.Sums = []SlipLine{{Label: Bi{Vi: "Tiền cọc", En: "Deposit"}, Amount: b.DepositRequired}, {Label: Bi{Vi: "Đã nhận cọc", En: "Deposit received"}, Amount: held}, {Label: Bi{Vi: "Còn thiếu tiền cọc", En: "Deposit left to pay"}, Amount: max(b.DepositRequired-held, 0), Strong: true}}
	x.Notes = append(x.Notes, Bi{Vi: "Điện, nước tính theo đồng hồ riêng của phòng. Điều khoản đầy đủ nằm trong hợp đồng thuê.", En: "Electricity and water are charged by the room's own meters. Full terms are in the lease contract."})
	return nil
}

func pick(lang string, b Bi) string {
	if lang == "vi" {
		return cmp.Or(b.Vi, b.En)
	}
	return cmp.Or(b.En, b.Vi)
}

// text là bản chữ để chép sang Zalo, WhatsApp và làm bản chữ của thư.
func (x *Slip) text(lang string) string {
	var b strings.Builder
	line := func(format string, a ...any) { fmt.Fprintf(&b, format+"\n", a...) }
	line("%s\n", strings.ToUpper(pick(lang, x.Title)))
	line("%s\n", pick(lang, x.Greeting))
	for _, f := range x.Facts {
		line("- %s: %s", pick(lang, f.Label), pick(lang, f.Value))
	}
	if x.Address != "" {
		line("- %s: %s", pick(lang, Bi{Vi: "Địa chỉ", En: "Address"}), x.Address)
	}
	line("")
	for _, l := range append(slices.Clone(x.Lines), x.Sums...) {
		detail := ""
		if l.Detail != "" {
			detail = " (" + slipMoney(lang, l.Detail) + ")"
		}
		line("- %s%s: %s", pick(lang, l.Label), detail, mailMoney(lang, l.Amount))
	}
	for _, n := range x.Notes {
		line("%s", pick(lang, n))
	}
	for _, k := range x.Blocks {
		line("\n%s", pick(lang, k.Title))
		for _, i := range k.Items {
			line("- %s", pick(lang, i))
		}
	}
	line("\n%s\n", pick(lang, x.Closing))
	line("%s", strings.Join(filled(x.Property, x.Phone), " · "))
	return strings.TrimSpace(b.String())
}

// slipMoney đổi "2 × 500.000 ₫" sang cách viết của thứ tiếng kia.
func slipMoney(lang, detail string) string {
	n, price, ok := strings.Cut(detail, " × ")
	if lang == "vi" || !ok {
		return detail
	}
	v, err := strconv.ParseInt(strings.ReplaceAll(strings.TrimSuffix(price, " ₫"), ".", ""), 10, 64)
	if err != nil {
		return detail
	}
	return strings.Replace(n, ",", ".", 1) + " × " + mailMoney(lang, v)
}

// ───────────── Gửi phiếu xác nhận ─────────────

func (s *Service) confirmGuest(ctx context.Context, id int64) (mailGuest, error) {
	g, err := s.q.ThanksInfo(ctx, id)
	return mailGuest{g.GuestID, g.Email, g.Nationality, g.AskedLang}, err
}

// ConfirmEmail: phiếu chỉ có tiếng Việt và tiếng Anh, nên chỉ cho chọn hai thứ tiếng này.
func (s *Service) ConfirmEmail(ctx context.Context, actor *Actor, id int64) (*InvoiceEmailInfo, error) {
	g, err := s.confirmGuest(ctx, id)
	if err != nil {
		return nil, err
	}
	out, err := s.emailInfo(ctx, actor, g)
	if err != nil {
		return nil, err
	}
	out.Langs = []string{"vi", "en"}
	if out.Lang != "vi" {
		out.Lang = "en"
	}
	return out, nil
}

func (s *Service) SendConfirm(ctx context.Context, actor *Actor, id int64, in InvoiceEmailInput) error {
	x, err := s.ConfirmSlip(ctx, actor, id)
	if err != nil {
		return err
	}
	g, err := s.confirmGuest(ctx, id)
	if err != nil {
		return err
	}
	return s.emailGuest(ctx, actor, g, in, "bookings", id, "phiếu xác nhận "+x.Code, x.Property,
		func(lang string) (mail.Mail, error) { return s.confirmMail(ctx, x, lang) },
		func(q *repo.Queries) error {
			return q.MarkConfirmSent(ctx, repo.MarkConfirmSentParams{ID: id, Via: "EMAIL", By: actor.ID})
		})
}

// confirmMail: thư tiếng Việt chỉ có tiếng Việt; thư tiếng Anh có thêm bản tiếng Việt bên dưới.
func (s *Service) confirmMail(ctx context.Context, x *Slip, lang string) (mail.Mail, error) {
	langs := []string{"vi"}
	if lang != "vi" {
		lang, langs = "en", []string{"en", "vi"}
	}
	m := mail.Confirm{Lang: lang, Subject: fmt.Sprintf("%s %s – %s", pick(lang, x.Title), x.Code, x.Property), ReplyTo: x.ReplyTo, Footer: strings.Join(filled(x.Property, x.Address, x.Phone), ", ")}
	for _, l := range langs {
		p := mail.ConfirmPart{Title: pick(l, x.Title), Greeting: strings.Split(pick(l, x.Greeting), "\n"), Closing: strings.Split(pick(l, x.Closing), "\n")}
		for _, f := range x.Facts {
			p.Rows = append(p.Rows, mail.Line{Label: pick(l, f.Label), Value: pick(l, f.Value)})
		}
		for _, v := range x.Lines {
			p.Items = append(p.Items, mail.Line{Label: pick(l, v.Label), Sub: slipMoney(l, v.Detail), Value: mailMoney(l, v.Amount)})
		}
		for _, v := range x.Sums {
			p.Sums = append(p.Sums, mail.Line{Label: pick(l, v.Label), Value: mailMoney(l, v.Amount), Strong: v.Strong})
		}
		for _, n := range x.Notes {
			p.Notes = append(p.Notes, pick(l, n))
		}
		for _, b := range x.Blocks {
			k := mail.ConfirmBlock{Title: pick(l, b.Title)}
			for _, i := range b.Items {
				k.Items = append(k.Items, pick(l, i))
			}
			p.Blocks = append(p.Blocks, k)
		}
		m.Parts, m.Text = append(m.Parts, p), append(m.Text, x.text(l))
	}
	photos, err := s.q.ListSitePhotos(ctx)
	if err != nil {
		return nil, err
	}
	for _, p := range photos {
		if p.PhotoID == nil || (p.Slot != logoSlot && p.Slot != slipCoverSlot) {
			continue
		}
		data, _, err := s.OpenSitePhoto(ctx, *p.PhotoID)
		if err != nil {
			return nil, err
		}
		if p.Slot == logoSlot {
			m.Logo = data
		} else {
			m.Cover = data
		}
	}
	return m, nil
}

// MarkConfirmSent: người quản lý tự gửi qua Zalo hoặc đưa tận tay rồi bấm đánh dấu.
func (s *Service) MarkConfirmSent(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if b.Status == "CANCELLED" || b.Status == "NO_SHOW" {
			return Log{}, apperr.Bad("Đặt phòng đã hủy nên không có phiếu xác nhận.")
		}
		return Log{Action: "UPDATE", Entity: "bookings", EntityID: id, Summary: "Đánh dấu đã gửi phiếu xác nhận " + b.Code}, q.MarkConfirmSent(ctx, repo.MarkConfirmSentParams{ID: id, Via: "HAND", By: actor.ID})
	})
}

// ───────────── Phiếu chuyển tiền cọc ─────────────

type DepositSlipQuery struct {
	ID     int64 `form:"id" binding:"required"`
	Amount int64 `form:"amount" binding:"min=0,max=10000000000"` // trống: đủ phần còn thiếu
}

type DepositSlip struct {
	BookingID int64  `json:"booking_id"`
	Code      string `json:"code"`
	Guest     string `json:"guest"`
	Room      string `json:"room"`
	Foreign   bool   `json:"foreign"`
	Required  int64  `json:"required"`
	Held      int64  `json:"held"`
	Amount    int64  `json:"amount"`
	Left      int64  `json:"left"` // còn thiếu sau khi khách chuyển khoản này
	Note      string `json:"note"`
	Bank      string `json:"bank"`
	Account   string `json:"account"`
	Holder    string `json:"holder"`
	QR        string `json:"qr"` // trống khi chưa có tài khoản nhận tiền
}

// DepositSlip chỉ là giấy để khách chuyển tiền. Tiền về rồi mới ghi tiền cọc.
func (s *Service) DepositSlip(ctx context.Context, _ *Actor, in DepositSlipQuery) (*DepositSlip, error) {
	b, e1 := s.q.GetBooking(ctx, in.ID)
	c, e2 := s.Settings(ctx)
	held, e3 := s.q.DepositHeld(ctx, in.ID)
	if err := errors.Join(e1, e2, e3); err != nil {
		return nil, err
	}
	missing := b.DepositRequired - held
	switch {
	case b.Type != "LONG_TERM":
		return nil, apperr.Bad("Tiền cọc chỉ dùng cho khách dài hạn.")
	case b.Status != "CONFIRMED" && b.Status != "CHECKED_IN":
		return nil, apperr.Bad("Đặt phòng này đã kết thúc.")
	case missing <= 0:
		return nil, apperr.Bad("Khách đã nộp đủ tiền cọc.")
	case in.Amount > missing:
		return nil, apperr.Field("amount", "Tiền cọc chỉ còn thiếu "+vnd(missing)+".")
	}
	amount := cmp.Or(in.Amount, missing)
	x := &DepositSlip{BookingID: b.ID, Code: b.Code, Guest: b.GuestName, Room: b.RoomNumber, Foreign: b.Nationality != "VN", Required: b.DepositRequired, Held: held, Amount: amount, Left: missing - amount, Note: "COC " + b.Code}
	if c.BankBin != "" {
		x.Bank, x.Account, x.Holder = c.Banks[c.BankBin], c.BankAccountNo, c.BankAccountName
		x.QR = vietqr.Payload(c.BankBin, c.BankAccountNo, amount, x.Note)
	}
	return x, nil
}

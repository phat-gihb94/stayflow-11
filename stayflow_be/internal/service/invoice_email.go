package service

import (
	"context"
	"fmt"
	"math"
	netmail "net/mail"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/skip2/go-qrcode"
	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/constants"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/pdf"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Gửi hóa đơn cho khách qua email ─────────────

type InvoiceEmailInfo struct {
	Enabled   bool       `json:"enabled"` // máy chủ đã cấu hình email chưa
	TestTo    string     `json:"test_to"` // đang thử thì mọi thư chỉ tới đây
	To        string     `json:"to"`      // người không được xem email của khách chỉ thấy dạng a***@gmail.com
	Masked    bool       `json:"masked"`
	CanSave   bool       `json:"can_save"`
	Lang      string     `json:"lang"`  // tiếng hợp với khách này
	Langs     []string   `json:"langs"` // các thứ tiếng chọn được
	EmailedAt *time.Time `json:"emailed_at"`
}

type InvoiceEmailInput struct {
	To   string `json:"to" binding:"max=200"` // để trống thì gửi tới email trong hồ sơ khách
	Lang string `json:"lang" binding:"omitempty,oneof=vi en ko zh es ru"`
	Save bool   `json:"save"` // lưu địa chỉ này vào hồ sơ khách
}

func maskEmail(x string) string {
	name, host, ok := strings.Cut(x, "@")
	if !ok || name == "" {
		return ""
	}
	return string([]rune(name)[:1]) + "***@" + host
}

// mailGuest là người nhận hóa đơn hoặc quyết toán.
type mailGuest struct {
	ID                            int64
	Email, Nationality, AskedLang string
}

func (s *Service) emailInfo(ctx context.Context, actor *Actor, g mailGuest) (*InvoiceEmailInfo, error) {
	lookups, err := s.q.ListLookups(ctx)
	if err != nil {
		return nil, err
	}
	langs := activeMailLangs(lookups)
	out := &InvoiceEmailInfo{Langs: langs, Enabled: s.cfg.Email.Enabled(), TestTo: s.cfg.Email.TestTo, To: g.Email, Lang: guestLang(g.Nationality, g.AskedLang, langs)}
	if !actor.Can(constants.GuestsSensitive) && g.Email != "" {
		out.To, out.Masked = maskEmail(g.Email), true
	}
	out.CanSave = actor.Can(constants.GuestsSensitive) && actor.Can(constants.GuestsUpdate)
	return out, nil
}

// emailGuest gửi một chứng từ cho khách rồi ghi nhật ký. done chạy khi khách thật sự nhận được, không chạy ở chế độ thử.
func (s *Service) emailGuest(ctx context.Context, actor *Actor, g mailGuest, in InvoiceEmailInput, entity string, id int64, name, from string,
	build func(lang string) (mail.Invoice, error), done func(q *repo.Queries) error) error {
	if !s.cfg.Email.Enabled() {
		return apperr.Bad("Chưa cấu hình email. Điền mục email trong config/local.yaml rồi khởi động lại.")
	}
	to := strings.TrimSpace(in.To)
	if to == "" {
		to = g.Email
	}
	if to == "" {
		return apperr.Field("to", "Khách chưa có email. Hãy nhập địa chỉ.")
	}
	if a, err := netmail.ParseAddress(to); err != nil || a.Address != to || strings.ContainsAny(to, "\r\n\"") {
		return apperr.Field("to", "Địa chỉ email không đúng.")
	}
	if err := s.hit(ctx, fmt.Sprintf("invoice-email:%d", actor.ID), 40); err != nil {
		return err
	}
	if in.Lang == "" {
		lookups, err := s.q.ListLookups(ctx)
		if err != nil {
			return err
		}
		in.Lang = guestLang(g.Nationality, g.AskedLang, activeMailLangs(lookups))
	}
	m, err := build(in.Lang)
	if err != nil {
		return err
	}
	if err := s.send(ctx, s.cfg.Email, from, []string{to}, m); err != nil {
		zap.L().Error("gửi chứng từ qua email lỗi", zap.String("entity", entity), zap.Int64("id", id), zap.Error(mailError(err, to)))
		return apperr.Bad("Không gửi được email. Kiểm tra lại địa chỉ và mạng của máy chủ rồi thử lại.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		note := ""
		if in.Save && to != g.Email && actor.Can(constants.GuestsSensitive) && actor.Can(constants.GuestsUpdate) {
			if err := q.SetGuestEmail(ctx, repo.SetGuestEmailParams{ID: g.ID, Email: to}); err != nil {
				return Log{}, err
			}
			note = ", lưu email vào hồ sơ khách"
		}
		if s.cfg.Email.TestTo != "" { // khách chưa nhận được gì nên không ghi là đã gửi
			return Log{Action: "EMAIL", Entity: entity, EntityID: id, Summary: "Gửi thử " + name + " tới hộp thư thử" + note}, nil
		}
		return Log{Action: "EMAIL", Entity: entity, EntityID: id, Summary: "Gửi " + name + " cho khách qua email" + note}, done(q)
	})
}

func (s *Service) InvoiceEmail(ctx context.Context, actor *Actor, id int64) (*InvoiceEmailInfo, error) {
	inv, err := s.q.GetInvoice(ctx, id)
	if err != nil {
		return nil, err
	}
	g, err := s.q.InvoiceGuest(ctx, id)
	if err != nil {
		return nil, err
	}
	out, err := s.emailInfo(ctx, actor, mailGuest(g))
	if err != nil {
		return nil, err
	}
	out.EmailedAt = inv.EmailedAt
	return out, nil
}

func (s *Service) SendInvoice(ctx context.Context, actor *Actor, id int64, in InvoiceEmailInput) error {
	d, err := s.GetInvoice(ctx, id)
	if err != nil {
		return err
	}
	if d.Status == "VOID" {
		return apperr.Bad("Hóa đơn này đã hủy, không gửi cho khách.")
	}
	g, err := s.q.InvoiceGuest(ctx, id)
	if err != nil {
		return err
	}
	return s.emailGuest(ctx, actor, mailGuest(g), in, "invoices", id, "hóa đơn "+d.Number, d.Property.Name,
		func(lang string) (mail.Invoice, error) { return s.invoiceMail(ctx, d, lang) },
		func(q *repo.Queries) error { return q.MarkInvoiceEmailed(ctx, id) })
}

// mailError bỏ địa chỉ của khách khỏi thông báo lỗi trước khi ghi log.
func mailError(err error, to string) error {
	return fmt.Errorf("%s", strings.ReplaceAll(err.Error(), to, "(địa chỉ khách)"))
}

func quantity(n float64) string {
	return strings.Replace(strconv.FormatFloat(math.Round(n*100)/100, 'f', -1, 64), ".", ",", 1)
}

type taxLine struct{ rate, tax float64 }

// taxLines gộp thuế theo từng mức, làm tròn từng dòng giống lúc lập hóa đơn nên cộng lại đúng tax_total.
func taxLines(d *InvoiceDetail) (out []taxLine) {
	if d.TaxMode == "NONE" {
		return nil
	}
	for _, it := range d.Items {
		if it.TaxRate == 0 {
			continue
		}
		base := 100.0
		if d.TaxMode == "INCLUDED" {
			base += it.TaxRate
		}
		tax := math.Round(float64(it.Amount) * it.TaxRate / base)
		if i := slices.IndexFunc(out, func(l taxLine) bool { return l.rate == it.TaxRate }); i >= 0 {
			out[i].tax += tax
		} else {
			out = append(out, taxLine{it.TaxRate, tax})
		}
	}
	slices.SortFunc(out, func(a, b taxLine) int { return int(math.Copysign(1, b.rate-a.rate)) })
	return out
}

// sumLine là một dòng tổng: key tra trong mailWords, rate khác 0 thì là dòng thuế.
type sumLine struct {
	key    string
	rate   float64
	amount int64
}

// sumLines luôn đi theo thứ tự trước thuế, thuế, tổng, để cộng từ trên xuống là khớp, kể cả khi giá đã gồm thuế.
func sumLines(d *InvoiceDetail) []sumLine {
	due, out, total := d.Total-d.Paid, []sumLine{}, "total"
	if lines := taxLines(d); len(lines) > 0 {
		out = append(out, sumLine{key: "subtotal", amount: d.Total - d.TaxTotal})
		for _, l := range lines {
			out = append(out, sumLine{"tax", l.rate, int64(l.tax)})
		}
		if d.TaxMode == "INCLUDED" {
			total = "total_incl"
		}
	}
	out = append(out, sumLine{key: total, amount: d.Total})
	out = append(out, sumLine{key: "paid", amount: d.Paid})
	if due < 0 {
		return append(out, sumLine{key: "over", amount: -due})
	}
	return append(out, sumLine{key: "due", amount: due})
}

func (l sumLine) label(d *InvoiceDetail, lang string) string {
	w := words(lang)
	if l.rate == 0 {
		return w(l.key)
	}
	name := w("tax")
	if t := d.Texts["tax_"+lang]; t != "" {
		name = t
	}
	return name + " " + mailNumber(lang, l.rate) + "%"
}

func filled(list ...string) []string {
	return slices.DeleteFunc(list, func(x string) bool { return x == "" })
}

// invoicePDF dựng file PDF bằng tiếng của khách, kèm tiếng Anh màu xám. Khách dùng tiếng Anh thì chỉ có tiếng Anh.
func invoicePDF(d *InvoiceDetail, c repo.Setting, lang string, services []repo.Service) ([]byte, error) {
	const alt = "en"
	w, a := words(lang), words(alt)
	if lang == alt {
		a = func(string) string { return "" }
	}
	word := func(key string) pdf.Label { return pdf.Label{Main: w(key), Alt: a(key)} }
	with := func(key, value string) pdf.Label { return pdf.Label{Main: w(key), Alt: a(key), Value: value} }
	money := func(n int64) string { return mailMoney(lang, n) }
	due, from, to := d.Total-d.Paid, mailDate(lang, d.PeriodStart), mailDate(lang, d.PeriodEnd)
	doc := pdf.Invoice{
		Lang: lang, Word: word, Number: d.Number, Name: d.Property.Name, Contact: filled(d.Property.Address, d.Property.Phone, c.ContactEmail),
		Left:  []pdf.Label{with("guest", d.GuestName), with("room", d.RoomNumber)},
		Right: []pdf.Label{with("doc_number", d.Number), with("issued", mailDate(lang, day.Of(d.CreatedAt))), with("doc_booking", d.BookingCode)},
		Head:  w("paid_full"), HeadNote: pdf.Label{Alt: a("paid_full")}, Taxed: len(taxLines(d)) > 0,
		QR: d.QR, PayNote: payNote(d, lang), Bank: d.Property.BankName, Account: d.Property.BankAccount, Holder: d.Property.BankHolder,
		Thanks: pdf.Label{Main: d.Texts["thanks_"+lang], Alt: d.Texts["thanks_en"]},
	}
	if doc.Thanks.Main == "" && doc.Thanks.Alt == words("en")("thanks") { // chưa ai sửa câu mặc định thì dịch được
		doc.Thanks.Main = w("thanks")
	}
	if lang == alt {
		doc.Thanks.Alt = ""
	}
	if d.Kind == "STAY" {
		doc.Left = append(doc.Left, with("check_in", fmt.Sprintf(w("at_in"), from, c.CheckInTime)), with("check_out", fmt.Sprintf(w("at_out"), to, c.CheckOutTime)))
		doc.Right = append(doc.Right, with("nights", strconv.Itoa(day.Between(d.PeriodStart, d.PeriodEnd))))
	} else {
		doc.Left = append(doc.Left, with("from", from), with("to", to))
	}
	switch {
	case due > 0:
		doc.Head = fmt.Sprintf(w("head_due"), money(due))
		doc.HeadNote = pdf.Label{Main: w("due_by") + " " + mailDate(lang, d.DueDate)}
		if lang != alt {
			doc.HeadNote.Alt = a("due_by") + " " + mailDate(alt, d.DueDate)
		}
	case due < 0:
		doc.Head, doc.HeadNote = fmt.Sprintf(w("head_over"), money(-due)), pdf.Label{Alt: a("over")}
	}
	for _, l := range sumLines(d) {
		x := pdf.Label{Main: l.label(d, lang), Value: money(l.amount)}
		if lang != alt {
			x.Alt = l.label(d, alt)
		}
		doc.Sums = append(doc.Sums, x)
	}
	for _, it := range d.Items {
		x := pdf.Item{Text: it.Description, Alt: a("item_" + it.Type), Qty: mailNumber(lang, it.Quantity), Price: money(it.UnitPrice), Tax: mailNumber(lang, it.TaxRate) + "%", Amount: money(it.Amount)}
		if name := w("item_" + it.Type); name != "" {
			x.Text, x.Sub = name, itemDetail(it, lang, services)
		}
		if it.OldReading != nil && it.NewReading != nil {
			x.Sub = strings.Join(filled(x.Sub, fmt.Sprintf(w("reading"), mailNumber(lang, *it.OldReading), mailNumber(lang, *it.NewReading))), ". ")
		}
		doc.Items = append(doc.Items, x)
	}
	doc.Payments = paymentLines(d.Payments, lang)
	return doc.Render()
}

func paymentLines(list []repo.ListPaymentsRow, lang string) (out []pdf.Label) {
	w := words(lang)
	for _, p := range list {
		if p.VoidedAt != nil {
			continue
		}
		how, amount := w("pay_"+p.Method), p.Amount
		if p.Direction == "REFUND" {
			how, amount = w("refund")+", "+how, -amount
		}
		out = append(out, pdf.Label{Main: mailDate(lang, p.PaidDate) + ", " + how, Value: mailMoney(lang, amount)})
	}
	return out
}

// payNote là cách trả tiền cho khách không dùng được VietQR. Câu mặc định thì dịch sang tiếng của khách, câu chủ nhà tự viết thì giữ nguyên.
func payNote(d *InvoiceDetail, lang string) string {
	if d.PayNote == words("en")("ask") {
		return words(lang)("ask")
	}
	return d.PayNote
}

func (s *Service) invoiceMail(ctx context.Context, d *InvoiceDetail, lang string) (mail.Invoice, error) {
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return mail.Invoice{}, err
	}
	services, err := s.q.ListServices(ctx)
	if err != nil {
		return mail.Invoice{}, err
	}
	file, err := invoicePDF(d, c, lang, services)
	if err != nil {
		return mail.Invoice{}, err
	}
	w, due := words(lang), d.Total-d.Paid
	money := func(n int64) string { return mailMoney(lang, n) }
	date := func(x day.Day) string { return mailDate(lang, x) }
	from, to := mail.Line{Label: w("from"), Value: date(d.PeriodStart)}, mail.Line{Label: w("to"), Value: date(d.PeriodEnd)}
	if d.Kind == "STAY" {
		from = mail.Line{Label: w("check_in"), Value: fmt.Sprintf(w("at_in"), from.Value, c.CheckInTime)}
		to = mail.Line{Label: w("check_out"), Value: fmt.Sprintf(w("at_out"), to.Value, c.CheckOutTime)}
	}
	m := mail.Invoice{
		Lang: lang, Subject: fmt.Sprintf(w("subject"), d.Number, d.RoomNumber) + " – " + d.Property.Name, Heading: w("heading"),
		Rows:       []mail.Line{{Label: w("number"), Value: d.Number}, {Label: w("booking"), Value: d.BookingCode}, {Label: w("guest"), Value: d.GuestName}, {Label: w("room"), Value: d.RoomNumber}, from, to},
		ItemsTitle: w("charges"), PayTitle: w("scan"), Note: w("note"), ReplyTo: c.ContactEmail,
		Footer: strings.Join(filled(d.Property.Name, d.Property.Address, d.Property.Phone), ", "),
		File:   mail.File{Name: d.Number + ".pdf", Type: "application/pdf", Data: file},
	}
	lead := "lead_paid"
	switch {
	case due > 0:
		lead, m.MainLabel, m.MainValue, m.MainSub = "lead_due", w("due"), money(due), w("due_by")+" "+date(d.DueDate)
	case due < 0:
		lead, m.MainLabel, m.MainValue = "lead_over", w("over"), money(-due)
	default:
		m.MainLabel, m.MainValue, m.MainSub = w("status"), w("paid_full"), w("total")+" "+money(d.Total)
	}
	m.Lead = fmt.Sprintf(w(lead), d.Property.Name)
	m.Preview = m.MainLabel + ": " + m.MainValue
	for _, it := range d.Items {
		// Khách nước ngoài đọc tên khoản và ngày bằng tiếng của mình.
		x := mail.Line{Label: it.Description, Sub: mailNumber(lang, it.Quantity) + " × " + money(it.UnitPrice), Value: money(it.Amount)}
		if it.OldReading != nil && it.NewReading != nil {
			x.Sub += ". " + fmt.Sprintf(w("reading"), mailNumber(lang, *it.OldReading), mailNumber(lang, *it.NewReading))
		}
		if name := w("item_" + it.Type); name != "" {
			x.Label, x.Sub = name, strings.Join(filled(itemDetail(it, lang, services), x.Sub), ", ")
		}
		m.Items = append(m.Items, x)
	}
	sums := sumLines(d)
	for i, l := range sums {
		m.Sums = append(m.Sums, mail.Line{Label: l.label(d, lang), Value: money(l.amount), Strong: i == len(sums)-1})
	}
	if d.PayNote != "" {
		m.PayNote, m.PayTitle = payNote(d, lang), w("how")
	}
	if d.QR != "" {
		if m.QR, err = qrcode.Encode(d.QR, qrcode.Medium, 420); err != nil {
			return m, err
		}
		m.Pay = []mail.Line{{Label: w("bank"), Value: d.Property.BankName}, {Label: w("account"), Value: d.Property.BankAccount}, {Label: w("holder"), Value: d.Property.BankHolder}, {Label: w("reference"), Value: d.Number}}
	}
	return m, nil
}

package service

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/skip2/go-qrcode"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/pdf"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/vietqr"
)

// ───────────── Gửi quyết toán trả phòng qua email ─────────────

// settlement là số liệu của cả lần ở. Cách tính giống src/print/SettlementPrint.tsx.
type settlement struct {
	b        repo.GetBookingRow
	c        repo.Setting
	invoices []repo.Invoice   // không tính hóa đơn đã hủy
	details  []*InvoiceDetail // hóa đơn ghi từng khoản: khách theo tháng chỉ ghi hóa đơn cuối
	pending  []repo.BookingCharge
	payments []repo.ListPaymentsRow
	deposits []repo.DepositEntry
	services []repo.Service
	left     day.Day

	total, paid, held int64
}

// net dương: khách trả thêm. Âm: nhà hoàn cho khách.
func (x settlement) net() int64 { return x.total - x.paid - x.held }

func (s *Service) settlement(ctx context.Context, id int64) (*settlement, error) {
	b, err := s.q.GetBooking(ctx, id)
	if err != nil {
		return nil, err
	}
	if b.Status != "CHECKED_OUT" {
		return nil, apperr.Bad("Khách chưa trả phòng nên số liệu chưa chốt. Trả phòng xong hãy gửi quyết toán.")
	}
	x := &settlement{b: b, left: b.CheckOut}
	if b.ActualCheckOutAt != nil {
		x.left = day.Of(*b.ActualCheckOutAt)
	}
	var errs [7]error
	list, err := s.q.ListInvoicesOfBooking(ctx, id)
	errs[0] = err
	x.c, errs[1] = s.q.GetSettings(ctx)
	x.pending, errs[2] = s.q.PendingCharges(ctx, id)
	x.payments, errs[3] = s.q.ListPayments(ctx, id)
	x.deposits, errs[4] = s.q.ListDeposits(ctx, id)
	x.held, errs[5] = s.q.DepositHeld(ctx, id)
	x.services, errs[6] = s.q.ListServices(ctx)
	if err := errors.Join(errs[:]...); err != nil {
		return nil, err
	}
	for _, i := range list {
		if i.Status != "VOID" {
			x.invoices = append(x.invoices, i)
			x.total, x.paid = x.total+i.Total, x.paid+i.Paid
		}
	}
	if len(x.invoices) == 0 {
		return nil, apperr.Bad("Đặt phòng này chưa có hóa đơn nào để quyết toán.")
	}
	for _, c := range x.pending {
		x.total += int64(c.Quantity) * c.UnitPrice
	}
	detailed := x.invoices
	if b.Type == "LONG_TERM" {
		detailed = detailed[len(detailed)-1:]
	}
	for _, i := range detailed {
		d, err := s.GetInvoice(ctx, i.ID)
		if err != nil {
			return nil, err
		}
		x.details = append(x.details, d)
	}
	return x, nil
}

// items là các khoản cộng lại đúng bằng total: hóa đơn các tháng trước gộp mỗi hóa đơn một dòng, hóa đơn cuối ghi từng khoản.
func (x settlement) items(lang string) (out []pdf.Item) {
	w := words(lang)
	alt := func(key string) string {
		if lang == "en" {
			return ""
		}
		return words("en")(key)
	}
	money := func(n int64) string { return mailMoney(lang, n) }
	for _, i := range x.invoices[:len(x.invoices)-len(x.details)] {
		out = append(out, pdf.Item{Text: fmt.Sprintf(w("st_invoice"), i.Number), Sub: mailDate(lang, i.PeriodStart) + " – " + mailDate(lang, i.PeriodEnd), Amount: money(i.Total)})
	}
	add := func(it repo.InvoiceItem) {
		v := pdf.Item{Text: it.Description, Alt: alt("item_" + it.Type), Qty: mailNumber(lang, it.Quantity), Price: money(it.UnitPrice), Amount: money(it.Amount)}
		if name := w("item_" + it.Type); name != "" {
			v.Text, v.Sub = name, itemDetail(it, lang, x.services)
		}
		if it.OldReading != nil && it.NewReading != nil {
			v.Sub = strings.Join(filled(v.Sub, fmt.Sprintf(w("reading"), mailNumber(lang, *it.OldReading), mailNumber(lang, *it.NewReading))), ". ")
		}
		out = append(out, v)
	}
	for _, d := range x.details {
		for _, it := range d.Items {
			add(it)
		}
		if d.TaxMode == "ADDED" { // giá chưa gồm thuế nên thuế là một khoản riêng, không thì cộng thiếu
			for _, l := range taxLines(d) {
				out = append(out, pdf.Item{Text: sumLine{"tax", l.rate, 0}.label(d, lang), Amount: money(int64(l.tax))})
			}
		}
	}
	for _, c := range x.pending {
		add(repo.InvoiceItem{Type: c.Type, Description: c.Description, Quantity: float64(c.Quantity), UnitPrice: c.UnitPrice, Amount: int64(c.Quantity) * c.UnitPrice})
	}
	return out
}

func (x settlement) sums() []sumLine {
	total := "total"
	for _, d := range x.details {
		if d.TaxMode != "NONE" && len(taxLines(d)) > 0 {
			total = "total_incl"
		}
	}
	out := []sumLine{{key: total, amount: x.total}, {key: "paid", amount: x.paid}}
	if x.held != 0 {
		out = append(out, sumLine{key: "st_held", amount: x.held})
	}
	if n := x.net(); n < 0 {
		return append(out, sumLine{key: "st_refund", amount: -n})
	}
	return append(out, sumLine{key: "due", amount: x.net()})
}

func (s *Service) settlementMail(ctx context.Context, x *settlement, lang string) (mail.Invoice, error) {
	cfg, err := s.config(ctx)
	if err != nil {
		return mail.Invoice{}, err
	}
	w, a, last, net := words(lang), words("en"), x.details[len(x.details)-1], x.net()
	if lang == "en" {
		a = func(string) string { return "" }
	}
	money := func(n int64) string { return mailMoney(lang, n) }
	word := func(key string) pdf.Label {
		if key == "doc_title" {
			key = "st_title"
		}
		return pdf.Label{Main: w(key), Alt: a(key)}
	}
	with := func(key, value string) pdf.Label { return pdf.Label{Main: w(key), Alt: a(key), Value: value} }
	in, out, items, p := mailDate(lang, x.b.CheckIn), mailDate(lang, x.left), x.items(lang), last.Property

	doc := pdf.Invoice{
		Lang: lang, Word: word, Number: x.b.Code, Name: p.Name, Contact: filled(p.Address, p.Phone, x.c.ContactEmail),
		Left:  []pdf.Label{with("guest", x.b.GuestName), with("room", x.b.RoomNumber), with("check_in", in), with("check_out", out)},
		Right: []pdf.Label{with("doc_booking", x.b.Code), with("issued", mailDate(lang, day.Today()))},
		Head:  w("st_settled"), HeadNote: pdf.Label{Alt: a("st_settled")}, Items: items, Payments: paymentLines(x.payments, lang),
		Bank: p.BankName, Account: p.BankAccount, Holder: p.BankHolder,
	}
	if x.b.Type == "SHORT_TERM" {
		doc.Right = append(doc.Right, with("nights", strconv.Itoa(day.Between(x.b.CheckIn, x.b.CheckOut))))
	}
	m := mail.Invoice{
		Lang: lang, Subject: fmt.Sprintf(w("st_subject"), x.b.Code, x.b.RoomNumber) + " – " + p.Name, Heading: w("st_title"), Lead: fmt.Sprintf(w("st_lead"), p.Name),
		MainLabel: w("status"), MainValue: w("st_settled"), MainSub: w("total") + " " + money(x.total),
		Rows:       []mail.Line{{Label: w("booking"), Value: x.b.Code}, {Label: w("guest"), Value: x.b.GuestName}, {Label: w("room"), Value: x.b.RoomNumber}, {Label: w("check_in"), Value: in}, {Label: w("check_out"), Value: out}},
		ItemsTitle: w("charges"), Note: w("note"), ReplyTo: x.c.ContactEmail, Footer: strings.Join(filled(p.Name, p.Address, p.Phone), ", "),
	}
	switch {
	case net > 0:
		doc.Head, doc.HeadNote = fmt.Sprintf(w("head_due"), money(net)), pdf.Label{Alt: a("due")}
		m.MainLabel, m.MainValue = w("due"), money(net)
		// Cùng quy tắc với hóa đơn: khách du lịch nước ngoài không quét được VietQR.
		if x.b.Nationality != "VN" && x.b.Type == "SHORT_TERM" {
			doc.PayNote = payNote(&InvoiceDetail{PayNote: cfg["invoice.pay_foreign_en"]}, lang)
			m.PayNote, m.PayTitle = doc.PayNote, w("how")
		} else if x.c.BankBin != "" {
			doc.QR = vietqr.Payload(x.c.BankBin, x.c.BankAccountNo, net, x.b.Code)
			if m.QR, err = qrcode.Encode(doc.QR, qrcode.Medium, 420); err != nil {
				return m, err
			}
			m.PayTitle = w("scan")
			m.Pay = []mail.Line{{Label: w("bank"), Value: p.BankName}, {Label: w("account"), Value: p.BankAccount}, {Label: w("holder"), Value: p.BankHolder}, {Label: w("reference"), Value: x.b.Code}}
		}
	case net < 0:
		doc.Head, doc.HeadNote = w("st_refund")+": "+money(-net), pdf.Label{Alt: a("st_refund")}
		m.MainLabel, m.MainValue = w("st_refund"), money(-net)
	}
	m.Preview = m.MainLabel + ": " + m.MainValue
	for _, it := range items {
		sub := it.Sub
		if it.Qty != "" {
			sub = strings.Join(filled(sub, it.Qty+" × "+it.Price), ", ")
		}
		m.Items = append(m.Items, mail.Line{Label: it.Text, Sub: sub, Value: it.Amount})
	}
	sums := x.sums()
	for i, l := range sums {
		amount := l.amount
		if l.key == "st_held" || l.key == "paid" { // hai dòng này trừ vào tổng
			amount = -amount
		}
		doc.Sums = append(doc.Sums, pdf.Label{Main: w(l.key), Alt: a(l.key), Value: money(amount)})
		m.Sums = append(m.Sums, mail.Line{Label: w(l.key), Value: money(amount), Strong: i == len(sums)-1})
	}
	for _, d := range x.deposits {
		if d.VoidedAt != nil {
			continue
		}
		amount := d.Amount
		if d.Type != "RECEIVED" {
			amount = -amount
		}
		doc.Deposits = append(doc.Deposits, pdf.Label{Main: mailDate(lang, d.Date) + ", " + w("dep_"+d.Type), Value: money(amount)})
	}
	file, err := doc.Render()
	m.File = mail.File{Name: x.b.Code + "-quyet-toan.pdf", Type: "application/pdf", Data: file}
	return m, err
}

func (s *Service) SettlementEmail(ctx context.Context, actor *Actor, id int64) (*InvoiceEmailInfo, error) {
	g, err := s.q.ThanksInfo(ctx, id)
	if err != nil {
		return nil, err
	}
	return s.emailInfo(ctx, actor, mailGuest{g.GuestID, g.Email, g.Nationality, g.AskedLang})
}

func (s *Service) SendSettlement(ctx context.Context, actor *Actor, id int64, in InvoiceEmailInput) error {
	g, err := s.q.ThanksInfo(ctx, id)
	if err != nil {
		return err
	}
	x, err := s.settlement(ctx, id)
	if err != nil {
		return err
	}
	return s.emailGuest(ctx, actor, mailGuest{g.GuestID, g.Email, g.Nationality, g.AskedLang}, in, "bookings", id, "quyết toán "+x.b.Code, x.c.PropertyName,
		func(lang string) (mail.Invoice, error) { return s.settlementMail(ctx, x, lang) },
		func(*repo.Queries) error { return nil })
}

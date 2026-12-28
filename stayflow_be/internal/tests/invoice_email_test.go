package tests

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	netmail "net/mail"
	"os"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Gửi hóa đơn: đúng người, đúng số tiền, có PDF, không lộ giấy tờ; gửi lỗi thì không ghi là đã gửi.
func TestInvoiceEmail(t *testing.T) {
	e := setup(t)
	e.login("chu", "OWNER")
	var sent []mail.Invoice
	var to []string
	var fail error
	e.Service.SetMailer(func(_ context.Context, _ config.Email, _ string, list []string, m mail.Mail) error {
		if fail == nil {
			sent, to = append(sent, m.(mail.Invoice)), list
		}
		return fail
	})
	d := day.Today()
	e.sql("UPDATE settings SET bank_bin = '970436', bank_account_no = '0123456789', bank_account_name = 'NGUYEN VAN THU', property_address = '12 Đường Thử, Đà Nẵng', contact_phone = '0900000000', contact_email = 'nha@example.com'")
	e.must("PUT", "/config", e.config("tax.mode", "NONE", "INCLUDED"))
	e.must("PUT", "/config", e.config("tax.rate.ROOM", "0", "8"))
	id := e.book("P301", "SHORT_TERM", d, d.Add(2), map[string]any{"guest": map[string]any{"full_name": "Nguyễn Thị Ánh Tuyết", "nationality": "VN", "id_type": "CCCD", "id_number": "001099887766", "phone": secretPhone, "email": "khach@example.com"}})
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)
	number, total := scalar[string](e, "SELECT number FROM invoices WHERE id = $1", inv), scalar[int64](e, "SELECT total FROM invoices WHERE id = $1", inv)
	url := path("/invoices/%d/email", inv)
	e.expect(http.StatusBadRequest, "INVALID", "POST", url, map[string]any{}) // chưa cấu hình email
	e.Config.Email = config.Email{SMTP: "x", User: "x@example.com", Password: "x"}

	info := e.must("GET", url, nil).(map[string]any)
	if info["to"] != "khach@example.com" || info["lang"] != "vi" || info["emailed_at"] != nil {
		t.Fatal(info)
	}
	fail = errors.New("550 khach@example.com không nhận")
	e.do("POST", url, map[string]any{})
	if scalar[int64](e, "SELECT count(*) FROM invoices WHERE emailed_at IS NOT NULL") != 0 {
		t.Fatal("gửi lỗi mà vẫn ghi đã gửi")
	}
	fail = nil
	e.must("POST", url, map[string]any{})
	if len(sent) != 1 || to[0] != "khach@example.com" || !strings.Contains(sent[0].Subject, number) || len(sent[0].QR) == 0 {
		t.Fatal(len(sent), to)
	}
	raw, err := mail.Build(netmail.Address{Address: "x@example.com"}, to, sent[0])
	if err != nil {
		t.Fatal(err)
	}
	if msg, err := netmail.ReadMessage(bytes.NewReader(raw)); err != nil || !strings.HasSuffix(msg.Header.Get("Message-ID"), "@example.com>") {
		t.Fatal("thư sai định dạng hoặc thiếu Message-ID", err)
	}
	if f := sent[0].File; f.Name != number+".pdf" || !bytes.HasPrefix(f.Data, []byte("%PDF-")) {
		t.Fatal("file đính kèm sai:", f.Name)
	} else if out := os.Getenv("PDF_OUT"); out != "" {
		_ = errors.Join(os.WriteFile(out, f.Data, 0o600), os.WriteFile(out+".eml", raw, 0o600))
	}
	taxed := false
	for _, x := range sent[0].Sums {
		taxed = taxed || strings.Contains(x.Label, "Thuế GTGT 8%")
	}
	// Giá đã gồm thuế: trước thuế cộng thuế phải ra đúng tổng.
	if s := sent[0].Sums; len(s) < 3 || s[0].Label != "Tiền trước thuế" || s[2].Label != "Tổng đã gồm thuế" || digits(s[0].Value)+digits(s[1].Value) != digits(s[2].Value) || digits(s[2].Value) != total {
		t.Error("các dòng tổng không cộng khớp", s)
	}
	if !taxed {
		t.Error("thư thiếu dòng thuế", sent[0].Sums)
	}
	text := string(raw) + sent[0].Preview + sent[0].Lead + sent[0].Footer
	for _, x := range append(sent[0].Rows, sent[0].Items...) {
		text += x.Label + x.Sub + x.Value
	}
	for _, secret := range []string{"001099887766", secretPhone} {
		if strings.Contains(text, secret) {
			t.Error("thư lộ thông tin riêng của khách:", secret)
		}
	}

	// Trả đủ rồi thì thư báo đã trả đủ, không còn mã QR. Khách nước ngoài hoặc chọn tiếng Anh thì thư tiếng Anh.
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": total, "method": "CASH", "direction": "IN", "date": d})
	e.must("POST", url, map[string]any{"to": "moi@example.com", "lang": "en", "save": true})
	if last := sent[1]; last.MainValue != "Paid in full" || len(last.QR) > 0 || to[0] != "moi@example.com" {
		t.Fatal(last.MainValue, to)
	}
	for _, x := range sent[1].Items {
		if strings.Contains(x.Label+x.Sub, "Tiền") {
			t.Error("thư tiếng Anh còn chữ tiếng Việt:", x.Label, x.Sub)
		}
	}
	if scalar[string](e, "SELECT g.email FROM guests g JOIN bookings b ON b.primary_guest_id = g.id WHERE b.id = $1", id) != "moi@example.com" {
		t.Error("chưa lưu email mới vào hồ sơ")
	}
	if scalar[int64](e, "SELECT count(*) FROM audit_logs WHERE summary LIKE '%example.com%'") != 0 {
		t.Error("nhật ký có địa chỉ email của khách")
	}
	e.expect(http.StatusBadRequest, "INVALID", "POST", url, map[string]any{"to": "a@example.com\r\nBcc: b@example.com"})
	e.expect(http.StatusBadRequest, "INVALID", "POST", url, map[string]any{"to": "sai"})

	// Khách du lịch nước ngoài không quét được VietQR: thay bằng cách trả do chủ nhà ghi. Thuê theo tháng thì vẫn có QR.
	e.must("PUT", "/config", e.config("invoice.pay_foreign_en", "Please contact us to arrange your payment.", "Cash or card at the reception."))
	guest := map[string]any{"full_name": "Emma Test", "nationality": "GB", "id_type": "PASSPORT", "email": "emma@example.com"}
	tourist := e.book("P302", "SHORT_TERM", d, d.Add(2), map[string]any{"guest": guest})
	due := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", tourist)
	if x := e.must("GET", path("/invoices/%d", due), nil).(map[string]any); x["qr"] != nil || x["pay_note"] != "Cash or card at the reception." {
		t.Fatal(x["qr"], x["pay_note"])
	}
	e.must("POST", path("/invoices/%d/email", due), map[string]any{})
	if last := sent[len(sent)-1]; last.Lang != "en" || len(last.QR) > 0 || last.PayNote != "Cash or card at the reception." || last.PayTitle != "How to pay" {
		t.Fatal(last.Lang, last.PayNote)
	} else if out := os.Getenv("PDF_OUT"); out != "" {
		raw, _ := mail.Build(netmail.Address{Address: "x@example.com"}, to, last)
		_ = errors.Join(os.WriteFile(out, last.File.Data, 0o600), os.WriteFile(out+".eml", raw, 0o600))
	}
	e.sql("UPDATE bookings SET type = 'LONG_TERM', monthly_price = 1 WHERE id = $1", tourist)
	if x := e.must("GET", path("/invoices/%d", due), nil).(map[string]any); x["qr"] == nil || x["pay_note"] != nil {
		t.Fatal("khách thuê tháng mất mã QR")
	}

	// Thư theo tiếng của khách: tiếng đã chọn trên trang web, rồi quốc tịch, còn lại tiếng Anh. Tắt tiếng nào thì quay về tiếng Anh.
	lang := func(want string) {
		t.Helper()
		if x := e.must("GET", path("/invoices/%d/email", due), nil).(map[string]any); x["lang"] != want {
			t.Fatalf("tiếng của thư là %v, muốn %s", x["lang"], want)
		}
	}
	nation := func(code string) { e.sql("UPDATE guests SET nationality = $1 WHERE full_name = 'Emma Test'", code) }
	lang("en")
	nation("KR")
	lang("ko")
	e.must("POST", path("/invoices/%d/email", due), map[string]any{})
	if last := sent[len(sent)-1]; last.Heading != "청구서" || !strings.Contains(last.MainValue, "VND") || last.Items[0].Label != "객실 요금" {
		t.Fatal(last.Heading, last.MainValue, last.Items)
	}
	e.sql("INSERT INTO booking_requests (full_name, contact, type, check_in, check_out, guests, lang, booking_id) VALUES ('x', 'x', 'SHORT_TERM', $1::date, $1::date + 1, 1, 'ru', $2)", string(d), tourist)
	lang("ru")
	e.sql("UPDATE lookups SET is_active = false WHERE kind = 'LANGUAGE' AND code IN ('ru', 'ko')")
	lang("en")
	nation("VN")
	lang("vi")
	for _, code := range []string{"vi", "en", "ko", "zh", "es", "ru"} {
		e.must("POST", path("/invoices/%d/email", due), map[string]any{"lang": code})
		last := sent[len(sent)-1]
		if raw, err := mail.Build(netmail.Address{Address: "x@example.com"}, to, last); err != nil || last.Lang != code || bytes.Contains(raw, []byte("%!")) || strings.Contains(last.Lead+last.Subject+last.Rows[4].Value, "%") {
			t.Fatal(code, last.Lead, last.Subject, err)
		} else if out := os.Getenv("PDF_OUT"); out != "" {
			_ = os.WriteFile(out+"."+code+".eml", raw, 0o600)
		}
	}

	// Đang gửi thử thì không ghi là khách đã nhận.
	e.sql("UPDATE invoices SET emailed_at = NULL")
	e.Config.Email.TestTo = "thu@example.com"
	e.must("POST", url, map[string]any{})
	if scalar[int64](e, "SELECT count(*) FROM invoices WHERE emailed_at IS NOT NULL") != 0 {
		t.Error("gửi thử mà ghi là đã gửi khách")
	}

	e.login("xem", "VIEWER")
	e.expect(http.StatusForbidden, "FORBIDDEN", "GET", url, nil)
	e.expect(http.StatusForbidden, "FORBIDDEN", "POST", url, map[string]any{})
}

func digits(s string) (n int64) {
	for _, r := range s {
		if r >= '0' && r <= '9' {
			n = n*10 + int64(r-'0')
		}
	}
	return
}

package tests

import (
	"bytes"
	"context"
	"net/http"
	netmail "net/mail"
	"os"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// signed đọc số tiền trong thư, kể cả dấu trừ.
func signed(s string) int64 {
	if strings.ContainsAny(s, "-−") {
		return -digits(s)
	}
	return digits(s)
}

// Quyết toán gửi khách: các khoản cộng đúng tổng, tổng trừ đi đã trả và cọc ra đúng số cuối, đủ 6 thứ tiếng.
func TestSettlementEmail(t *testing.T) {
	e := setup(t)
	e.login("chu", "OWNER")
	e.Config.Email = config.Email{SMTP: "x", User: "x@example.com", Password: "x"}
	var sent []mail.Invoice
	e.Service.SetMailer(func(_ context.Context, _ config.Email, _ string, _ []string, m mail.Mail) error {
		sent = append(sent, m.(mail.Invoice))
		return nil
	})
	e.sql("UPDATE settings SET bank_bin = '970436', bank_account_no = '0123456789', bank_account_name = 'NGUYEN VAN THU'")
	e.must("PUT", "/config", e.config("tax.mode", "NONE", "ADDED"))
	e.must("PUT", "/config", e.config("tax.rate.ROOM", "0", "8"))
	d := day.Today()
	check := func(id int64, lang string, final int64) mail.Invoice {
		t.Helper()
		e.must("POST", path("/bookings/%d/settlement-email", id), map[string]any{"lang": lang, "to": "khach@example.com"})
		m := sent[len(sent)-1]
		raw, err := mail.Build(netmail.Address{Address: "x@example.com"}, []string{"khach@example.com"}, m)
		if err != nil || bytes.Contains(raw, []byte("%!")) || !bytes.HasPrefix(m.File.Data, []byte("%PDF-")) {
			t.Fatal("thư hoặc PDF hỏng", err)
		}
		if out := os.Getenv("ST_OUT"); out != "" {
			_ = os.WriteFile(out+"."+lang+".pdf", m.File.Data, 0o600)
		}
		var items, sum int64
		for _, x := range m.Items {
			items += signed(x.Value)
			if lang != "vi" && strings.Contains(x.Label+x.Sub, "Tiền") {
				t.Error("còn chữ tiếng Việt:", x.Label, x.Sub)
			}
		}
		if items != signed(m.Sums[0].Value) {
			t.Errorf("%s: các khoản cộng ra %d, tổng ghi %s", lang, items, m.Sums[0].Value)
		}
		for _, x := range m.Sums[:len(m.Sums)-1] {
			sum += signed(x.Value)
		}
		if last := digits(m.Sums[len(m.Sums)-1].Value); sum != final || last != max(final, -final) {
			t.Errorf("%s: cộng ra %d, dòng cuối %d, muốn %d", lang, sum, last, final)
		}
		return m
	}

	// Theo đêm, thuế cộng thêm, trả phòng khi còn nợ.
	short := e.sampleStay("Emma Test")
	url := path("/bookings/%d/settlement-email", short)
	e.expect(http.StatusBadRequest, "INVALID", "POST", url, map[string]any{"to": "a@example.com"}) // chưa trả phòng
	e.must("POST", path("/bookings/%d/check-out", short), map[string]any{"confirm": true})
	e.expect(http.StatusBadRequest, "INVALID", "POST", url, map[string]any{}) // chưa có địa chỉ
	total := scalar[int64](e, "SELECT total FROM invoices WHERE booking_id = $1", short)
	if m := check(short, "vi", total); len(m.QR) == 0 || !strings.Contains(m.Subject, "Quyết toán") {
		t.Error("còn nợ thì phải có mã QR", m.Subject)
	}
	e.sql("UPDATE guests SET nationality = 'GB' WHERE id = (SELECT primary_guest_id FROM bookings WHERE id = $1)", short)
	if m := check(short, "en", total); len(m.QR) > 0 || m.PayNote == "" {
		t.Error("khách du lịch nước ngoài không dùng được VietQR")
	}
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", short)
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": total, "method": "CASH", "direction": "IN", "date": d})
	if m := check(short, "zh", 0); m.MainValue != "已结清" {
		t.Error(m.MainValue)
	}

	// Theo tháng: cọc trừ vào hóa đơn, phần dư hoàn lại hoặc còn giữ.
	long := e.book("P401", "LONG_TERM", d, d.Add(90), map[string]any{"monthly_price": 5_000_000, "deposit_required": 9_000_000})
	e.must("POST", path("/bookings/%d/check-in", long), map[string]any{"electric": 100, "water": 10, "confirm": true, "deposit": map[string]any{"amount": 9_000_000, "method": "CASH"}})
	e.must("POST", path("/bookings/%d/check-out", long), map[string]any{"electric": 150, "water": 14, "apply_deposit": true, "confirm": true})
	held := scalar[int64](e, "SELECT COALESCE(sum(CASE type WHEN 'RECEIVED' THEN amount ELSE -amount END), 0)::bigint FROM deposit_entries WHERE booking_id = $1", long)
	owed := scalar[int64](e, "SELECT sum(total - paid)::bigint FROM invoices WHERE booking_id = $1 AND status <> 'VOID'", long)
	if held <= 0 {
		t.Fatal("mẫu thử phải còn cọc", held, owed)
	}
	for _, lang := range []string{"vi", "en", "ko", "zh", "es", "ru"} {
		check(long, lang, owed-held)
	}
	for _, x := range sent {
		if text := x.Lead + x.Footer + x.Subject; strings.Contains(text, secretID) || strings.Contains(text, secretPhone) {
			t.Error("thư lộ thông tin riêng")
		}
	}
	if scalar[int64](e, "SELECT count(*) FROM audit_logs WHERE summary LIKE '%example.com%'") != 0 {
		t.Error("nhật ký có địa chỉ email")
	}
	e.login("xem", "VIEWER")
	e.expect(http.StatusForbidden, "FORBIDDEN", "POST", url, map[string]any{})
}

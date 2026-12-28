package tests

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Thư cảm ơn: chỉ sau khi trả phòng và trả đủ, đúng một thư, đúng tiếng, không lộ địa chỉ.
func TestThanksEmail(t *testing.T) {
	e := setup(t)
	e.login("chu", "OWNER")
	e.Config.Email = config.Email{SMTP: "x", User: "x@example.com", Password: "x"}
	var sent []mail.Thanks
	var to []string
	var fail error
	e.Service.SetMailer(func(_ context.Context, _ config.Email, _ string, list []string, m mail.Mail) error {
		if fail == nil {
			sent, to = append(sent, m.(mail.Thanks)), append(to, list...)
		}
		return fail
	})
	run := func(want int, why string) {
		t.Helper()
		if err := e.Service.ThankGuests(context.Background()); (err != nil) != (fail != nil) {
			t.Fatal(why, err)
		} else if err != nil && strings.Contains(err.Error(), "@example.com") {
			t.Fatal("lỗi lộ địa chỉ của khách:", err)
		}
		if len(sent) != want {
			t.Fatalf("%s: đã gửi %d thư, muốn %d", why, len(sent), want)
		}
	}
	d := day.Today()
	stay := func(room, email string) int64 {
		return e.book(room, "SHORT_TERM", d, d.Add(2), map[string]any{"guest": map[string]any{"full_name": "Kim Test", "nationality": "KR", "id_type": "PASSPORT", "id_number": "M1234567", "phone": secretPhone, "email": email}})
	}
	pay := func(id int64) {
		inv, total := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id), scalar[int64](e, "SELECT total FROM invoices WHERE booking_id = $1", id)
		e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": total, "method": "CASH", "direction": "IN", "date": d})
	}
	leave := func(id int64) {
		e.sql("UPDATE bookings SET status = 'CHECKED_OUT', actual_check_in_at = now() - interval '2 days', actual_check_out_at = now() - interval '3 hours' WHERE id = $1", id)
	}
	const link = "https://g.page/r/abc/review"
	a := stay("P301", "Kim@example.com")
	thanks := path("/bookings/%d/thanks", a)
	pay(a)
	leave(a)
	run(0, "chưa có link")
	e.expect(http.StatusBadRequest, "INVALID", "POST", thanks, nil)
	e.expect(http.StatusBadRequest, "INVALID", "PUT", "/config", e.config("review.url", "", "javascript:alert(1)"))
	e.must("PUT", "/config", e.config("review.url", "", link))

	b := stay("P302", "kim@example.com") // cùng khách, phòng thứ hai còn đang ở
	e.sql("UPDATE bookings SET status = 'CHECKED_IN' WHERE id = $1", b)
	run(0, "còn một phòng chưa trả")
	leave(b)
	e.sql("UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1", a)
	run(0, "phòng thứ hai còn nợ")
	e.expect(http.StatusBadRequest, "INVALID", "POST", path("/bookings/%d/thanks", b), nil)
	pay(b)
	leave(a)
	e.sql("UPDATE bookings SET actual_check_out_at = now() - interval '1 hour'")
	run(0, "chưa đủ 2 giờ")
	leave(a)
	leave(b)
	fail = errors.New("550 Kim@example.com không nhận")
	e.sql("UPDATE bookings SET actual_check_out_at = now() - interval '15 days' WHERE id = $1", b)
	run(0, "gửi lỗi")
	fail = nil
	run(0, "chưa tới lượt thử lại")
	e.sql("UPDATE bookings SET thanks_tries = 0")
	leave(b)
	run(1, "đủ điều kiện, hai phòng chỉ một thư")
	run(1, "không gửi lần hai")
	if m := sent[0]; m.Lang != "ko" || m.URL != link || to[0] != "Kim@example.com" {
		t.Fatal(m, to)
	}
	e.must("POST", thanks, nil) // bấm tay thì gửi thêm được
	if len(sent) != 2 || e.must("GET", path("/bookings/%d", a), nil).(map[string]any)["thanked_at"] == nil {
		t.Fatal("bấm gửi không được", len(sent))
	}

	// Chế độ thử: gửi một lần vào hộp thư thử, không ghi là khách đã nhận.
	e.Config.Email.TestTo = "thu@example.com"
	c := stay("P401", "khac@example.com")
	pay(c)
	leave(c)
	run(3, "chế độ thử")
	run(3, "chế độ thử không gửi lặp")
	if scalar[int64](e, "SELECT count(*) FROM bookings WHERE id = $1 AND thanked_at IS NOT NULL", c) != 0 {
		t.Error("thư thử mà ghi khách đã nhận")
	}
	e.must("POST", "/settings/email/test", map[string]any{"kind": "THANKS", "lang": "ru"})
	if len(sent) != 4 || sent[3].Lang != "ru" {
		t.Fatal("thư mẫu sai")
	}
	if scalar[int64](e, "SELECT count(*) FROM audit_logs WHERE summary ILIKE '%example.com%'") != 0 {
		t.Error("nhật ký có địa chỉ email của khách")
	}
	e.login("xem", "VIEWER")
	e.expect(http.StatusForbidden, "FORBIDDEN", "POST", thanks, nil)
}

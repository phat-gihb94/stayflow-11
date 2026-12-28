package tests

import (
	"context"
	"errors"
	"net/http"
	netmail "net/mail"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func TestRequestEmail(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	e.Config.Email = config.Email{SMTP: "x", User: "x@example.com", Password: "x"}
	var sent []mail.Request
	var to []string
	var fail error
	e.Service.SetMailer(func(_ context.Context, _ config.Email, _ string, list []string, m mail.Mail) error {
		if fail == nil {
			sent, to = append(sent, m.(mail.Request)), list
		}
		return fail
	})
	ask := map[string]any{"full_name": "Nguyễn Bí Mật", "contact_via": "ZALO", "contact": "0909123456", "type": "SHORT_TERM", "check_in": day.Today().Add(1), "check_out": day.Today().Add(3), "guests": 2, "note": "GHICHU-RIENG", "consent": true}
	e.must("POST", "/public/booking-requests", ask)
	notify := func(want int) {
		t.Helper()
		if err := e.Service.Notify(ctx); (err != nil) != (fail != nil) {
			t.Fatal(err)
		}
		if len(sent) != want {
			t.Fatalf("đã gửi %d thư, muốn %d", len(sent), want)
		}
	}
	e.sql("UPDATE settings SET contact_email = ''")
	notify(0) // chưa có nơi nhận
	e.sql("UPDATE settings SET contact_email = 'chu@example.com'")
	fail = errors.New("mất mạng")
	notify(0)
	fail = nil
	notify(0) // chưa tới lượt thử lại
	e.sql("UPDATE booking_requests SET created_at = now() - interval '5 minutes'")
	notify(1)
	notify(1) // không gửi hai lần
	if len(to) != 1 || to[0] != "chu@example.com" {
		t.Fatal(to)
	}
	raw, err := mail.Build(netmail.Address{Address: "x@example.com"}, to, sent[0])
	if err != nil {
		t.Fatal(err)
	}
	if _, err := netmail.ReadMessage(strings.NewReader(string(raw))); err != nil {
		t.Fatal(err)
	}
	m := sent[0]
	all := m.Subject + m.Preview + m.Lead + m.Note
	for _, r := range m.Rows {
		all += r.Value
	}
	for _, secret := range []string{"Bí Mật", "0909", "GHICHU"} {
		if strings.Contains(all, secret) {
			t.Error("thư lộ thông tin khách:", secret)
		}
	}
	e.sql("UPDATE booking_requests SET created_at = now() - interval '91 days'")
	notify(1)
	if scalar[int64](e, "SELECT count(*) FROM booking_requests") != 0 {
		t.Error("yêu cầu quá 90 ngày chưa bị xóa")
	}

	e.login("quanly", "OWNER")
	s := e.must("GET", "/settings", nil).(map[string]any)
	s["request_emails"] = "a@example.com, sai-dia-chi"
	e.expect(http.StatusBadRequest, "INVALID", "PUT", "/settings", s)
	s["request_emails"] = "a@example.com, b@example.com"
	e.must("PUT", "/settings", s)
	e.must("POST", "/settings/email/test", map[string]any{})
	if len(to) != 2 {
		t.Fatal(to)
	}
	e.login("xem", "VIEWER")
	e.expect(http.StatusForbidden, "FORBIDDEN", "POST", "/settings/email/test", map[string]any{})
}

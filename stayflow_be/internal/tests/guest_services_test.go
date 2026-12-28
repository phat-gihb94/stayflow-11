package tests

import (
	"fmt"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func TestMessages(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	in := day.Today()
	id := e.book("P101", "SHORT_TERM", in, in.Add(2), nil)
	e.expect(400, "INVALID", "POST", "/message-templates", map[string]any{"name": "Sai", "body_vi": "Mã cửa {ma_cua}"})
	e.must("POST", "/message-templates", map[string]any{"name": "Thử", "body_vi": "{phong} {ngay_nhan} {con_no} {link}", "body_en": "{ngay_nhan}"})

	last := func() map[string]any {
		items := e.must("GET", path("/bookings/%d/messages", id), nil).(map[string]any)["items"].([]any)
		return items[len(items)-1].(map[string]any)
	}
	m := last()
	if want := "P101 " + in.VN() + " "; !strings.HasPrefix(m["vi"].(string), want) || !strings.HasSuffix(m["vi"].(string), "{link}") {
		t.Fatal(m["vi"])
	}
	if fmt.Sprint(m["missing"]) != "[link]" {
		t.Fatal("chỉ thiếu link: ", m["missing"])
	}
	if m["en"] != in.Start().Format("2 January 2006") {
		t.Fatal(m["en"])
	}
	e.must("POST", path("/bookings/%d/guest-link", id), nil)
	if m = last(); len(m["missing"].([]any)) != 0 {
		t.Fatal(m["missing"])
	}
}

func TestGuestLink(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	e.expect(400, "INVALID", "PUT", "/guest-info", map[string]any{"map_url": "javascript:alert(1)"})
	e.must("PUT", "/guest-info", map[string]any{"wifi_name": "Nha", "wifi_password": "matkhauwifi", "map_url": "https://maps.example/x"})
	e.must("POST", "/services", map[string]any{"name_vi": "Giặt ủi", "unit": "kg", "price": 30000, "is_active": true, "is_public": true})
	e.must("POST", "/services", map[string]any{"name_vi": "Nội bộ", "unit": "lần", "price": 1, "is_active": true})
	in := day.Today()
	id := e.book("P101", "SHORT_TERM", in, in.Add(2), nil)
	link := path("/bookings/%d/guest-link", id)
	token := func() string { return e.must("POST", link, nil).(map[string]any)["token"].(string) }
	open := func(tok string) (int, map[string]any) {
		return e.do("POST", "/public/guest", map[string]any{"token": tok})
	}

	old := token()
	tok := token()
	if code, _ := open(old); code != 404 {
		t.Fatal("tạo link mới thì link cũ phải hết tác dụng", code)
	}
	if got := e.must("GET", link, nil).(map[string]any)["token"]; got != tok {
		t.Fatal("phải xem lại được link đã tạo")
	}
	e.cookie = "" // khách không đăng nhập
	code, out := open(tok)
	if raw := fmt.Sprint(out); code != 200 || strings.Contains(raw, "matkhauwifi") || strings.Contains(raw, "Khách P101") || strings.Contains(raw, "Nội bộ") || !strings.Contains(raw, "Giặt ủi") {
		t.Fatal(code, raw)
	}
	e.sql("UPDATE bookings SET status = 'CHECKED_IN' WHERE id = $1", id)
	if _, out = open(tok); !strings.Contains(fmt.Sprint(out), "matkhauwifi") {
		t.Fatal("nhận phòng rồi phải thấy Wi-Fi", out)
	}
	e.sql("UPDATE bookings SET status = 'CHECKED_OUT', check_in = $2, check_out = $3 WHERE id = $1", id, in.Add(-5), in.Add(-2))
	if code, _ = open(tok); code != 404 {
		t.Fatal("quá một ngày sau khi trả phòng phải hết hạn", code)
	}
	e.sql("UPDATE bookings SET status = 'CANCELLED', check_out = $2 WHERE id = $1", id, in.Add(2))
	if code, _ = open(tok); code != 404 {
		t.Fatal("hủy đặt phòng thì link phải tắt", code)
	}
	if n := scalar[int64](e, "SELECT count(*) FROM guest_links WHERE token_hash = $1", tok); n != 0 {
		t.Fatal("không được lưu mã gốc")
	}
}

func TestBookingRequests(t *testing.T) {
	e := setup(t)
	in := day.Today().Add(3)
	body := func(contact string) map[string]any {
		return map[string]any{"full_name": "Anna", "contact_via": "PHONE", "contact": contact, "type": "SHORT_TERM", "check_in": in, "check_out": in.Add(2), "guests": 2, "consent": true}
	}
	bad := body("0901111111")
	bad["consent"] = false
	e.expect(400, "INVALID", "POST", "/public/booking-requests", bad)
	for _, x := range [][2]string{{"PHONE", "kakao_anna"}, {"EMAIL", "0901234567"}, {"WECHAT", "x"}, {"FAX", "0901234567"}, {"", "0901234567"}} {
		b := body(x[1])
		b["contact_via"] = x[0]
		e.expect(400, "INVALID", "POST", "/public/booking-requests", b)
	}
	bot := body("0901111112")
	bot["website"] = "http://spam"
	e.must("POST", "/public/booking-requests", bot)
	e.must("POST", "/public/booking-requests", body("0901234567"))
	e.must("POST", "/public/booking-requests", body("0901234567")) // gửi trùng không tạo thêm
	if n := scalar[int64](e, "SELECT count(*) FROM booking_requests"); n != 1 {
		t.Fatal("cần đúng 1 yêu cầu, có ", n)
	}
	for range 3 {
		e.must("POST", "/public/booking-requests", body("0901234567"))
	}
	e.expect(429, "TOO_MANY", "POST", "/public/booking-requests", body("0909999999"))
	if n := scalar[int64](e, "SELECT count(*) FROM audit_logs WHERE summary LIKE '%0901234567%'"); n != 0 {
		t.Fatal("nhật ký không được có số điện thoại")
	}

	e.login("nguoixem", "VIEWER")
	first := func() map[string]any {
		return e.must("GET", "/booking-requests", nil).(map[string]any)["items"].([]any)[0].(map[string]any)
	}
	if first()["contact"] != "" {
		t.Fatal("người xem không được thấy số liên hệ")
	}
	found := func(q string) float64 {
		return e.must("GET", "/booking-requests?search="+q, nil).(map[string]any)["total"].(float64)
	}
	if found("0901234567") != 0 {
		t.Fatal("người xem không được dò số liên hệ bằng ô tìm kiếm")
	}
	e.expect(403, "FORBIDDEN", "POST", "/booking-requests/1/status", map[string]any{"status": "REJECTED"})
	e.login("quanly", "OWNER")
	r := first()
	if found("0901234567") == 0 {
		t.Fatal("quản lý phải tìm được theo số liên hệ")
	}
	if r["contact"] != "0901234567" || r["contact_name"] != "Điện thoại" || r["contact_input"] != "PHONE" {
		t.Fatal(r)
	}
	url := path("/booking-requests/%d/status", int64(r["id"].(float64)))
	e.expect(400, "INVALID", "POST", url, map[string]any{"status": "CONVERTED"})
	id := e.book("P101", "SHORT_TERM", in, in.Add(2), nil)
	e.must("POST", url, map[string]any{"status": "CONVERTED", "booking_id": id})
	if r = first(); r["status"] != "CONVERTED" || r["booking_code"] == nil {
		t.Fatal(r)
	}
	e.expect(404, "NOT_FOUND", "POST", url, map[string]any{"status": "NEW"})
}

// Phí tháng có số lượng, dịch vụ riêng theo phòng.
func TestServiceBilling(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	in := day.Today()
	id := e.book("P301", "LONG_TERM", in, in.Add(200), map[string]any{"monthly_price": 8000000, "deposit_required": 8000000,
		"fees": []any{map[string]any{"name": "Internet", "amount": 100000}, map[string]any{"name": "Gửi xe máy", "amount": 150000, "quantity": 2}}})
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"electric": 0, "water": 0, "confirm": true})
	var got int64
	if err := e.Pool.QueryRow(t.Context(), "SELECT sum(i.amount) FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id WHERE v.booking_id = $1 AND i.type = 'SERVICE'", id).Scan(&got); err != nil || got != 400000 {
		t.Fatal("phí tháng phải là 100.000 + 2 x 150.000:", got, err)
	}
	e.expect(400, "INVALID", "POST", "/services", map[string]any{"name_vi": "Rác", "unit": "phòng", "billing": "MONTHLY", "auto_add": true, "is_active": true})
	e.must("POST", "/services", map[string]any{"name_vi": "Riêng P999", "unit": "lần", "price": 5, "is_active": true, "is_public": true, "room_ids": []int64{999}})
	tok := e.must("POST", path("/bookings/%d/guest-link", id), nil).(map[string]any)["token"]
	e.cookie = ""
	if _, out := e.do("POST", "/public/guest", map[string]any{"token": tok}); strings.Contains(fmt.Sprint(out), "Riêng P999") {
		t.Fatal("dịch vụ riêng của phòng khác không được hiện")
	}
}

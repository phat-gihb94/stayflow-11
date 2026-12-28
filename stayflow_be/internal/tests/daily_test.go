package tests

import (
	"fmt"
	"net/url"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// source sửa một kênh trong danh mục, giữ nguyên các ô khác.
func (e *env) source(code string, change map[string]any) map[string]any {
	name := scalar[string](e, "SELECT name_vi FROM lookups WHERE kind = 'SOURCE' AND code = $1", code)
	in := map[string]any{"kind": "SOURCE", "name_vi": name, "is_active": true, "asks_code": true}
	for k, v := range change {
		in[k] = v
	}
	return in
}

func (e *env) booking(id int64) map[string]any {
	e.Helper()
	return obj(e.must("GET", path("/bookings/%d", id), nil))
}

func TestBookingCodes(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	d := day.Today().Add(10)
	code := func(room, source string, extra map[string]any) (int64, string) {
		in := map[string]any{"source": source}
		for k, v := range extra {
			in[k] = v
		}
		id := e.book(room, "SHORT_TERM", d, d.Add(2), in)
		return id, e.booking(id)["code"].(string)
	}
	_, a := code("P101", "DIRECT", nil)
	agoda, b := code("P201", "AGODA", map[string]any{"external_id": " agd-7788 "})
	if a != "BK00001" || b != "AG00002" {
		t.Fatal("mã phải theo kênh, số chạy chung:", a, b)
	}

	// Đổi ký tự đầu chỉ ảnh hưởng đặt phòng mới; chữ thường tự thành chữ hoa, để trống thì về BK.
	src := path("/lookups/%d", e.lookup("SOURCE", "AGODA"))
	e.must("PUT", src, e.source("AGODA", map[string]any{"code_prefix": "agd"}))
	if _, c := code("P202", "AGODA", nil); c != "AGD00003" {
		t.Fatal("ký tự đầu mới chưa dùng:", c)
	}
	if e.booking(agoda)["code"] != "AG00002" {
		t.Fatal("mã cũ không được đổi")
	}
	for _, bad := range []string{"A", "ABCDE", "A1", "ĐT", "MAU"} {
		e.expect(400, "INVALID", "PUT", src, e.source("AGODA", map[string]any{"code_prefix": bad}))
	}
	e.must("PUT", src, e.source("AGODA", map[string]any{"code_prefix": ""}))
	if _, c := code("P301", "AGODA", nil); c != "BK00004" {
		t.Fatal("để trống phải dùng BK:", c)
	}

	// Một mã của kênh chỉ nhập một lần, không phân biệt hoa thường; kênh khác thì được.
	guest := e.booking(agoda)["primary_guest_id"]
	again := map[string]any{"room_ids": []int64{e.room("P302")}, "type": "SHORT_TERM", "source": "AGODA", "check_in": d, "check_out": d.Add(1), "guest_id": guest, "external_id": "AGD-7788"}
	if r := e.expect(400, "INVALID", "POST", "/bookings", again); !strings.Contains(fmt.Sprint(r), "AG00002") {
		t.Fatal("phải nói mã đã nhập ở đâu:", r)
	}
	again["source"] = "BOOKING"
	e.must("POST", "/bookings", again)

	// Đoàn dùng chung một mã, sửa một phòng thì cả đoàn đổi theo.
	group := e.must("POST", "/bookings", map[string]any{"room_ids": []int64{e.room("P401"), e.room("P402")}, "type": "SHORT_TERM", "source": "AGODA", "check_in": d, "check_out": d.Add(1), "guest_id": guest, "external_id": "G-1"}).([]any)
	one, two := int64(group[0].(float64)), int64(group[1].(float64))
	set := path("/bookings/%d/external-id", one)
	e.expect(400, "INVALID", "PUT", set, map[string]any{"external_id": "AGD-7788", "version": e.booking(one)["version"]})
	e.expect(409, "STALE", "PUT", set, map[string]any{"external_id": "G-2", "version": 999})
	e.must("PUT", set, map[string]any{"external_id": "G-2", "version": e.booking(one)["version"]})
	if e.booking(two)["external_id"] != "G-2" {
		t.Fatal("cả đoàn phải đổi mã theo")
	}

	// Hủy rồi thì mã đó nhập lại được.
	e.must("POST", path("/bookings/%d/cancel", agoda), map[string]any{"reason": "Nhập nhầm", "confirm": true})
	again["source"], again["room_ids"] = "AGODA", []int64{e.room("P501")}
	e.must("POST", "/bookings", again)

	if _, n := e.list("/bookings?search=g-2"); n != 2 {
		t.Fatal("tìm theo mã của kênh phải ra 2, được", n)
	}
	e.login("xem", "VIEWER")
	if _, n := e.list("/bookings?search=g-2"); n != 0 {
		t.Fatal("người xem không dò được mã của kênh")
	}
	if e.booking(one)["external_id"] != "" {
		t.Fatal("người xem không thấy mã của kênh")
	}
	if items, _ := e.list("/bookings?limit=100"); slices.ContainsFunc(items, func(x any) bool { return obj(x)["external_id"] != "" }) {
		t.Fatal("danh sách lộ mã của kênh cho người xem")
	}
}

// Hai người lưu cùng một mã của kênh cùng lúc: chỉ một người lưu được.
func TestExternalIDRace(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	d := day.Today().Add(3)
	guest := e.booking(e.book("P101", "SHORT_TERM", d, d.Add(1), nil))["primary_guest_id"]
	rooms := []string{"P201", "P202", "P301", "P302"}
	codes := make([]int, len(rooms))
	var wg sync.WaitGroup
	for i, r := range rooms {
		body := map[string]any{"room_ids": []int64{e.room(r)}, "type": "SHORT_TERM", "source": "AGODA", "check_in": d, "check_out": d.Add(1), "guest_id": guest, "external_id": "RACE"}
		wg.Add(1)
		go func() { defer wg.Done(); codes[i], _ = e.do("POST", "/bookings", body) }()
	}
	wg.Wait()
	if n := scalar[int](e, "SELECT count(*) FROM bookings WHERE external_id = 'RACE'"); n != 1 {
		t.Fatal("phải đúng một đặt phòng mang mã này, được", n, codes)
	}
}

func TestSharedNotes(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OPERATOR") // không cần là chủ nhà
	board := func() (open, done []any) {
		b := obj(e.must("GET", "/notes", nil))
		return b["open"].([]any), b["done"].([]any)
	}
	for _, empty := range []string{"", "  \n "} {
		e.expect(400, "INVALID", "POST", "/notes", map[string]any{"content": empty})
	}
	e.expect(400, "INVALID", "POST", "/notes", map[string]any{"content": strings.Repeat("a", 501)})
	long := "Gọi thợ sửa thang máy trước thứ Sáu, nhớ báo khách tầng 5 và tầng 6 đi thang bộ"
	e.must("POST", "/notes", map[string]any{"content": long})
	e.must("POST", "/notes", map[string]any{"content": "  Mua bóng đèn\r\nhành lang  "})
	open, _ := board()
	first := obj(open[0])
	if len(open) != 2 || first["content"] != "Mua bóng đèn\nhành lang" || first["created_by_name"] != "quanly" {
		t.Fatal("ghi chú mới phải đứng đầu, bỏ khoảng trắng thừa:", open)
	}
	if log := scalar[string](e, "SELECT summary FROM audit_logs WHERE entity = 'shared_notes' ORDER BY id LIMIT 1"); !strings.HasSuffix(log, "…") || len([]rune(log)) > 80 {
		t.Fatal("nhật ký phải rút gọn:", log)
	}

	id := int64(first["id"].(float64))
	e.must("PUT", path("/notes/%d", id), map[string]any{"content": "Mua 5 bóng đèn", "version": 1})
	e.expect(409, "STALE", "PUT", path("/notes/%d", id), map[string]any{"content": "Ghi đè", "version": 1})
	e.must("POST", path("/notes/%d/done", id), map[string]any{"done": true})
	e.expect(409, "STALE", "POST", path("/notes/%d/done", id), map[string]any{"done": true})
	open, done := board()
	if len(open) != 1 || len(done) != 1 || obj(done[0])["done_by_name"] != "quanly" {
		t.Fatal("đánh dấu xong sai:", open, done)
	}

	// Người chỉ xem đọc được, không sửa được.
	e.login("xem", "VIEWER")
	if open, _ = board(); len(open) != 1 {
		t.Fatal("người xem phải đọc được ghi chú")
	}
	e.expect(403, "FORBIDDEN", "POST", "/notes", map[string]any{"content": "x"})

	e.login("quanly", "OPERATOR")
	e.must("POST", path("/notes/%d/done", id), map[string]any{"done": false})
	e.must("DELETE", path("/notes/%d", id), nil)
	e.expect(404, "NOT_FOUND", "DELETE", path("/notes/%d", id), nil)
	for i := range 12 { // chỉ hiện 10 ghi chú xong gần nhất
		e.must("POST", "/notes", map[string]any{"content": fmt.Sprint("Việc ", i)})
		e.must("POST", path("/notes/%d/done", scalar[int64](e, "SELECT max(id) FROM shared_notes")), map[string]any{"done": true})
	}
	if open, done = board(); len(open) != 1 || len(done) != 10 || obj(done[0])["content"] != "Việc 11" {
		t.Fatal("danh sách xong sai:", len(open), len(done))
	}
}

func TestBookingTabs(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	today := day.Today()
	e.stay("LATE", "P101", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(-1), today.Add(2))
	e.stay("TODAY", "P201", "SHORT_TERM", "CONFIRMED", "DIRECT", today, today.Add(1))
	e.stay("FAR", "P202", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(20), today.Add(22))
	e.stay("SOON", "P301", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(1), today.Add(3))
	e.stay("LEAVING", "P302", "SHORT_TERM", "CHECKED_IN", "DIRECT", today.Add(-2), today)
	e.stay("STAYING", "P401", "SHORT_TERM", "CHECKED_IN", "DIRECT", today.Add(-1), today.Add(4))
	e.stay("OUT", "P402", "SHORT_TERM", "CHECKED_OUT", "DIRECT", today.Add(-9), today.Add(-7))
	e.stay("CANCEL", "P501", "SHORT_TERM", "CANCELLED", "DIRECT", today.Add(-5), today.Add(-4))
	e.stay("NOSHOW", "P502", "SHORT_TERM", "NO_SHOW", "DIRECT", today.Add(-3), today.Add(-2))
	got := func(q string) string {
		items, _ := e.list("/bookings?limit=50&" + q)
		var out []string
		for _, x := range items {
			out = append(out, obj(x)["code"].(string))
		}
		return strings.Join(out, " ")
	}
	for q, want := range map[string]string{
		"status=ARRIVING":   "LATE TODAY", // ai hẹn trước đứng trước
		"status=UPCOMING":   "SOON FAR",
		"status=CHECKED_IN": "LEAVING STAYING", // ai trả trước đứng trước
		"status=ENDED":      "NOSHOW CANCEL OUT",
		"status=CANCELLED":  "CANCEL",
		"status=CONFIRMED":  "FAR SOON TODAY LATE",
		fmt.Sprintf("status=ENDED&from=%s&to=%s", today.Add(-7), today.Add(-4)): "CANCEL OUT", // tính cả ngày trả phòng
		"from=" + string(today.Add(4)):                                          "FAR STAYING",
	} {
		if s := got(q); s != want {
			t.Errorf("%s: cần %q, được %q", q, want, s)
		}
	}
	e.expect(400, "INVALID", "GET", fmt.Sprintf("/bookings?from=%s&to=%s", today, today.Add(-1)), nil)
	e.xlsx("/bookings/export?status=ENDED&from=" + string(today.Add(-30)))
}

func TestRoomPricesAndReserved(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	today := day.Today()
	e.sql("INSERT INTO room_rates (room_id, date, price, label) VALUES ($1, $2, 990000, 'Lễ')", e.room("P101"), today)
	e.stay("KEEP", "P201", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(9), today.Add(10))
	e.stay("NEAR", "P201", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(2), today.Add(3))
	e.stay("LONG", "P202", "LONG_TERM", "CHECKED_IN", "DIRECT", today.AddMonths(-8), today.AddMonths(4))
	e.stay("NIGHT", "P301", "SHORT_TERM", "CHECKED_IN", "DIRECT", today.Add(-2), today.Add(-1))
	e.sql("INSERT INTO booking_nights (booking_id, date, price) SELECT id, check_in, 700000 FROM bookings WHERE code = 'NIGHT'")
	e.stay("AFTER", "P301", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(5), today.Add(6))
	e.sql("UPDATE rooms SET clean_status = 'DIRTY' WHERE room_number = 'P302'")
	e.stay("DIRTY", "P302", "SHORT_TERM", "CONFIRMED", "DIRECT", today.Add(1), today.Add(2))
	// Phụ lục tăng giá từ tháng sau: tháng này vẫn là giá cũ.
	e.sql(`INSERT INTO booking_renewals (booking_id, number, sign_date, room_number, old_check_out, new_check_out, old_price, new_price, price_from, old_deposit, new_deposit, created_by)
		SELECT b.id, 1, $1, 'P202', b.check_out, b.check_out + 30, 8000000, 8500000, $2, 0, 0, (SELECT min(id) FROM users) FROM bookings b WHERE code = 'LONG'`, today, today.NextMonth())

	rooms := map[string]map[string]any{}
	read := func() {
		for _, r := range e.must("GET", "/rooms", nil).([]any) {
			rooms[obj(r)["room_number"].(string)] = obj(r)
		}
	}
	read()
	if p := obj(rooms["P101"]["tonight"]); p["price"].(float64) != 990_000 || p["label"] != "Lễ" {
		t.Error("giá đêm nay phải lấy giá riêng:", p)
	}
	if r := rooms["P201"]; r["reserved"] != true || r["state"] != "READY" || obj(r["next_arrival"])["code"] != "NEAR" {
		t.Error("phòng trống có người đặt phải báo đã đặt trước, lấy khách gần nhất:", r)
	}
	if r := rooms["P302"]; r["reserved"] != true || r["state"] != "DIRTY" {
		t.Error("phòng chưa dọn vẫn là đã đặt trước:", r)
	}
	if rooms["P301"]["reserved"] != false || rooms["P101"]["reserved"] != false {
		t.Error("đang có khách, hoặc chưa ai đặt, thì không phải đã đặt trước")
	}
	if p := obj(rooms["P202"]["stay"])["price"].(float64); p != 8_000_000 {
		t.Error("giá tháng này chưa tăng:", p)
	}
	if p := obj(rooms["P301"]["stay"])["price"].(float64); p != 700_000 {
		t.Error("ở quá ngày trả thì lấy giá đêm cuối:", p)
	}
	e.xlsx("/dashboard/export")

	e.login("letan", "OPERATOR")
	e.sql("DELETE FROM role_permissions WHERE permission_code = 'invoices:view' AND role_id = (SELECT id FROM roles WHERE code = 'OPERATOR')")
	e.login("letan", "OPERATOR")
	read()
	if s := obj(rooms["P202"]["stay"]); s["price"].(float64) != 0 || s["monthly_price"] != nil {
		t.Error("không có quyền xem tiền thì không thấy giá khách đang trả:", s)
	}
}

// Khách đến sớm: đổi ngày nhận, giữ giá các đêm cũ, thêm giá niêm yết cho đêm mới, rồi nhận phòng được.
func TestMoveCheckIn(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	today := day.Today()
	in := today.Add(2)
	id := e.book("P101", "SHORT_TERM", in, in.Add(2), map[string]any{"night_prices": map[string]any{string(in): 111_000, string(in.Add(1)): 222_000}})
	e.expect(400, "INVALID", "POST", path("/bookings/%d/check-in", id), map[string]any{"confirm": true})
	dates := path("/bookings/%d/dates", id)
	e.expect(400, "INVALID", "POST", dates, map[string]any{"check_in": in, "check_out": in.Add(2)})
	e.expect(400, "INVALID", "POST", dates, map[string]any{"check_in": in.Add(2), "check_out": in.Add(2)})

	other := e.book("P101", "SHORT_TERM", today, today.Add(1), nil)
	e.expect(409, "CONFLICT", "POST", dates, map[string]any{"check_in": today, "check_out": in.Add(2)})
	e.must("POST", path("/bookings/%d/cancel", other), map[string]any{"reason": "x", "confirm": true})

	e.must("POST", dates, map[string]any{"check_in": today, "check_out": in.Add(1)})
	b := e.booking(id)
	nights := b["nights"].([]any)
	list := scalar[int64](e, "SELECT price FROM booking_nights WHERE booking_id = $1 AND date = $2", id, today)
	if len(nights) != 3 || obj(nights[2])["price"].(float64) != 111_000 || list == 111_000 || list == 0 {
		t.Fatal("giá từng đêm sai:", nights)
	}
	sum := scalar[int64](e, "SELECT sum(price) FROM booking_nights WHERE booking_id = $1", id)
	inv := obj(obj(b["money"])["invoices"].([]any)[0])
	if inv["period_start"] != string(today) || inv["period_end"] != string(in.Add(1)) || inv["due_date"] != string(today) || int64(inv["total"].(float64)) != sum {
		t.Fatal("hóa đơn chưa theo ngày mới:", inv, sum)
	}
	if c := obj(b["changes"].([]any)[0]); c["type"] != "DATES" || !strings.Contains(c["new_value"].(string), today.VN()) {
		t.Fatal("lịch sử thay đổi sai:", c)
	}
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"confirm": true})
	e.expect(400, "INVALID", "POST", dates, map[string]any{"check_in": today.Add(-1), "check_out": in.Add(1)})
	if _, n := e.list("/audit?search=" + url.QueryEscape("Đổi ngày booking")); n != 1 {
		t.Fatal("nhật ký phải có một dòng đổi ngày, được", n)
	}
}

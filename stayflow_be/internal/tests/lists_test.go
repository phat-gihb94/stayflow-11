package tests

import (
	"fmt"
	"net/url"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func (e *env) list(url string) (items []any, total int) {
	e.Helper()
	v := e.must("GET", url, nil).(map[string]any)
	return v["items"].([]any), int(v["total"].(float64))
}

func TestPagingAndSearch(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	today := day.Today()
	for i := range 23 {
		e.must("POST", "/expenses", map[string]any{"category": "OTHER", "date": today, "amount": 1_000, "description": fmt.Sprintf("Mua bóng đèn %02d", i)})
	}
	e.must("POST", "/expenses", map[string]any{"category": "OTHER", "date": today, "amount": 50_000, "description": "Nước rửa tay"})
	q := fmt.Sprintf("from=%s&to=%s", today, today)

	items, total := e.list("/expenses?" + q + "&page=2&limit=10")
	if len(items) != 10 || total != 24 {
		t.Fatal("trang 2 phải có 10 dòng trong 24, được", len(items), total)
	}
	if items, total = e.list("/expenses?" + q + "&page=3&limit=10"); len(items) != 4 || total != 24 {
		t.Fatal("trang cuối sai:", len(items), total)
	}
	// Gõ không dấu, hoa thường, vẫn ra; tổng tiền tính trên mọi dòng khớp chứ không phải một trang.
	r := e.must("GET", "/expenses?"+q+"&limit=10&search=BONG+DEN", nil).(map[string]any)
	if r["total"].(float64) != 23 || r["totals"].([]any)[0].(map[string]any)["amount"].(float64) != 23_000 {
		t.Fatal("tìm không dấu sai:", r["total"], r["totals"])
	}
	for _, s := range []string{"%", "_", "100%", "khong co"} { // ký tự đặc biệt của LIKE phải được hiểu là chữ thường
		if _, n := e.list("/expenses?" + q + "&search=" + url.QueryEscape(s)); n != 0 {
			t.Errorf("tìm %q phải ra 0, được %d", s, n)
		}
	}

	book := e.must("GET", "/analytics/entries?"+q+"&limit=5&status=OUT&search=nuoc", nil).(map[string]any)
	if book["total"].(float64) != 1 || book["out"].(float64) != 50_000 || book["in"].(float64) != 0 {
		t.Fatal("lịch sử thu chi sai:", book)
	}

	// Danh sách ngắn: có page thì cắt trang, không có thì trả đủ cho ô chọn.
	all := len(e.must("GET", "/rooms", nil).([]any))
	if items, total = e.list("/rooms?page=2&limit=4"); len(items) != 4 || total != all {
		t.Fatal("phân trang phòng sai:", len(items), total)
	}
	if _, total = e.list("/rooms?page=1&search=tang+3"); total != 2 {
		t.Fatal("tầng 3 có 2 phòng, được", total)
	}
	if items, _ = e.list("/rooms?page=99"); len(items) != 0 {
		t.Fatal("trang quá xa phải rỗng")
	}
	for _, u := range []string{"/users?page=1", "/roles?page=1", "/services?page=1", "/products?page=1", "/audit", "/maintenances", "/lost-items", "/cleaning-logs", "/backups", "/utility-bills", "/declarations",
		"/booking-requests", "/bookings", "/guests", "/invoices", "/inventory/history", "/inventory/summary", "/price-events?page=1"} {
		e.list(u)
	}
	if _, total = e.list("/audit?search=Ghi+chi&limit=1"); total != 0 && total < 24 {
		t.Error("nhật ký tính tổng sai:", total)
	}

	in := map[string]any{"guest": map[string]any{"full_name": "Nguyễn Đức Ấn", "nationality": "VN", "id_type": "CCCD", "id_number": "001090000009", "phone": "0977000111"}}
	e.book("P301", "SHORT_TERM", today, today.Add(1), in)
	for _, u := range []string{"/guests?search=nguyen+duc+an", "/bookings?search=NGUYEN+DUC", "/invoices?search=duc+an", "/guests?search=0977000111"} {
		if _, n := e.list(u); n != 1 {
			t.Errorf("%s phải ra 1, được %d", u, n)
		}
	}
	e.login("nguoixem", "VIEWER")
	if _, n := e.list("/guests?search=0977000111"); n != 0 {
		t.Error("người xem không được dò số điện thoại của khách")
	}
	e.expect(400, "INVALID", "GET", "/declarations/print", nil)
	for _, r := range e.must("GET", "/declarations/print?"+q, nil).([]any) {
		if r.(map[string]any)["guest"].(map[string]any)["private"] != nil {
			t.Error("sổ khách in ra không được có giấy tờ khi người xem không có quyền")
		}
	}
}

func TestPriceEvent(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	from := day.Today().Add(10)
	p1, p2 := e.room("P101"), e.room("P202")
	e.sql("UPDATE rooms SET daily_price = 505000, weekend_price = 505000")
	booked := e.book("P101", "SHORT_TERM", from, from.Add(1), nil)
	e.must("POST", "/rates", map[string]any{"room_ids": []int64{p1}, "from": from.Add(1), "to": from.Add(1), "price": 700_000, "label": "Đặt tay"})
	body := map[string]any{"name": "Lễ hội pháo hoa", "from_date": from, "to_date": from.Add(1), "mode": "PERCENT", "value": 30, "room_ids": []int64{p1, p2}}

	r := e.must("POST", "/price-events/preview", body).(map[string]any)
	row := r["rooms"].([]any)[0].(map[string]any)
	if r["nights"].(float64) != 2 || row["new_min"].(float64) != 660_000 || row["replaced"].(float64) != 1 || row["booked"].(float64) != 1 {
		t.Fatal("xem trước sai:", r)
	}
	if scalar[int64](e, "SELECT count(*) FROM price_events") != 0 {
		t.Fatal("xem trước không được lưu gì")
	}
	e.must("POST", "/price-events", body)
	quote := func() float64 {
		return e.must("POST", "/bookings/quote", map[string]any{"room_id": p2, "type": "SHORT_TERM", "check_in": from, "check_out": from.Add(3)}).(map[string]any)["total"].(float64)
	}
	if n := quote(); n != 660_000*2+505_000 { // 505.000 × 1,3 = 656.500, làm tròn lên 660.000
		t.Fatal("giá đặt mới sai:", n)
	}
	if n := scalar[int64](e, fmt.Sprintf("SELECT sum(price)::bigint FROM booking_nights WHERE booking_id = %d", booked)); n != 505_000 {
		t.Fatal("đặt phòng cũ phải giữ giá cũ, được", n)
	}
	e.expect(400, "INVALID", "POST", "/price-events", body) // trùng ngày, trùng phòng

	id := scalar[int64](e, "SELECT id FROM price_events")
	body["mode"], body["value"], body["to_date"] = "AMOUNT", 100_000, from
	e.must("PUT", path("/price-events/%d", id), body)
	if n := quote(); n != 610_000+505_000*2 { // sửa ngắn lại thì đêm bỏ ra trở về giá thường
		t.Fatal("sửa sự kiện sai:", n)
	}
	for _, x := range e.must("GET", "/public/rooms", nil).([]any) {
		if x := x.(map[string]any); x["room_number"] == "P202" && len(x["events"].([]any)) != 1 {
			t.Fatal("trang công khai phải thấy giá sự kiện")
		}
	}
	e.must("DELETE", path("/price-events/%d", id), nil)
	if n := quote(); n != 505_000*3 {
		t.Fatal("bỏ sự kiện phải về giá thường, được", n)
	}
	e.login("nguoixem", "VIEWER")
	e.expect(403, "FORBIDDEN", "POST", "/price-events", body)
}

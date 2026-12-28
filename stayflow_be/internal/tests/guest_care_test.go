package tests

import (
	"fmt"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func items(v any) []map[string]any {
	var out []map[string]any
	for _, x := range v.(map[string]any)["items"].([]any) {
		out = append(out, x.(map[string]any))
	}
	return out
}

func foreigner(name, number string, expiry any) map[string]any {
	return map[string]any{"guest": map[string]any{"full_name": name, "nationality": "DE", "id_type": "PASSPORT", "id_number": number, "gender": "FEMALE", "date_of_birth": "1990-01-05", "phone": "0912345678", "residence_permit_type": "DL", "residence_permit_expiry": expiry}}
}

func TestPermits(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	late := e.book("P201", "SHORT_TERM", d, d.Add(10), foreigner("Anna Muller", "C01X1", d.Add(5)))
	e.book("P202", "SHORT_TERM", d.Add(3), d.Add(6), foreigner("Bea Muller", "C01X2", nil))

	// Trả phòng sau hạn tạm trú: báo một lần khi nhận phòng, xác nhận thì cho qua.
	if out := e.expect(409, "CONFIRM", "POST", path("/bookings/%d/check-in", late), map[string]any{}); !strings.Contains(fmt.Sprint(out), "trả phòng sau đó 5 ngày") {
		t.Error("nhận phòng phải báo vượt hạn tạm trú:", out)
	}
	e.must("POST", path("/bookings/%d/check-in", late), map[string]any{"confirm": true})
	e.expect(409, "CONFIRM", "POST", path("/bookings/%d/dates", late), map[string]any{"check_out": d.Add(12)})
	e.must("POST", path("/bookings/%d/dates", late), map[string]any{"check_out": d.Add(12), "confirm": true})
	e.must("POST", path("/bookings/%d/dates", late), map[string]any{"check_out": d.Add(9)}) // rút ngắn thì không hỏi

	all := items(e.must("GET", "/permits", nil))
	if len(all) != 2 || all[0]["full_name"] != "Anna Muller" || all[0]["level"] != "HIGH" || all[0]["remind"] != true || all[1]["level"] != "" {
		t.Fatal("danh sách hạn tạm trú sai:", all)
	}
	if missing := items(e.must("GET", "/permits?status=MISSING", nil)); len(missing) != 1 || missing[0]["full_name"] != "Bea Muller" {
		t.Error("lọc chưa ghi hạn sai:", missing)
	}
	count := func(want int) {
		t.Helper()
		if n := len(items(e.must("GET", "/permits?status=REMIND", nil))); n != want {
			t.Errorf("cần nhắc %d khách, được %d", want, n)
		}
		dash, _ := e.must("GET", "/dashboard", nil).(map[string]any)["permits"].([]any)
		if len(dash) != want {
			t.Errorf("Tổng quan cần %d khách, được %d", want, len(dash))
		}
	}
	count(1)
	id := int64(all[0]["id"].(float64))
	e.must("POST", path("/permits/%d/reminded", id), nil)
	count(0)
	e.must("PUT", "/config", e.config("notice.permit_days_3", "3", "5")) // đang ở mốc cuối: cùng mốc với ngày đã nhắc nên không nhắc lại
	count(0)
	e.sql("UPDATE booking_guests SET permit_reminded_at = now() - interval '2 days' WHERE id = $1", id) // hôm nhắc còn 7 ngày, nay đã sang mốc cuối
	count(1)
	e.sql("UPDATE guests SET residence_permit_expiry = $1 WHERE full_name = 'Anna Muller'", string(d.Add(6)))
	count(1)
	e.sql("UPDATE guests SET residence_permit_expiry = $1 WHERE full_name = 'Anna Muller'", string(d.Add(9))) // trả phòng đúng ngày hết hạn
	count(0)
	e.expect(404, "NOT_FOUND", "POST", "/permits/99999/reminded", nil)

	e.login("xem1", "VIEWER")
	e.expect(403, "FORBIDDEN", "GET", "/permits", nil)
	e.expect(403, "FORBIDDEN", "POST", path("/permits/%d/reminded", id), nil)
}

func TestVisitorsAndHistory(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	b := e.book("P201", "SHORT_TERM", d, d.Add(5), foreigner("Anna Muller", "C01X1", d.Add(60)))
	visit := map[string]any{"booking_id": b, "full_name": "Trần Khách", "id_type": "CCCD", "id_number": "034 099 009 984", "phone": "0900000001", "notes": "bạn học"}
	e.expect(400, "INVALID", "POST", "/visitors", visit) // khách chưa nhận phòng
	e.must("POST", path("/bookings/%d/check-in", b), map[string]any{"confirm": true})
	bad := map[string]any{"booking_id": b, "full_name": "X", "id_type": "CCCD", "id_number": "123"}
	e.expect(400, "INVALID", "POST", "/visitors", bad)
	first := int64(e.must("POST", "/visitors", visit).(float64))
	if s := scalar[string](e, "SELECT encode(id_number_enc, 'escape') FROM visitors"); strings.Contains(s, "034099009984") {
		t.Error("số giấy tờ người đến thăm chưa được mã hóa")
	}
	if s := scalar[string](e, "SELECT string_agg(summary, ' ') FROM audit_logs"); strings.Contains(s, "034099009984") || strings.Contains(s, "0900000001") {
		t.Error("nhật ký lộ số giấy tờ hoặc số điện thoại")
	}
	e.must("POST", path("/visitors/%d/left", first), nil)
	e.expect(400, "INVALID", "POST", path("/visitors/%d/left", first), nil)
	e.must("POST", "/visitors", visit)
	for q, want := range map[string]int{"": 2, "?status=INSIDE": 1, "?status=LEFT": 1, "?search=034099009984": 2, "?search=tran%20khach": 2, "?search=P201": 2, "?search=034099": 0} {
		if n := len(items(e.must("GET", "/visitors"+q, nil))); n != want {
			t.Errorf("/visitors%s: %d dòng, cần %d", q, n, want)
		}
	}
	known := e.must("GET", "/visitors/known", nil).([]any)
	if len(known) != 1 || known[0].(map[string]any)["id_number"] != "034099009984" {
		t.Error("người từng đến phải gộp một dòng:", known)
	}

	// Chuyển phòng giữa kỳ: hai dòng, nối nhau đúng giờ chuyển.
	e.sql("UPDATE booking_guests SET arrived_at = arrived_at - interval '3 days'")
	e.sql("UPDATE bookings SET actual_check_in_at = actual_check_in_at - interval '3 days' WHERE id = $1", b)
	target := scalar[int64](e, "SELECT id FROM rooms WHERE room_number = 'P202'")
	e.must("POST", path("/bookings/%d/move", b), map[string]any{"room_id": target})
	rows := items(e.must("GET", "/stay-history?who=GUEST", nil))
	if len(rows) != 2 || rows[0]["room_number"] != "P202" || rows[0]["to_at"] != nil || rows[1]["room_number"] != "P201" || rows[1]["to_at"] != rows[0]["from_at"] || rows[1]["nights"] != float64(3) {
		t.Fatal("lịch sử chuyển phòng sai:", rows)
	}
	for q, want := range map[string]int{"": 4, "?room=P201": 3, "?room=P202": 1, "?now=true": 2, "?now=true&who=GUEST": 1, "?search=C01X1": 2, "?search=034099009984": 2, "?month=2020-01-01": 0,
		"?month=" + string(d.MonthStart()): 4} {
		if n := len(items(e.must("GET", "/stay-history"+q, nil))); n != want {
			t.Errorf("/stay-history%s: %d dòng, cần %d", q, n, want)
		}
	}
	if now := items(e.must("GET", "/stay-history?now=true", nil)); now[0]["kind"] != "GUEST" && now[0]["room_number"] == now[1]["room_number"] {
		t.Error("cùng phòng thì khách thuê phải đứng trên người đến thăm:", now)
	}
	book := e.xlsx("/stay-history/export")
	if got := strings.Join(book.GetSheetList(), ","); !strings.Contains(got, "Khách ở") || !strings.Contains(got, "Người đến thăm") {
		t.Error("file lịch sử thiếu trang:", got)
	}
	e.xlsx("/visitors/export")

	// Trả phòng thì người đến thăm còn lại cũng được ghi giờ ra.
	e.must("POST", path("/bookings/%d/check-out", b), map[string]any{"confirm": true})
	if n := scalar[int64](e, "SELECT count(*) FROM visitors WHERE left_at IS NULL"); n != 0 {
		t.Error("trả phòng xong vẫn còn người đến thăm chưa ghi giờ ra:", n)
	}
	if n := len(items(e.must("GET", "/stay-history?now=true", nil))); n != 0 {
		t.Error("trả phòng rồi mà vẫn hiện đang ở:", n)
	}

	e.login("xem1", "VIEWER")
	e.expect(403, "FORBIDDEN", "GET", "/visitors", nil)
	e.expect(403, "FORBIDDEN", "GET", "/visitors/known", nil)
	e.expect(403, "FORBIDDEN", "GET", "/stay-history/export", nil)
	seen := items(e.must("GET", "/stay-history", nil))
	if len(seen) != 2 {
		t.Fatal("người xem chỉ thấy khách thuê:", seen)
	}
	for _, r := range seen {
		if r["id_number"] != "" || r["kind"] != "GUEST" {
			t.Error("người xem thấy số giấy tờ hoặc người đến thăm:", r)
		}
	}
	if n := len(items(e.must("GET", "/stay-history?search=C01X1", nil))); n != 0 {
		t.Error("người xem dò được số giấy tờ qua ô tìm")
	}
	if n := len(items(e.must("GET", "/stay-history?who=VISITOR", nil))); n != 0 {
		t.Error("người xem lọc ra được người đến thăm")
	}
}

func TestDataRequests(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	b := e.book("P201", "SHORT_TERM", d, d.Add(2), foreigner("Anna Muller", "C01X1", d.Add(60)))
	guest := scalar[int64](e, "SELECT primary_guest_id FROM bookings WHERE id = $1", b)
	e.expect(400, "INVALID", "POST", "/data-requests", map[string]any{"kind": "VIEW", "received_date": d})
	e.expect(400, "INVALID", "POST", "/data-requests", map[string]any{"person_name": "A", "kind": "VIEW", "received_date": d.Add(1)})
	e.expect(400, "INVALID", "POST", "/data-requests", map[string]any{"person_name": "A", "kind": "BAY", "received_date": d})
	e.must("POST", "/data-requests", map[string]any{"guest_id": guest, "kind": "DELETE", "received_date": d, "note": "xóa ảnh"})
	e.must("POST", "/data-requests", map[string]any{"person_name": "Người Cũ", "contact": "zalo", "kind": "VIEW", "received_date": d.Add(-11)})

	open := items(e.must("GET", "/data-requests", nil))
	if len(open) != 2 || open[0]["person_name"] != "Người Cũ" || open[0]["late"] != true || open[1]["contact"] != "0912345678" || open[1]["final_due"] != string(d.Add(20)) || open[1]["late"] != false {
		t.Fatal("sổ yêu cầu sai:", open)
	}
	if n := len(e.must("GET", "/dashboard", nil).(map[string]any)["data_requests"].([]any)); n != 2 {
		t.Error("Tổng quan phải nhắc 2 yêu cầu, được", n)
	}
	old, mine := path("/data-requests/%d", int64(open[0]["id"].(float64))), path("/data-requests/%d", int64(open[1]["id"].(float64)))
	e.expect(400, "INVALID", "POST", old, map[string]any{"version": 1, "step": "EXTEND"}) // quá hạn thì không gia hạn được
	e.must("POST", mine, map[string]any{"version": 1, "step": "ACK"})
	e.expect(409, "STALE", "POST", mine, map[string]any{"version": 1, "step": "EXTEND"})
	e.must("POST", mine, map[string]any{"version": 2, "step": "EXTEND"})
	e.expect(400, "INVALID", "POST", mine, map[string]any{"version": 3, "step": "EXTEND"})
	if r := items(e.must("GET", "/data-requests", nil))[1]; r["final_due"] != string(d.Add(40)) || r["step_due"] != r["final_due"] {
		t.Error("gia hạn sai:", r)
	}
	e.expect(400, "INVALID", "POST", mine, map[string]any{"version": 3, "step": "DONE", "result": " "})
	e.must("POST", mine, map[string]any{"version": 3, "step": "DONE", "result": "Đã xóa ảnh"})
	e.expect(409, "STALE", "POST", mine, map[string]any{"version": 4, "step": "DONE", "result": "lần nữa"})
	if done := items(e.must("GET", "/data-requests?status=DONE", nil)); len(done) != 1 || done[0]["result"] != "Đã xóa ảnh" || done[0]["done_by"] == "" {
		t.Error("mục đã xong sai:", done)
	}
	if n := e.must("GET", "/data-requests/notice", nil).(map[string]any); n["name"] == "" || n["keep_months"].(float64) < 1 {
		t.Error("thông báo thiếu tên nhà hoặc số tháng:", n)
	}
	e.login("xem1", "VIEWER")
	e.expect(403, "FORBIDDEN", "GET", "/data-requests", nil)
	e.expect(403, "FORBIDDEN", "POST", old, map[string]any{"version": 1, "step": "ACK"})
}

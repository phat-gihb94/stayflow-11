package tests

import (
	"fmt"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func asset(name string, quantity, price int, more ...any) map[string]any {
	a := map[string]any{"name": name, "name_en": "", "quantity": quantity, "condition": "GOOD", "price": price, "note": ""}
	for i := 0; i+1 < len(more); i += 2 {
		a[more[i].(string)] = more[i+1]
	}
	return a
}

// assets trả về phiên bản và danh sách của phòng, dạng "tên số lượng giá tình trạng".
func (e *env) assets(room string) (version any, items []any, text string) {
	e.Helper()
	d := obj(e.must("GET", path("/rooms/%d/assets", e.room(room)), nil))
	var out []string
	for _, x := range d["items"].([]any) {
		a := obj(x)
		out = append(out, fmt.Sprintf("%v %v %.0f %v", a["name"], a["quantity"], a["price"], a["condition"]))
	}
	return d["version"], d["items"].([]any), strings.Join(out, ", ")
}

func (e *env) saveAssets(room string, items ...any) {
	e.Helper()
	version, _, _ := e.assets(room)
	e.must("PUT", path("/rooms/%d/assets", e.room(room)), map[string]any{"version": version, "items": items})
}

type handed struct {
	data  map[string]any
	ids   map[string]any
	issue []any
	text  string
}

// handover là bản bàn giao của booking, dạng "phòng tên số lượng tình trạng".
func (e *env) handover(id int64) handed {
	e.Helper()
	h := handed{data: obj(e.must("GET", path("/bookings/%d/assets", id), nil)), ids: map[string]any{}}
	var out []string
	for _, x := range h.data["items"].([]any) {
		a := obj(x)
		h.ids[a["name"].(string)] = a["id"]
		out = append(out, fmt.Sprintf("%v %v %v %v", a["room_number"], a["name"], a["quantity"], a["condition"]))
		for _, i := range a["issues"].([]any) {
			h.issue = append(h.issue, obj(i)["id"])
		}
	}
	h.text = strings.Join(out, ", ")
	return h
}

func (e *env) check(id int64, issues ...any) {
	e.Helper()
	e.must("POST", path("/bookings/%d/assets/check", id), map[string]any{"version": e.handover(id).data["version"], "issues": issues})
}

func (e *env) total(id int64) string {
	return scalar[string](e, "SELECT total || ' ' || paid || ' ' || status FROM invoices WHERE booking_id = $1 ORDER BY id DESC LIMIT 1", id)
}

func TestRoomAssets(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	url := path("/rooms/%d/assets", e.room("P201"))
	e.saveAssets("P201", asset("Ấm siêu tốc", 1, 350_000), asset("  Ly   thủy tinh ", 4, 20_000), asset("Tivi", 1, 0))
	version, items, text := e.assets("P201")
	if text != "Ấm siêu tốc 1 350000 GOOD, Ly thủy tinh 4 20000 GOOD, Tivi 1 0 GOOD" {
		t.Fatal(text)
	}
	bad := func(code string, status int, version any, list ...any) {
		t.Helper()
		e.expect(status, code, "PUT", url, map[string]any{"version": version, "items": list})
	}
	bad("INVALID", 400, version, asset("Ly", 1, 0), asset(" LY ", 2, 0)) // trùng tên
	bad("INVALID", 400, version, asset("Ly", 0, 0))
	bad("INVALID", 400, version, asset("Ly", 1, -1))
	bad("INVALID", 400, version, asset("   ", 1, 0))
	bad("STALE", 409, 1, asset("Ly", 1, 0)) // người khác vừa sửa
	e.saveAssets("P202", asset("Sofa", 1, 5_000_000))
	_, other, _ := e.assets("P202")
	bad("STALE", 409, version, asset("Sofa", 1, 0, "id", obj(other[0])["id"])) // món của phòng khác
	// Sửa một món, bỏ một món, đổi thứ tự.
	e.saveAssets("P201", asset("Tivi", 1, 4_000_000, "id", obj(items[2])["id"], "condition", "FAULTY", "note", "sọc màn hình"), asset("Ấm siêu tốc", 2, 350_000, "id", obj(items[0])["id"]))
	if _, now, text := e.assets("P201"); text != "Tivi 1 4000000 FAULTY, Ấm siêu tốc 2 350000 GOOD" || obj(now[0])["id"] != obj(items[2])["id"] {
		t.Fatal(text)
	}
	// Chép: chỉ thêm món thiếu; chọn sửa thì đổi số lượng, giá của món trùng tên nhưng giữ tình trạng.
	e.saveAssets("P202", asset("tivi", 3, 15_000, "condition", "WORN"), asset("Sofa", 1, 5_000_000))
	copyTo := func(update bool, rooms ...string) map[string]any {
		t.Helper()
		ids := []int64{}
		for _, r := range rooms {
			ids = append(ids, e.room(r))
		}
		return obj(e.must("POST", url+"/copy", map[string]any{"room_ids": ids, "update": update}))
	}
	if r := copyTo(false, "P202", "P301", "P201"); r["rooms"] != 2.0 || r["added"] != 3.0 || r["updated"] != 0.0 {
		t.Fatal(r)
	}
	if _, _, text := e.assets("P202"); text != "tivi 3 15000 WORN, Sofa 1 5000000 GOOD, Ấm siêu tốc 2 350000 GOOD" {
		t.Fatal(text)
	}
	if _, now, text := e.assets("P301"); text != "Tivi 1 4000000 GOOD, Ấm siêu tốc 2 350000 GOOD" || obj(now[0])["note"] != "" {
		t.Fatal("lỗi và ghi chú của phòng gốc không được mang theo:", text)
	}
	if copyTo(true, "P202")["updated"] != 1.0 {
		t.Fatal("phải sửa đúng một món")
	}
	if _, _, text := e.assets("P202"); !strings.HasPrefix(text, "tivi 1 4000000 WORN, Sofa") {
		t.Fatal(text)
	}
	e.expect(400, "INVALID", "POST", url+"/copy", map[string]any{"room_ids": []int64{e.room("P201")}})
	e.expect(400, "INVALID", "POST", path("/rooms/%d/assets/copy", e.room("P101")), map[string]any{"room_ids": []int64{e.room("P201")}})
	e.login("nguoixem", "VIEWER")
	e.assets("P201")
	e.expect(403, "FORBIDDEN", "PUT", url, map[string]any{"version": 1, "items": []any{}})
	e.expect(403, "FORBIDDEN", "POST", url+"/copy", map[string]any{"room_ids": []int64{e.room("P202")}})
}

// Khách theo đêm: phòng 1.000.000, đền ly 2 cái 40.000 và ấm 300.000 thì hóa đơn thành 1.340.000.
func TestAssetsShortStay(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	e.saveAssets("P301", asset("Ấm siêu tốc", 1, 350_000, "name_en", "Electric kettle"), asset("Ly", 4, 20_000), asset("Tivi", 1, 0))
	id := e.book("P301", "SHORT_TERM", d, d.Add(2), map[string]any{"night_prices": map[day.Day]int64{d: 500_000, d.Add(1): 500_000}})
	if h := e.handover(id); h.data["draft"] != true || h.text != "P301 Ấm siêu tốc 1 GOOD, P301 Ly 4 GOOD, P301 Tivi 1 GOOD" {
		t.Fatal("chưa nhận phòng thì xem trước theo phòng:", h.text)
	}
	checkURL := path("/bookings/%d/assets/check", id)
	e.expect(400, "INVALID", "POST", checkURL, map[string]any{"version": 1, "issues": []any{}})
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"confirm": true})
	// Sửa danh sách của phòng sau khi bàn giao thì biên bản không đổi.
	_, items, _ := e.assets("P301")
	e.saveAssets("P301", asset("Ấm điện", 1, 1, "id", obj(items[0])["id"]), asset("Ly", 9, 20_000, "id", obj(items[1])["id"]))
	h := e.handover(id)
	if h.data["draft"] != false || h.data["unchecked"] != true || h.text != "P301 Ấm siêu tốc 1 GOOD, P301 Ly 4 GOOD, P301 Tivi 1 GOOD" {
		t.Fatal(h.text)
	}
	e.must("POST", path("/bookings/%d/assets/refresh", id), nil)
	if h = e.handover(id); h.text != "P301 Ấm điện 1 GOOD, P301 Ly 9 GOOD" {
		t.Fatal("lấy lại danh sách:", h.text)
	}
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": 1_000_000, "method": "CASH", "direction": "IN", "date": d})
	// Trả đủ tiền nhưng chưa kiểm tra tài sản thì vẫn hỏi lại.
	if out := e.expect(409, "CONFIRM", "POST", path("/bookings/%d/check-out", id), map[string]any{}); !strings.Contains(fmt.Sprint(out), "Chưa kiểm tra tài sản") {
		t.Fatal(out)
	}
	issue := func(name, kind string, quantity, amount int) map[string]any {
		return map[string]any{"id": h.ids[name], "kind": kind, "quantity": quantity, "amount": amount, "note": "góc bếp"}
	}
	// Quá số lượng thì không ghi gì cả, kể cả món đứng trước.
	body := map[string]any{"version": h.data["version"], "issues": []any{issue("Ly", "LOST", 2, 40_000), issue("Ấm điện", "DAMAGED", 2, 1)}}
	e.expect(400, "INVALID", "POST", checkURL, body)
	if got := e.total(id) + fmt.Sprint(scalar[int](e, "SELECT count(*) FROM maintenances")); got != "1000000 1000000 PAID0" {
		t.Fatal("lỗi giữa chừng mà vẫn ghi:", got)
	}
	body["issues"] = []any{issue("Ly", "LOST", 2, 40_000), issue("Ấm điện", "DAMAGED", 1, 300_000), issue("Ly", "DAMAGED", 1, 0)}
	e.must("POST", checkURL, body)
	e.expect(409, "STALE", "POST", checkURL, body) // bấm hai lần
	if got := e.total(id); got != "1340000 1000000 PARTIAL" {
		t.Fatal("tiền bồi thường:", got)
	}
	if got := scalar[string](e, "SELECT string_agg(description || '=' || amount, ', ' ORDER BY id) FROM invoice_items WHERE invoice_id = $1 AND type = 'DAMAGE'", inv); got != "Bồi thường mất: Ly × 2=40000, Bồi thường hỏng: Ấm điện=300000" {
		t.Fatal(got)
	}
	list := e.must("GET", "/maintenances?status=PENDING", nil)
	if n := scalar[int](e, "SELECT count(*) FROM maintenances WHERE status = 'PENDING' AND description LIKE '%góc bếp%'"); n != 3 || !strings.Contains(fmt.Sprint(list), "Mất 2 cái, cần mua bù") || !strings.Contains(fmt.Sprint(list), fmt.Sprintf("booking_id:%d", id)) {
		t.Fatal("việc bảo trì:", n, list)
	}
	e.expect(400, "INVALID", "POST", path("/bookings/%d/assets/refresh", id), nil) // đã ghi món hỏng
	// Bỏ món ghi nhầm: hóa đơn có thêm dòng trừ lại, việc bảo trì chưa làm thì xóa.
	h = e.handover(id)
	kettle := scalar[int64](e, "SELECT id FROM asset_issues WHERE kind = 'DAMAGED' AND charge_id IS NOT NULL")
	e.must("DELETE", path("/asset-issues/%d", kettle), nil)
	e.expect(404, "NOT_FOUND", "DELETE", path("/asset-issues/%d", kettle), nil)
	if got := e.total(id) + fmt.Sprint(scalar[int](e, "SELECT count(*) FROM invoice_items WHERE invoice_id = $1 AND type = 'DAMAGE'", inv), scalar[int](e, "SELECT count(*) FROM maintenances")); got != "1040000 1000000 PARTIAL3 2" {
		t.Fatal("bỏ món:", got)
	}
	// Khách đã trả đủ thì phải hoàn tiền trước khi bỏ.
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": 40_000, "method": "CASH", "direction": "IN", "date": d})
	glass := scalar[int64](e, "SELECT id FROM asset_issues WHERE kind = 'LOST'")
	e.expect(400, "INVALID", "DELETE", path("/asset-issues/%d", glass), nil)
	e.must("POST", path("/bookings/%d/check-out", id), map[string]any{}) // vừa kiểm tra xong, không hỏi nữa
	// Phát hiện muộn sau khi trả phòng: cộng vào hóa đơn cũ.
	h = e.handover(id)
	e.check(id, issue("Ấm điện", "LOST", 1, 100_000))
	if got := e.total(id); got != "1140000 1040000 PARTIAL" {
		t.Fatal("ghi sau khi trả phòng:", got)
	}
	// Khách sau không nhận món đang mất, và biết món nào đang hỏng.
	e.sql("UPDATE rooms SET clean_status = 'CLEAN'")
	next := e.book("P301", "SHORT_TERM", d, d.Add(1), nil)
	e.must("POST", path("/bookings/%d/check-in", next), map[string]any{"confirm": true})
	if h := e.handover(next); h.text != "P301 Ly 7 FAULTY" || !strings.Contains(fmt.Sprint(h.data), "1 cái đang hỏng, chờ sửa / 1 awaiting repair") {
		t.Fatal("khách sau nhận:", h.text)
	}
	// Mua bù, sửa xong thì đủ lại. Việc bảo trì tự báo không ảnh hưởng danh sách.
	e.must("POST", "/maintenances", map[string]any{"room_id": e.room("P301"), "equipment": "Ly"})
	for i := range scalar[int64](e, "SELECT count(*) FROM asset_issues") {
		e.must("POST", path("/maintenances/%d/finish", scalar[int64](e, "SELECT maintenance_id FROM asset_issues ORDER BY id OFFSET $1 LIMIT 1", i)), map[string]any{"date": d})
	}
	e.must("POST", path("/bookings/%d/assets/refresh", next), nil)
	if h := e.handover(next); h.text != "P301 Ấm điện 1 GOOD, P301 Ly 9 GOOD" {
		t.Fatal("sửa xong phải đủ lại:", h.text)
	}
	// Kiểm tra đã hai ngày thì coi như chưa kiểm tra.
	e.check(next)
	if e.handover(next).data["unchecked"] != false {
		t.Fatal("vừa kiểm tra xong")
	}
	e.sql("UPDATE bookings SET assets_checked_at = now() - interval '49 hours' WHERE id = $1", next)
	r := obj(e.must("POST", path("/bookings/%d/check-out", next), map[string]any{"dry_run": true}))
	if r["assets_unchecked"] != true {
		t.Fatal(r)
	}
	e.must("POST", path("/bookings/%d/check-out", next), map[string]any{"confirm": true})
	if n := scalar[int](e, "SELECT count(*) FROM audit_logs WHERE action = 'CHECK_OUT' AND summary LIKE '%chưa kiểm tra tài sản'"); n != 1 {
		t.Fatal("nhật ký phải ghi là chưa kiểm tra")
	}
	e.login("nguoixem", "VIEWER")
	e.handover(id)
	e.expect(403, "FORBIDDEN", "POST", checkURL, map[string]any{"version": 1})
	e.expect(403, "FORBIDDEN", "DELETE", path("/asset-issues/%d", glass), nil)
	e.expect(403, "FORBIDDEN", "POST", path("/bookings/%d/assets/refresh", id), nil)
}

// Khách theo tháng: chuyển phòng giữ cả hai danh sách, tiền đền chờ rồi vào phiếu cuối.
func TestAssetsLongStay(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	e.saveAssets("P201", asset("Ghế", 2, 500_000))
	e.saveAssets("P301", asset("Bàn", 1, 900_000))
	id := e.book("P201", "LONG_TERM", d, d.AddMonths(3), map[string]any{"monthly_price": 8_000_000, "deposit_required": 8_000_000})
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"confirm": true, "electric": 100, "water": 10, "deposit": map[string]any{"amount": 8_000_000, "method": "TRANSFER"}})
	h := e.handover(id)
	e.check(id, map[string]any{"id": h.ids["Ghế"], "kind": "DAMAGED", "quantity": 1, "amount": 500_000})
	first := e.total(id)
	e.must("POST", path("/bookings/%d/move", id), map[string]any{"room_id": e.room("P301"), "old_electric": 100, "old_water": 10, "new_electric": 5, "new_water": 5})
	if h = e.handover(id); h.text != "P201 Ghế 2 GOOD, P301 Bàn 1 GOOD" || h.data["unchecked"] != true {
		t.Fatal("chuyển phòng phải giữ cả hai danh sách và cần kiểm tra lại:", h.text)
	}
	charge := func() int64 {
		return scalar[int64](e, "SELECT COALESCE(sum(unit_price), 0)::bigint FROM booking_charges WHERE booking_id = $1 AND invoice_id IS NULL", id)
	}
	if e.total(id) != first || charge() != 500_000 {
		t.Fatal("tiền đền của khách theo tháng phải chờ phiếu sau")
	}
	e.must("DELETE", path("/asset-issues/%d", scalar[int64](e, "SELECT id FROM asset_issues")), nil)
	if charge() != 0 || scalar[int](e, "SELECT count(*) FROM maintenances") != 0 {
		t.Fatal("bỏ món thì khoản đang chờ phải mất theo")
	}
	e.check(id, map[string]any{"id": h.ids["Bàn"], "kind": "LOST", "quantity": 1, "amount": 700_000})
	out := map[string]any{"electric": 5, "water": 5, "apply_deposit": true, "refund_deposit": true, "refund_method": "TRANSFER", "confirm": true}
	r := obj(e.must("POST", path("/bookings/%d/check-out", id), out))
	if !strings.Contains(fmt.Sprint(r["items"]), "Bồi thường mất: Bàn") || r["assets_unchecked"] != false {
		t.Fatal(r)
	}
	// Sau khi trả phòng mới thấy ghế hỏng: cộng vào phiếu cuối và khách còn nợ đúng số đó.
	e.check(id, map[string]any{"id": h.ids["Ghế"], "kind": "DAMAGED", "quantity": 2, "amount": 250_000})
	if got := scalar[int64](e, "SELECT sum(total - paid)::bigint FROM invoices WHERE booking_id = $1 AND status <> 'VOID'", id); got != 250_000 || charge() != 0 {
		t.Fatal("ghi muộn của khách theo tháng:", got)
	}
}

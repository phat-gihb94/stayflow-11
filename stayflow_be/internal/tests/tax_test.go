package tests

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// stay ghi thẳng một lượt ở đã khép lại, để ngày cố định không phụ thuộc hôm nay.
func (e *env) stay(code, room, kind, status, source string, in, out day.Day) {
	_ = e.room(room) // phòng không có thì dừng ngay, thay vì lặng lẽ không ghi gì
	e.Helper()
	e.sql(`INSERT INTO guests (full_name, nationality) VALUES ($1, 'KR')`, "Khách "+code)
	e.sql(`INSERT INTO bookings (code, room_id, primary_guest_id, type, status, source, check_in, check_out, monthly_price, actual_check_in_at, actual_check_out_at)
		SELECT $1, r.id, (SELECT max(id) FROM guests), $3, $4, $5, $6, $7, CASE $3 WHEN 'LONG_TERM' THEN 8500000 END, ($6::date + time '14:00') AT TIME ZONE 'Asia/Ho_Chi_Minh', CASE $4 WHEN 'CHECKED_OUT' THEN ($7::date + time '11:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' END
		FROM rooms r WHERE room_number = $2`, code, room, kind, status, source, in, out)
}

type line struct {
	kind, text string
	amount     int64
	goods      bool
}

func (e *env) bill(code, number string, from, to day.Day, lines ...line) {
	e.Helper()
	var total int64
	for _, l := range lines {
		total += l.amount
	}
	e.sql(`INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date) SELECT $2, id, CASE type WHEN 'LONG_TERM' THEN 'MONTHLY' ELSE 'STAY' END, 'x', $3, $4, $5, $4 FROM bookings WHERE code = $1`, code, number, from, to, total)
	for _, l := range lines {
		e.sql(`INSERT INTO invoice_items (invoice_id, type, description, unit_price, amount, goods) SELECT id, $2, $3, $4, $4, $5 FROM invoices WHERE number = $1`, number, l.kind, l.text, l.amount, l.goods)
	}
}

func (e *env) paid(code, number, how string, amount int64, date day.Day) {
	e.Helper()
	e.sql(`INSERT INTO payments (booking_id, invoice_id, direction, amount, method, paid_date) SELECT b.id, i.id, 'IN', $3, $4, $5 FROM bookings b JOIN invoices i ON i.booking_id = b.id WHERE b.code = $1 AND i.number = $2`, code, number, amount, how, date)
}

func (e *env) taxForm(period string) map[string]any {
	e.Helper()
	return obj(e.must("GET", "/tax-form?year=2026&period="+period, nil))
}

// profile là thông tin mẫu, không phải của ai.
func (e *env) profile(change map[string]any) {
	e.Helper()
	in := map[string]any{"tax_code": "0123456789", "name": "Hộ Mẫu", "address": "9 Đường Thử", "ward_code": "10101001", "ward_name": "Phường Mẫu", "province_code": "101", "province_name": "Thành phố Mẫu",
		"office_code": "10100", "office_name": "Thuế Thành phố Mẫu", "place_code": "00001", "place_name": "Nhà Mẫu", "start_date": "2026-07-01", "long_term_as": "SEPARATE", "version": scalar[int](e, "SELECT version FROM tax_profile")}
	for k, v := range change {
		in[k] = v
	}
	e.must("PUT", "/tax-profile", in)
}

func (e *env) xml(path string) string {
	e.Helper()
	req := httptest.NewRequest("GET", "/api/v1"+path, nil)
	req.RemoteAddr = e.ip + ":1234"
	req.Header.Set("Cookie", "stayflow_session="+e.cookie)
	req.Header.Set(middleware.CSRFHeader, "1")
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, req)
	if w.Code != http.StatusOK || !strings.HasPrefix(w.Header().Get("Content-Type"), "application/xml") {
		e.Fatal("không tải được XML:", w.Code, w.Body.String())
	}
	return w.Body.String()
}

func TestTaxForm(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	// Ba đêm 500.000, bia 60.000, giảm 100.000: tính vào ngày trả phòng, dù chưa thu đồng nào.
	e.stay("N1", "P201", "SHORT_TERM", "CHECKED_OUT", "DIRECT", "2026-08-12", "2026-08-15")
	e.bill("N1", "HD1", "2026-08-12", "2026-08-15", line{"ROOM", "Tiền phòng", 1_500_000, false}, line{"EXTRA", "Bia", 60_000, true}, line{"DISCOUNT", "Giảm giá", -100_000, false})
	a := e.taxForm("H2")
	e.num(a["app"], "lodging", 1_400_000)
	e.num(a["app"], "goods", 60_000)
	e.num(e.taxForm("H1")["app"], "lodging", 0)
	e.num(e.taxForm("H1")["rest"], "lodging", 1_400_000)

	// Agoda thu hộ 1 triệu, khách trả thêm tại nhà 500.000.
	e.stay("N2", "P202", "SHORT_TERM", "CHECKED_OUT", "AGODA", "2026-09-01", "2026-09-03")
	e.bill("N2", "HD2", "2026-09-01", "2026-09-03", line{"ROOM", "Tiền phòng", 1_500_000, false})
	e.paid("N2", "HD2", "OTA", 1_000_000, "2026-09-20")
	// Hủy mà giữ lại 500.000: tính vào ngày hủy, không phải ngày đặt cọc.
	e.stay("N3", "P302", "SHORT_TERM", "CANCELLED", "DIRECT", "2026-07-20", "2026-07-22")
	e.sql("UPDATE bookings SET cancelled_on = '2026-07-10' WHERE code = 'N3'")
	e.bill("N3", "HD3", "2026-07-20", "2026-07-22")
	e.paid("N3", "HD3", "TRANSFER", 500_000, "2026-06-01")
	e.sql("UPDATE invoices SET status = 'VOID', void_reason = 'hủy' WHERE number = 'HD3'")
	a = e.taxForm("H2")
	for k, want := range map[string]float64{"lodging": 1_900_000, "goods": 60_000, "platform_self": 500_000, "platform_paid": 1_000_000, "rental": 0} {
		e.num(a["app"], k, want)
	}
	if s := fmt.Sprint(a["rows"]); !strings.Contains(s, "Tiền giữ lại khi hủy phòng") || !strings.Contains(s, "2026-07-10") {
		t.Error("thiếu khoản giữ lại khi hủy:", s)
	}

	// Thuê tháng: chưa lập phiếu thì báo thiếu; tiền cọc không phải doanh thu.
	e.stay("N4", "P301", "LONG_TERM", "CHECKED_OUT", "DIRECT", "2026-10-05", "2026-12-01")
	e.sql(`INSERT INTO deposit_entries (booking_id, type, amount, date, method) SELECT id, 'RECEIVED', 8500000, '2026-10-05', 'CASH' FROM bookings WHERE code = 'N4'`)
	if s := fmt.Sprint(e.taxForm("H2")["missing"]); !strings.Contains(s, "P301, Khách N4: chưa lập phiếu tháng 10/2026, 11/2026") {
		t.Error("thiếu nhắc lập phiếu:", s)
	}
	// Phiếu cuối gồm luôn tiền phòng tháng 10 bị sót: mỗi tháng vẫn về đúng tháng của nó.
	e.bill("N4", "HD4", "2026-11-01", "2026-12-01", line{"ROOM", "Tiền phòng tháng 10/2026", 7_000_000, false}, line{"ROOM", "Tiền phòng tháng 11/2026", 8_500_000, false}, line{"ELECTRIC", "Tiền điện", 100_000, false}, line{"SERVICE", "Giặt ủi", 50_000, false})
	a = e.taxForm("H2")
	e.num(a["app"], "rental", 15_600_000)
	e.num(a["app"], "lodging", 1_950_000)
	e.num(a, "utilities", 100_000)
	if s := fmt.Sprint(a["rows"]); len(a["missing"].([]any)) != 0 || !strings.Contains(s, "date:2026-10-05") || !strings.Contains(s, "date:2026-11-01") {
		t.Error("chia tháng thuê sai:", a["missing"], s)
	}
	e.profile(map[string]any{"long_term_as": "LODGING"})
	if b := e.taxForm("H2"); b["kind"] != "MERGED" {
		t.Error("chọn gộp chung thì phải mở bản gộp:", b["kind"])
	} else {
		e.num(b["app"], "lodging", 1_950_000) // số nhập tay vẫn tách hai loại
		e.num(b["figures"], "lodging", 17_550_000)
		e.num(b["figures"], "rental", 0)
	}
	e.profile(nil)
	e.twoVersions()

	// Sổ S1a cùng kỳ phải khớp với tờ khai cộng phần cho thuê, và không có tên khách.
	rows, _ := e.xlsx("/tax-book/export?form=S1A&from=2026-07-01&to=2026-12-31").GetRows("S1a-HKD")
	if s := fmt.Sprint(rows); !strings.Contains(s, "Tổng cộng 19,110,000") || strings.Contains(s, "Khách N") {
		t.Error("sổ S1a lệch với tờ khai:", s)
	}
	section := a["section"].(map[string]any)
	if section["c13"].([]any)[0] != float64(3_510_000) || section["c19"].([]any)[0] != float64(15_600_000) {
		t.Error("mục A sai:", section)
	}
	// S2a tách hàng hóa thành nhóm riêng.
	rows, _ = e.xlsx("/tax-book/export?form=S2A&from=2026-07-01&to=2026-12-31").GetRows("S2a-HKD")
	if s := fmt.Sprint(rows); !strings.Contains(s, "Bán hàng hóa") || !strings.Contains(s, "3,450,000") || !strings.Contains(s, "15,600,000") {
		t.Error("sổ S2a thiếu nhóm:", s)
	}

	// Sửa tay: cần lý do, 0 khác với để trống, hai người sửa cùng lúc thì người sau bị chặn.
	in := map[string]any{"year": 2026, "period": "H2", "version": 0, "goods": 0, "withheld_vat": 50_000, "withheld_pit": 20_000}
	e.expect(400, "INVALID", "PUT", "/tax-form", in)
	in["note"] = "hàng khai riêng"
	e.must("PUT", "/tax-form", in)
	e.expect(409, "STALE", "PUT", "/tax-form", in)
	a = e.taxForm("H2")
	e.num(a["amounts"], "goods", 0)
	e.num(a["app"], "goods", 60_000)
	e.num(a["section"], "c18", 20_000)
	in["version"], in["goods"], in["note"] = 1, nil, ""
	e.must("PUT", "/tax-form", in)
	e.num(e.taxForm("H2")["amounts"], "goods", 60_000)
	in["version"], in["amend"] = 2, 100
	e.expect(400, "INVALID", "PUT", "/tax-form", in)

	if s := e.xml("/tax-form/xml?year=2026&period=H2"); !strings.Contains(s, "<tenNNT>Hộ Mẫu</tenNNT>") || !strings.Contains(s, "<ct_13_1>3510000</ct_13_1>") {
		t.Error("file XML sai:", s)
	}
	if n := scalar[int](e, "SELECT count(*) FROM audit_logs WHERE action = 'EXPORT' AND entity = 'tax_forms'"); n != 1 {
		t.Error("tải tờ khai phải ghi nhật ký một lần:", n)
	}
	e.profile(map[string]any{"long_term_as": "IN_FORM"})
	if m := e.expect(400, "INVALID", "GET", "/tax-form/xml?year=2026&period=H2", nil); !strings.Contains(fmt.Sprint(m), "mục II") {
		t.Error(m)
	}
	e.profile(map[string]any{"tax_code": ""})
	if m := e.expect(400, "INVALID", "GET", "/tax-form/xml?year=2026&period=H2", nil); !strings.Contains(fmt.Sprint(m), "Còn thiếu mã số thuế") {
		t.Error(m)
	}
	for _, bad := range []map[string]any{{"tax_code": "123"}, {"office_code": "1"}, {"ward_code": "abc"}, {"long_term_as": "X"}} {
		in := map[string]any{"long_term_as": "SEPARATE", "version": scalar[int](e, "SELECT version FROM tax_profile")}
		for k, v := range bad {
			in[k] = v
		}
		e.expect(400, "INVALID", "PUT", "/tax-profile", in)
	}

	// Vượt ngưỡng: không dùng mẫu này nữa, chỉ ra quý phải khai.
	e.must("PUT", "/config", e.config("tax.year_threshold", "1000000000", "1000000"))
	a = e.taxForm("H2")
	if !strings.Contains(fmt.Sprint(a["blocked"]), "vượt ngưỡng") || len(a["quarters"].([]any)) != 2 {
		t.Error("chưa chặn khi vượt ngưỡng:", a["blocked"], a["quarters"])
	}
	e.login("xem1", "VIEWER")
	e.expect(403, "FORBIDDEN", "GET", "/tax-form", nil)
	e.expect(403, "FORBIDDEN", "GET", "/tax-form/xml?year=2026&period=H2", nil)
}

// twoVersions: hai bản cùng tổng doanh thu, chỉ khác chỗ ghi tiền thuê theo tháng.
func (e *env) twoVersions() {
	e.Helper()
	first := func(form map[string]any, line string) float64 { return obj(form["section"])[line].([]any)[0].(float64) }
	open := func(kind string) map[string]any {
		return obj(e.must("GET", "/tax-form?year=2026&period=H2&kind="+kind, nil))
	}
	check := func(when string, night, rent float64) {
		e.Helper()
		merged, split := open("MERGED"), open("SPLIT")
		if first(merged, "c13") != night+rent || first(merged, "c19") != 0 || first(split, "c13") != night || first(split, "c19") != rent {
			e.Error(when, first(merged, "c13"), first(merged, "c19"), first(split, "c13"), first(split, "c19"))
		}
		if v := merged["versions"].([]any); len(v) != 2 || obj(v[0])["kind"] != "MERGED" || obj(v[0])["chosen"] != false || obj(v[1])["chosen"] != true {
			e.Error("danh sách hai bản:", v)
		}
	}
	e.profile(map[string]any{"long_term_as": "IN_FORM"})
	check("hai bản:", 3_510_000, 15_600_000)
	// Sửa tay một lần thì cả hai bản đổi theo.
	e.must("PUT", "/tax-form", map[string]any{"year": 2026, "period": "H2", "version": 0, "lodging": 2_000_000, "rental": 15_000_000, "note": "thử"})
	check("sau khi sửa tay:", 3_560_000, 15_000_000)
	e.sql("DELETE FROM tax_forms")
	// Bản gộp tải được XML với tổng của cả hai loại; bản riêng phải nhập tay vì có mục II.
	if s := e.xml("/tax-form/xml?year=2026&period=H2&kind=MERGED"); !strings.Contains(s, "<ct_13_1>19110000</ct_13_1>") {
		e.Error("XML bản gộp sai:", s)
	}
	e.expect(400, "INVALID", "GET", "/tax-form/xml?year=2026&period=H2&kind=SPLIT", nil)
	e.expect(400, "INVALID", "GET", "/tax-form?kind=X", nil)
	e.sql("DELETE FROM audit_logs WHERE entity = 'tax_forms'")
	// Khai ở mẫu 01/BĐS: bản riêng không gồm tiền thuê và nói rõ số nằm ngoài.
	e.profile(nil)
	if split := open("SPLIT"); first(split, "c19") != 0 || split["outside"] != float64(15_600_000) || open("MERGED")["outside"] != float64(0) {
		e.Error("phần khai ở mẫu 01/BĐS sai")
	}
	// Từng loại chưa vượt nhưng cộng lại thì vượt: chỉ bản gộp bị chặn.
	e.must("PUT", "/config", e.config("tax.year_threshold", "1000000000", "16000000"))
	if m, p := open("MERGED"), open("SPLIT"); !strings.Contains(fmt.Sprint(m["blocked"]), "vượt ngưỡng") || p["blocked"] != "" || obj(p["estimate"])["unclear"] != true {
		e.Error("chặn sai bản:", m["blocked"], p["blocked"])
	}
	e.profile(map[string]any{"long_term_as": "IN_FORM"})
	e.must("PUT", "/config", e.config("tax.year_threshold", "16000000", "15000000"))
	if p := open("SPLIT"); !strings.Contains(fmt.Sprint(p["blocked"]), "cho thuê theo tháng") {
		e.Error("tiền thuê vượt ngưỡng mà vẫn lập tờ khai không thuế:", p["blocked"])
	}
	e.must("PUT", "/config", e.config("tax.year_threshold", "15000000", "1000000000"))
	e.profile(nil)
}

// Đi qua đúng các thao tác thật: bán hàng từ kho được đánh dấu hàng hóa, hủy phòng ghi ngày hủy, cảnh báo ngưỡng lấy cùng nguồn.
func TestTaxFlow(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	id := e.sampleStay("Lan")
	e.must("POST", "/products", map[string]any{"name": "Nước", "unit": "chai", "sale_price": 10_000})
	product := scalar[int64](e, "SELECT max(id) FROM products")
	e.must("POST", path("/products/%d/stock", product), map[string]any{"type": "IN", "quantity": 5, "unit_cost": 4000})
	e.must("POST", path("/products/%d/stock", product), map[string]any{"type": "SALE", "quantity": 2, "booking_id": id})
	if n := scalar[int64](e, "SELECT COALESCE(sum(amount), 0)::bigint FROM invoice_items WHERE goods"); n != 20_000 {
		t.Error("hàng bán từ kho chưa được đánh dấu:", n)
	}
	total := scalar[int64](e, "SELECT total FROM invoices WHERE booking_id = $1", id)
	tax := func() map[string]any {
		return obj(obj(e.must("GET", "/reports?from="+string(day.Today().MonthStart())+"&to="+string(day.Today().MonthStart()), nil))["tax"])
	}
	e.num(tax(), "total", 0) // khách còn ở thì chưa tính
	e.must("POST", path("/bookings/%d/check-out", id), map[string]any{"confirm": true})
	if total = scalar[int64](e, "SELECT sum(total)::bigint FROM invoices WHERE booking_id = $1 AND status <> 'VOID'", id); total == 0 {
		t.Fatal("thiếu hóa đơn")
	}
	e.num(tax(), "short_term", float64(total))
	e.num(tax(), "long_term", 0)
	notice := func() string { return fmt.Sprint(obj(e.must("GET", "/dashboard", nil))["tax_notice"]) }
	if tax()["level"] != "OK" || notice() != "<nil>" {
		t.Error("chưa tới ngưỡng mà đã báo:", notice())
	}
	e.must("PUT", "/config", e.config("tax.year_threshold", "1000000000", fmt.Sprint(total*5/4)))
	if tax()["level"] != "NEAR" || !strings.Contains(notice(), "gần tới ngưỡng") {
		t.Error("80% ngưỡng phải báo gần tới:", tax(), notice())
	}
	e.must("PUT", "/config", e.config("tax.year_threshold", fmt.Sprint(total*5/4), fmt.Sprint(total-1)))
	if tax()["level"] != "OVER" || !strings.Contains(notice(), "đã vượt ngưỡng") {
		t.Error("phải báo vượt:", tax(), notice())
	}

	c := e.book("P202", "SHORT_TERM", day.Today().Add(5), day.Today().Add(6), nil)
	e.must("POST", path("/bookings/%d/cancel", c), map[string]any{"reason": "đổi ý", "confirm": true})
	if d := scalar[day.Day](e, "SELECT cancelled_on FROM bookings WHERE id = $1", c); d != day.Today() {
		t.Error("ngày hủy:", d)
	}
}

func TestElectricPrice(t *testing.T) {
	e := setup(t) // đang thu 3.500 mỗi kWh
	e.login("quanly1", "OWNER")
	last := day.Today().MonthStart().AddMonths(-1)
	e.expect(404, "NOT_FOUND", "POST", "/utility-bills/use-price", map[string]any{"price": 2000})
	e.must("POST", "/utility-bills", map[string]any{"month": last, "type": "ELECTRIC", "usage": 1000, "amount": 2_000_900})

	// Tính cho khách 100 kWh × 3.500 trong tháng đó: được thu 200.090, dư 149.910.
	e.stay("D1", "P201", "LONG_TERM", "CHECKED_IN", "DIRECT", last, last.AddMonths(6))
	e.bill("D1", "HD1", last, last.NextMonth(), line{"ELECTRIC", fmt.Sprintf("Tiền điện %s – %s (kWh)", last.VN(), last.NextMonth().VN()), 350_000, false})
	e.sql("UPDATE invoice_items SET quantity = 100")
	got := obj(obj(e.must("GET", "/utility-bills", nil))["items"].([]any)[0])
	e.num(got, "average", 2000) // làm tròn xuống
	e.num(got["check"], "allowed", 200_090)
	e.num(got["check"], "over", 149_910)

	if s := fmt.Sprint(obj(e.must("GET", "/dashboard", nil))["price_notice"]); !strings.Contains(s, "3.500") {
		t.Error("tổng quan chưa nhắc giá điện:", s)
	}
	// Lập phiếu khi giá còn cao: phải xác nhận, và nhật ký ghi lại.
	e.sql("INSERT INTO meter_readings (room_id, booking_id, read_date, kind, electric, water) SELECT room_id, id, $1, 'MOVE_IN', 0, 0 FROM bookings", last)
	month := last.NextMonth()
	in := map[string]any{"month": month, "due_date": month.Add(5), "dry_run": true, "readings": []any{map[string]any{"booking_id": scalar[int64](e, "SELECT id FROM bookings"), "electric": 50, "water": 3}}}
	e.must("POST", "/monthly", in)
	in["dry_run"] = false
	e.expect(409, "CONFIRM", "POST", "/monthly", in)
	in["confirm"] = true
	row := obj(e.must("POST", "/monthly", in).([]any)[0])
	if s := scalar[string](e, "SELECT summary FROM audit_logs WHERE action = 'BILL_MONTH'"); !strings.Contains(s, "Đã xác nhận vẫn thu") {
		t.Error("nhật ký thiếu xác nhận:", s)
	}

	e.expect(409, "STALE", "POST", "/utility-bills/use-price", map[string]any{"price": 1999})
	e.must("POST", "/utility-bills/use-price", map[string]any{"price": 2000})
	if p := scalar[int64](e, "SELECT electric_unit_price FROM settings"); p != 2000 {
		t.Error("giá điện:", p)
	}
	e.expect(400, "INVALID", "POST", "/utility-bills/use-price", map[string]any{"price": 2000}) // không dùng nút này để tăng giá

	// Ảnh đồng hồ của lần chốt vừa rồi: gửi lại thì thay ảnh cũ.
	photo := path("/readings/%d/photo", int64(row["reading_id"].(float64)))
	for range 2 {
		if code, out := e.upload(photo, picture(20, 20), "ELECTRIC"); code != 200 {
			t.Fatal("không tải được ảnh đồng hồ:", out)
		}
	}
	if code, _ := e.upload(photo, []byte("%PDF-1.4"), "WATER"); code != 400 {
		t.Error("ảnh đồng hồ không được là PDF:", code)
	}
	if code, _ := e.upload(photo, picture(20, 20), "X"); code != 400 {
		t.Error("phải chọn đồng hồ:", code)
	}
	if n := scalar[int](e, "SELECT count(*) FROM files WHERE kind = 'METER'"); n != 1 {
		t.Error("ảnh cũ phải được thay:", n)
	}
	detail := path("/bookings/%d", scalar[int64](e, "SELECT id FROM bookings"))
	if s := fmt.Sprint(obj(e.must("GET", detail, nil))["readings"]); !strings.Contains(s, scalar[string](e, "SELECT id::text FROM files")) {
		t.Error("đặt phòng thiếu ảnh đồng hồ:", s)
	}
	e.login("xem1", "VIEWER")
	if s := fmt.Sprint(obj(e.must("GET", detail, nil))["readings"]); strings.Contains(s, scalar[string](e, "SELECT id::text FROM files")) {
		t.Error("người chỉ xem không được thấy ảnh")
	}
}

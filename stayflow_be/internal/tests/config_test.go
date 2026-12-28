package tests

import (
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func (e *env) config(key, old, value string) map[string]any {
	return map[string]any{"items": []any{map[string]any{"key": key, "old": old, "value": value}}}
}

// Thuế lấy từ thông số hệ thống và chốt lại trên từng hóa đơn.
func TestTax(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	in := day.Today()
	room := e.room("P101")
	stay := func(from day.Day) (booking, invoice int64) {
		booking = e.book("P101", "SHORT_TERM", from, from.Add(1), map[string]any{"night_prices": map[string]any{string(from): 1000000}})
		return booking, scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", booking)
	}
	check := func(id, total, tax int64, mode string) {
		t.Helper()
		d := e.must("GET", path("/invoices/%d", id), nil).(map[string]any)
		if d["total"] != float64(total) || d["tax_total"] != float64(tax) || d["tax_mode"] != mode {
			t.Fatalf("cần %d/%d/%s, được %v/%v/%v", total, tax, mode, d["total"], d["tax_total"], d["tax_mode"])
		}
	}
	_, plain := stay(in)
	check(plain, 1000000, 0, "NONE")

	e.must("PUT", "/config", e.config("tax.rate.ROOM", "0", "8"))
	e.must("PUT", "/config", e.config("tax.mode", "NONE", "ADDED"))
	b, added := stay(in.Add(2))
	check(added, 1080000, 80000, "ADDED")
	check(plain, 1000000, 0, "NONE") // hóa đơn cũ giữ nguyên

	// Sửa tổng tiền thì ra đúng số đã nhập, không bị cộng thuế lần nữa.
	e.must("POST", path("/invoices/%d/adjust", added), map[string]any{"total": 1050000, "reason": "bớt cho khách"})
	check(added, 1050000, 80000, "ADDED")

	e.must("PUT", "/config", e.config("tax.rate.ROOM", "8", "10"))
	e.must("PUT", "/config", e.config("tax.mode", "ADDED", "INCLUDED"))
	_, included := stay(in.Add(6))
	check(included, 1000000, 90909, "INCLUDED")

	// Gia hạn sau khi đổi thuế vẫn theo thuế suất lúc đặt.
	e.sql("UPDATE rooms SET daily_price = 1000000, weekend_price = 1000000 WHERE id = $1", room)
	e.must("POST", path("/bookings/%d/dates", b), map[string]any{"check_out": in.Add(4)})
	if r := scalar[float64](e, "SELECT max(tax_rate) FROM invoice_items WHERE invoice_id = $1 AND type = 'ROOM'", added); r != 8 {
		t.Fatal("gia hạn phải giữ thuế suất 8, được ", r)
	}
}

func TestConfigRules(t *testing.T) {
	e := setup(t)
	e.login("nguoixem", "VIEWER")
	e.expect(403, "FORBIDDEN", "GET", "/config", nil)
	e.login("quanly", "OWNER")
	for _, bad := range [][3]string{{"tax.rate.ROOM", "0", "101"}, {"tax.rate.ROOM", "0", "NaN"}, {"tax.mode", "NONE", "ADDED|"}, {"tax.mode", "NONE", ""}, {"request.keep_days", "90", "0"}, {"notice.short_days", "7", "2.5"}, {"tax.name_vi", "Thuế GTGT", " "}} {
		if code, _ := e.do("PUT", "/config", e.config(bad[0], bad[1], bad[2])); code != 400 {
			t.Error(bad, "phải bị từ chối, được", code)
		}
	}
	e.expect(400, "INVALID", "PUT", "/config", e.config("khong.co", "", "1"))
	if code, _ := e.do("PUT", "/config", e.config("request.keep_days", "80", "60")); code != 409 {
		t.Error("giá trị cũ sai phải báo xung đột, được", code)
	}
	e.must("PUT", "/config", e.config("request.keep_days", "90", "60"))
	if n := scalar[int64](e, "SELECT count(*) FROM audit_logs WHERE entity = 'config_values' AND summary LIKE '%90 thành 60'"); n != 1 {
		t.Error("nhật ký phải ghi giá trị cũ và mới")
	}
}

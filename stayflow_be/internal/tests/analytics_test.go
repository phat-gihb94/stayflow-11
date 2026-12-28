package tests

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func (e *env) analytics(from, to day.Day) map[string]any {
	e.Helper()
	return e.must("GET", fmt.Sprintf("/analytics?from=%s&to=%s", from, to), nil).(map[string]any)
}

func (e *env) num(m any, key string, want float64) {
	e.Helper()
	if got := m.(map[string]any)[key]; got != want {
		e.Errorf("%s: được %v, cần %v", key, got, want)
	}
}

func TestAnalytics(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	rooms := scalar[int64](e, "SELECT count(*) FROM rooms")
	from, to := day.Day("2025-03-01"), day.Day("2025-03-10") // 10 đêm trong quá khứ
	add := func(code, room, kind, status string, in, out day.Day, created string, prices ...int64) {
		e.sql(`INSERT INTO guests (full_name, nationality) VALUES ($1, 'KR')`, "Khách "+code)
		e.sql(`INSERT INTO bookings (code, room_id, primary_guest_id, type, status, check_in, check_out, monthly_price, source, created_at, actual_check_in_at, actual_check_out_at)
			SELECT $1, r.id, (SELECT max(id) FROM guests), $3, $4, $5, $6, CASE $3 WHEN 'LONG_TERM' THEN 9000000 END, 'AIRBNB', $7::timestamptz, $5::date + time '14:00', $6::date + time '11:00' FROM rooms r WHERE room_number = $2`, code, room, kind, status, in, out, created)
		e.sql(`INSERT INTO booking_guests (booking_id, guest_id, arrived_at) SELECT id, primary_guest_id, CASE WHEN status = 'CHECKED_OUT' THEN (check_in + time '14:00') AT TIME ZONE 'Asia/Ho_Chi_Minh' END FROM bookings WHERE code = $1`, code)
		for i, p := range prices {
			e.sql(`INSERT INTO booking_nights SELECT id, $2, $3 FROM bookings WHERE code = $1`, code, in.Add(i), p)
		}
	}
	// Tạo lúc 00:30 ngày 01/03 giờ Việt Nam, tức còn là 28/02 theo UTC: phải tính vào tháng 3.
	add("A", "P201", "SHORT_TERM", "CHECKED_OUT", "2025-03-03", "2025-03-05", "2025-03-01 00:30+07", 500_000, 700_000)
	// Vắt qua đầu kỳ: chỉ 2 đêm 01 và 02 thuộc kỳ này, 3 đêm trước thuộc kỳ trước.
	add("B", "P202", "SHORT_TERM", "CHECKED_OUT", "2025-02-26", "2025-03-03", "2025-02-20 10:00+07", 100_000, 100_000, 100_000, 300_000, 300_000)
	add("C", "P301", "LONG_TERM", "CHECKED_OUT", "2025-01-01", "2025-06-01", "2024-12-20 10:00+07")
	add("D", "P302", "SHORT_TERM", "CANCELLED", "2025-03-08", "2025-03-09", "2025-03-02 10:00+07", 400_000)
	e.sql(`INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date) SELECT 'HD-1', id, 'STAY', 'x', check_in, check_out, 1200000, check_out FROM bookings WHERE code = 'A'`)
	pay := func(dir string, amount int64, date day.Day, void string) {
		e.sql(`INSERT INTO payments (booking_id, invoice_id, direction, amount, method, paid_date, voided_at) SELECT booking_id, id, $1, $2, 'CASH', $3, NULLIF($4, '')::timestamptz FROM invoices`, dir, amount, date, void)
	}
	pay("IN", 1_200_000, "2025-03-05", "")
	pay("REFUND", 200_000, "2025-03-10", "") // ngày cuối vẫn nằm trong kỳ
	pay("IN", 999_000, "2025-03-06", "2025-03-07")
	pay("IN", 70_000, "2025-03-11", "")
	e.sql(`INSERT INTO deposit_entries (booking_id, type, amount, date, method) SELECT id, 'FORFEITED', 300000, '2025-03-02', 'CASH' FROM bookings WHERE code = 'C'`)
	e.sql(`INSERT INTO expenses (date, category, amount) VALUES ('2025-03-04', 'LAUNDRY', 250000), ('2025-02-20', 'LAUNDRY', 100000)`)

	a := e.analytics(from, to)
	now, before := a["now"], a["before"]
	for key, want := range map[string]float64{"revenue": 1_300_000, "expense": 250_000, "profit": 1_050_000, "short_nights": 4, "long_nights": 10, "nights": 14, "available": float64(rooms * 10),
		"night_price": 450_000, "made": 2, "cancelled": 1, "cancel_rate": 50, "arrivals": 1, "foreign_percent": 100, "stay_nights": 2, "lead_days": 4} {
		e.num(now, key, want)
	}
	e.num(before, "short_nights", 3)
	e.num(before, "long_nights", 10)
	e.num(before, "expense", 100_000)
	if a["prev_from"] != "2025-02-19" || a["prev_to"] != "2025-02-28" || a["step"] != "day" || len(a["series"].([]any)) != 10 {
		t.Error("kỳ trước hoặc chuỗi ngày sai:", a["prev_from"], a["prev_to"], a["step"], len(a["series"].([]any)))
	}
	e.num(a["series"].([]any)[2], "nights", 2) // 03/03: A vào, B đã đi, C đang ở
	if n := len(e.must("GET", "/analytics/entries?from=2025-03-01&to=2025-03-10", nil).(map[string]any)["items"].([]any)); n != 4 {
		t.Error("sổ thu chi phải có 4 dòng, được", n)
	}
	// Khớp với màn Báo cáo trên cùng tháng.
	if r := e.must("GET", "/reports?from=2025-03-01&to=2025-03-01", nil).(map[string]any)["total"].(map[string]any); r["revenue"] != e.analytics("2025-03-01", "2025-03-31")["now"].(map[string]any)["revenue"] {
		t.Error("tổng thu lệch với báo cáo:", r["revenue"])
	}
	if s := e.analytics("2025-01-01", "2025-03-31"); s["step"] != "month" || len(s["series"].([]any)) != 3 {
		t.Error("khoảng dài phải gộp theo tháng")
	}
	for _, q := range []string{"from=2025-03-10&to=2025-03-01", "from=2020-01-01&to=2025-01-01", "from=abc&to=2025-01-01", "from=2025-01-01"} {
		e.expect(400, "INVALID", "GET", "/analytics?"+q, nil)
	}

	f := e.xlsx("/analytics/export?from=2025-03-01&to=2025-03-10")
	book := e.open(f, "Sổ thu chi", "Ngày", "Thu", "Chi")
	book.total("Thu", 1_300_000)
	book.total("Chi", 250_000)
	if all := fmt.Sprint(f.GetRows("Sổ thu chi")); strings.Contains(all, "Khách A") {
		t.Error("sổ thu chi không được có tên khách")
	}

	// Sổ thuế: thuế suất lấy từ Thông số hệ thống. Tính theo ngày trả phòng nên đủ 1.200.000 của hóa đơn, dù sau đó có hoàn tiền.
	e.must("PUT", "/config", e.config("tax.ledger.short.vat", "0", "5"))
	e.must("PUT", "/config", e.config("tax.ledger.short.pit", "0", "2.5"))
	e.must("PUT", "/config", e.config("tax.code", "", "0123456789"))
	x := e.xlsx("/tax-book/export?form=S2A&from=2025-03-01&to=2025-03-10")
	text := ""
	rows, _ := x.GetRows("S2a-HKD")
	for _, r := range rows {
		text += strings.Join(r, "|") + "\n"
	}
	for _, want := range []string{"Mẫu số S2a-HKD", "Mã số thuế: 0123456789", "|Tổng cộng (1)|1,200,000", "|Thuế GTGT (5%)|60,000", "|Thuế TNCN (2.5%)|30,000", "|Tổng cộng (2)|300,000", "|Tổng số thuế GTGT phải nộp|60,000", "|Tổng số thuế TNCN phải nộp|30,000"} {
		if !strings.Contains(text, want) {
			t.Errorf("S2a thiếu %q trong:\n%s", want, text)
		}
	}
	for i := range rows {
		if len(rows[i]) == 4 && strings.HasPrefix(rows[i][2], "Tổng số thuế GTGT") {
			if v, err := x.CalcCellValue("S2a-HKD", fmt.Sprintf("D%d", i+1)); err != nil || v != "60,000" {
				t.Error("công thức S2a tính ra", v, err)
			}
		}
	}
	rows, _ = e.xlsx("/tax-book/export?form=S1A&from=2025-03-01&to=2025-03-10").GetRows("S1a-HKD")
	if s := fmt.Sprint(rows); !strings.Contains(s, "Tổng cộng 1,500,000") {
		t.Error("S1a sai tổng:", s)
	}
	e.expect(400, "INVALID", "GET", "/tax-book/export?form=XYZ&from=2025-03-01&to=2025-03-10", nil)
	e.login("xem1", "VIEWER")
	e.sql(`DELETE FROM role_permissions WHERE permission_code = 'reports:view' AND role_id = (SELECT id FROM roles WHERE code = 'VIEWER')`)
	for _, p := range []string{"/analytics", "/analytics/export", "/tax-book/export"} {
		e.expect(403, "FORBIDDEN", "GET", p+"?form=S1A&from=2025-03-01&to=2025-03-10", nil)
	}
}

func TestInvoiceDates(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	e.sampleStay("Lan")
	e.sql("UPDATE invoices SET created_at = '2025-03-01 00:30+07'")
	count := func(q string) int { return len(e.must("GET", "/invoices?"+q, nil).(map[string]any)["items"].([]any)) }
	if count("") == 0 || count("from=2025-03-01&to=2025-03-01") != count("") || count("to=2025-02-28") != 0 {
		t.Error("lọc hóa đơn theo ngày Việt Nam sai")
	}
	e.expect(400, "INVALID", "GET", "/invoices?from=2025-13-01", nil)
}

// Bản sao lưu cũ thiếu thông số mới: khôi phục xong thông số đó phải còn, với giá trị mặc định.
func TestRestoreKeepsNewConfig(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	e.must("PUT", "/config", e.config("invoice.thanks_vi", "Cảm ơn quý khách", "Hẹn gặp lại"))
	e.sql("DELETE FROM config_values WHERE key = 'tax.year_threshold'")
	ctx := context.Background()
	info, err := e.Service.CreateBackup(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	e.sql("INSERT INTO config_values (key, group_name, name, type, value, default_value) VALUES ('tax.year_threshold', 'x', 'x', 'NUMBER', '7', '5')")
	if err := e.Service.RestoreFrom(ctx, info.Name, "thử"); err != nil {
		t.Fatal(err)
	}
	if v := scalar[string](e, "SELECT value FROM config_values WHERE key = 'tax.year_threshold'"); v != "5" {
		t.Error("thông số mới:", v)
	}
	if v := scalar[string](e, "SELECT value FROM config_values WHERE key = 'invoice.thanks_vi'"); v != "Hẹn gặp lại" {
		t.Error("thông số cũ:", v)
	}
}

func TestCache(t *testing.T) {
	e := setup(t)
	cfg, err := config.Load()
	if err != nil || cfg.Redis.Addr == "" {
		t.Skip("chưa bật Redis")
	}
	e.login("quanly1", "OWNER")
	scope := "test-" + uuid.NewString()
	e.Service.Cache = cache.New(cfg.Redis, scope)
	defer e.Service.Cache.Close()
	name := func() any { return e.must("GET", "/public/property", nil).(map[string]any)["tax_mode"] }
	if name() != "NONE" {
		t.Fatal("tax_mode ban đầu sai")
	}
	e.sql("UPDATE config_values SET value = 'ADDED' WHERE key = 'tax.mode'") // đi vòng qua app nên bản nháp còn nguyên
	if name() != "NONE" {
		t.Skip("Redis chưa chạy")
	}
	e.must("PUT", "/config", e.config("tax.name_en", "VAT", "GST")) // ghi qua app: phải bỏ bản cũ ngay
	if name() != "ADDED" {
		t.Error("ghi xong mà vẫn trả kết quả cũ")
	}
	// Redis tắt: vẫn trả đúng, không chờ lâu, và vẫn giới hạn được số lần gọi.
	bad := cfg.Redis
	bad.Addr = "127.0.0.1:1"
	e.Service.Cache = cache.New(bad, scope)
	start := time.Now()
	for range 20 {
		if name() != "ADDED" {
			t.Fatal("Redis tắt thì phải đọc database")
		}
	}
	if time.Since(start) > 3*time.Second {
		t.Error("Redis tắt làm app chậm:", time.Since(start))
	}
	for i := range 6 {
		if ok := e.Service.Cache.Allow(context.Background(), "x", 3); ok != (i < 3) {
			t.Error("giới hạn trong máy sai ở lần", i+1)
		}
	}
}

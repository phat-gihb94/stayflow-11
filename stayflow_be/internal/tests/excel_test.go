package tests

import (
	"bytes"
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type table struct {
	*testing.T
	f     *excelize.File
	sheet string
	head  int // dòng tiêu đề cột, tính từ 1
	cols  map[string]int
	rows  [][]string
}

func (e *env) xlsx(path string) *excelize.File {
	e.Helper()
	code, out := e.do("GET", path, nil)
	raw, _ := out["raw"].([]byte)
	if code != 200 {
		e.Fatalf("%s → %d %v", path, code, out)
	}
	f, err := excelize.OpenReader(bytes.NewReader(raw))
	if err != nil {
		e.Fatal(path, err)
	}
	e.Cleanup(func() { _ = f.Close() })
	return f
}

// open tìm dòng tiêu đề có đủ các cột cần có; thiếu cột nào là hỏng.
func (e *env) open(f *excelize.File, sheet string, want ...string) table {
	e.Helper()
	rows, err := f.GetRows(sheet)
	if err != nil {
		e.Fatal(err)
	}
	for i, r := range rows {
		if !slices.Contains(r, want[len(want)-1]) {
			continue
		}
		t := table{T: e.T, f: f, sheet: sheet, head: i + 1, cols: map[string]int{}, rows: rows}
		for c, name := range r {
			if name == "" || (i > 0 && c < len(rows[i-1]) && rows[i-1][c] == name) {
				continue
			}
			if _, seen := t.cols[name]; !seen {
				t.cols[name] = c + 1
			}
		}
		if i > 0 { // ô gộp dọc: tên nằm ở dòng trên
			for c, name := range rows[i-1] {
				if _, seen := t.cols[name]; name != "" && !seen {
					t.cols[name] = c + 1
				}
			}
		}
		for _, w := range want {
			if t.cols[w] == 0 {
				e.Fatalf("%s thiếu cột %q: %v", sheet, w, r)
			}
		}
		return t
	}
	e.Fatalf("%s không có dòng tiêu đề %v: %v", sheet, want, rows)
	return table{}
}

func (t table) find(text string) int {
	t.Helper()
	for i := t.head; i < len(t.rows); i++ {
		if slices.Contains(t.rows[i], text) {
			return i + 1
		}
	}
	t.Fatalf("%s không có dòng %q", t.sheet, text)
	return 0
}

func (t table) cell(col string, row int) string {
	name, _ := excelize.CoordinatesToCellName(t.cols[col], row)
	return name
}

// number đòi ô phải là số thật, không phải chữ trông giống số.
func (t table) number(col string, row int) float64 {
	t.Helper()
	cell := t.cell(col, row)
	kind, _ := t.f.GetCellType(t.sheet, cell)
	raw, _ := t.f.GetCellValue(t.sheet, cell, excelize.Options{RawCellValue: true})
	v, err := strconv.ParseFloat(raw, 64)
	if err != nil || (kind != excelize.CellTypeUnset && kind != excelize.CellTypeNumber) {
		t.Fatalf("%s!%s (%s) không phải số: %q kiểu %v", t.sheet, cell, col, raw, kind)
	}
	return v
}

// text đòi ô phải là chữ, để số 0 ở đầu không mất và "=" không thành công thức.
func (t table) text(col string, row int, want string) {
	t.Helper()
	cell := t.cell(col, row)
	kind, _ := t.f.GetCellType(t.sheet, cell)
	got, _ := t.f.GetCellValue(t.sheet, cell)
	formula, _ := t.f.GetCellFormula(t.sheet, cell)
	if got != want || formula != "" || (kind != excelize.CellTypeSharedString && kind != excelize.CellTypeInlineString) {
		t.Fatalf("%s!%s (%s): cần chữ %q, được %q kiểu %v công thức %q", t.sheet, cell, col, want, got, kind, formula)
	}
}

// total kiểm dòng tổng: có công thức, có sẵn kết quả, và Excel tính lại ra đúng số đó.
func (t table) total(col string, want float64) {
	t.Helper()
	row := t.find("TỔNG CỘNG")
	cell := t.cell(col, row)
	if formula, _ := t.f.GetCellFormula(t.sheet, cell); !strings.HasPrefix(formula, "SUM") {
		t.Fatalf("%s!%s không có công thức cộng: %q", t.sheet, cell, formula)
	}
	if got := t.number(col, row); got != want {
		t.Fatalf("%s tổng %s: cần %v, được %v", t.sheet, col, want, got)
	}
	calc, err := t.f.CalcCellValue(t.sheet, cell, excelize.Options{RawCellValue: true})
	if v, _ := strconv.ParseFloat(calc, 64); err != nil || v != want {
		t.Fatalf("%s tính lại %s: cần %v, được %q %v", t.sheet, col, want, calc, err)
	}
}

const (
	secretID, secretPhone, secretNote = "001090000001", "0912345678", "ghi chú riêng 0987"
)

// sampleStay: một khách ngắn hạn đã nhận phòng, hóa đơn 3 đêm.
func (e *env) sampleStay(name string) int64 {
	d := day.Today()
	id := e.book("P301", "SHORT_TERM", d, d.Add(3), map[string]any{"notes": secretNote, "guest": map[string]any{"full_name": name, "nationality": "VN", "id_type": "CCCD",
		"id_number": secretID, "phone": secretPhone, "gender": "MALE", "date_of_birth": "1990-05-06"}})
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{})
	return id
}

func TestExportInvoicesAndBookings(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	const name = `=HYPERLINK("http://x")`
	id := e.sampleStay(name)
	total := scalar[int64](e, "SELECT total FROM invoices WHERE booking_id = $1", id)
	number := scalar[string](e, "SELECT number FROM invoices WHERE booking_id = $1", id)
	e.must("POST", path("/invoices/%d/payments", scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)), map[string]any{"amount": 100_000, "method": "CASH", "direction": "IN", "date": day.Today()})
	// Hóa đơn đã hủy vẫn hiện nhưng không được cộng vào tổng.
	e.sql("INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date, status, void_reason) VALUES ('HUY1', $1, 'MONTHLY', 'x', now(), now(), 999000, now(), 'VOID', 'nhầm')", id)

	f := e.xlsx("/invoices/export")
	list := e.open(f, "Hóa đơn", "Số hóa đơn", "Khách", "Trạng thái", "Đã thu", "Còn phải thu", "Tổng tiền")
	row := list.find(number)
	list.text("Khách", row, name)
	list.text("Trạng thái", row, "Thu một phần")
	if list.number("Tổng tiền", row) != float64(total) || list.number("Còn phải thu", row) != float64(total-100_000) {
		t.Fatal("tiền trong dòng hóa đơn sai")
	}
	list.find("HUY1")
	list.total("Tổng tiền", float64(total))
	list.total("Còn phải thu", float64(total-100_000))
	detail := e.open(f, "Chi tiết", "Số hóa đơn", "Diễn giải", "Số lượng", "Thành tiền", "Số cũ")
	detail.number("Đơn giá", detail.find(number))
	detail.total("Thành tiền", float64(total))
	if only := e.xlsx("/invoices/export?search=HUY1"); strings.Contains(fmt.Sprint(only.GetRows("Hóa đơn")), number) {
		t.Fatal("file không theo điều kiện lọc")
	}

	b := e.open(e.xlsx("/bookings/export?status=CHECKED_IN"), "Đặt phòng", "Mã", "Khách chính", "Nhận phòng", "Trạng thái", "Còn nợ", "Ghi chú")
	row = b.find("P301")
	b.text("Khách chính", row, name)
	b.text("Trạng thái", row, "Đang ở")
	b.number("Nhận phòng", row) // ngày thật, lọc và sắp xếp được
	if got, _ := b.f.GetCellValue(b.sheet, b.cell("Nhận phòng", row)); got != day.Today().VN() {
		t.Fatal("ngày hiện sai:", got)
	}
	b.total("Còn nợ", float64(total-100_000))
	if rows := e.open(e.xlsx("/bookings/export?status=CANCELLED"), "Đặt phòng", "Mã", "Còn nợ").rows; !strings.Contains(fmt.Sprint(rows), "Không có dữ liệu.") {
		t.Fatal("file rỗng phải nói rõ là không có dữ liệu")
	}
}

func TestExportGuests(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	e.sampleStay("Nguyễn Thử")
	g := e.open(e.xlsx("/guests/export?search="+secretID), "Hồ sơ khách", "Họ và tên", "Ngày sinh", "Số giấy tờ", "Số điện thoại")
	row := g.find("Nguyễn Thử")
	g.text("Số giấy tờ", row, secretID)
	g.text("Số điện thoại", row, secretPhone)
	g.number("Ngày sinh", row)
	log := scalar[string](e, "SELECT string_agg(summary, '|') FROM audit_logs WHERE action = 'EXPORT' AND entity = 'guests'")
	if !strings.Contains(log, "1 khách") || strings.Contains(log, secretID) {
		t.Fatal("nhật ký xuất file sai hoặc lộ số giấy tờ:", log)
	}
	today := string(day.Today())
	reg := e.open(e.xlsx("/declarations/register?from="+today+"&to="+today), "Khách Việt Nam", "Họ và tên", "Ngày sinh", "Giới tính", "Loại giấy tờ", "Số định danh / số giấy tờ", "Số phòng",
		"Dự kiến đi", "Lý do lưu trú", "Thời gian đến")
	row = reg.find("Nguyễn Thử")
	reg.text("Số định danh / số giấy tờ", row, secretID)
	reg.text("Khai báo", row, "Chưa khai báo")
	e.open(reg.f, "Khách nước ngoài", "Quốc tịch", "Tạm trú từ", "Đến ngày", "Số hộ chiếu / giấy tờ đi lại quốc tế", "Mục đích nhập cảnh", "Ngày cấp", "Cơ quan cấp", "Thời hạn", "Cửa khẩu")
}

func TestExportOperations(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	today := day.Today()
	e.must("POST", "/expenses", map[string]any{"date": today, "category": "REPAIR", "amount": 250_000, "description": "Thay vòi"})
	e.must("POST", "/expenses", map[string]any{"date": today, "category": "OTHER", "amount": 50_000})
	x := e.open(e.xlsx(fmt.Sprintf("/expenses/export?from=%s&to=%s", today, today)), "Sổ chi", "Ngày", "Loại chi", "Nội dung", "Số tiền")
	if x.number("Số tiền", x.find("Thay vòi")) != 250_000 {
		t.Fatal("số tiền chi sai")
	}
	x.total("Số tiền", 300_000)
	e.open(x.f, "Theo loại", "Loại chi", "Tỷ trọng").total("Số tiền", 300_000)
	e.open(e.xlsx(fmt.Sprintf("/expenses/export?from=%s&to=%s&category=OTHER", today, today)), "Sổ chi", "Số tiền").total("Số tiền", 50_000)
	e.expect(400, "INVALID", "GET", fmt.Sprintf("/expenses/export?from=%s&to=%s", today, today.Add(-1)), nil)
	if n := len(e.must("GET", fmt.Sprintf("/expenses?from=%s&to=%s", today, today), nil).(map[string]any)["items"].([]any)); n != 2 {
		t.Fatal("danh sách chi phải tính cả ngày cuối, được", n)
	}

	e.must("POST", "/products", map[string]any{"name": "Nước suối", "unit": "chai", "sale_price": 10_000, "min_stock": 5})
	e.must("POST", path("/products/%d/stock", scalar[int64](e, "SELECT id FROM products")), map[string]any{"type": "IN", "quantity": 4, "unit_cost": 3_000})
	stock := e.open(e.xlsx("/inventory/export"), "Tồn kho", "Sản phẩm", "Tồn kho", "Tình trạng", "Giá bán", "Giá trị tồn")
	row := stock.find("Nước suối")
	stock.text("Tình trạng", row, "Sắp hết")
	if stock.number("Tồn kho", row) != 4 {
		t.Fatal("tồn kho sai")
	}
	stock.total("Giá trị tồn", 40_000)
	e.open(stock.f, "Nhập xuất", "Sản phẩm", "Số lượng", "Tiền nhập").total("Tiền nhập", 12_000)
	e.open(stock.f, "Xuất nhập tồn", "Sản phẩm", "Tồn cuối kỳ", "Tiền nhập").total("Tiền nhập", 12_000)

	e.must("POST", "/rates", map[string]any{"room_ids": []int64{e.room("P101")}, "from": today, "to": today, "price": 900_000, "label": "Tết"})
	rooms := e.open(e.xlsx("/rooms/export"), "Phòng và giá", "Phòng", "Trạng thái", "Giá mỗi tháng", "Ngày thường")
	if rooms.number("Ngày thường", rooms.find("P101")) != float64(scalar[int64](e, "SELECT daily_price FROM rooms WHERE room_number = 'P101'")) {
		t.Fatal("giá phòng sai")
	}
	holiday := e.open(rooms.f, "Giá ngày lễ", "Đêm", "Phòng", "Giá mỗi đêm")
	if holiday.number("Giá mỗi đêm", holiday.find("Tết")) != 900_000 {
		t.Fatal("giá ngày lễ sai")
	}
}

func TestExportMonthly(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	month := day.Today().MonthStart()
	id := e.book("P201", "LONG_TERM", day.Today(), day.Today().AddMonths(6), nil)
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"electric": 100, "water": 10, "confirm": true})
	// Đưa về tháng này ở trọn tháng và chưa có phiếu.
	e.sql("DELETE FROM invoice_items")
	e.sql("DELETE FROM invoices")
	e.sql("UPDATE bookings SET check_in = $2 WHERE id = $1", id, month)
	url := "/monthly/export?month=" + string(month)
	cols := []string{"Phòng", "Khách", "Tổng phiếu", "Số cũ", "Số mới", "Đã dùng", "Thành tiền"}
	open := e.open(e.xlsx(url), "Điện nước", cols...)
	row := open.find("P201")
	if open.number("Số cũ", row) != 100 || !slices.Contains(open.rows[row-1], "Chưa lập phiếu") {
		t.Fatal("phòng chưa lập phiếu sai:", open.rows[row-1])
	}
	e.must("POST", "/monthly", map[string]any{"month": month, "due_date": month.Add(5), "readings": []any{map[string]any{"booking_id": id, "electric": 210.5, "water": 15}}})
	billed := e.open(e.xlsx(url), "Điện nước", cols...)
	row = billed.find("P201")
	for col, want := range map[string]float64{"Số cũ": 100, "Số mới": 210.5, "Đã dùng": 110.5, "Thành tiền": 386_750} {
		if got := billed.number(col, row); got != want {
			t.Errorf("%s: cần %v, được %v", col, want, got)
		}
	}
	billed.total("Tổng phiếu", float64(scalar[int64](e, "SELECT total FROM invoices")))
	billed.total("Thành tiền", 386_750)
}

func TestExportReport(t *testing.T) {
	e := setup(t)
	e.login("xem1", "VIEWER")
	e.sql("INSERT INTO expenses (date, category, amount) VALUES ($1, 'TAX', 70000)", day.Today())
	f := e.xlsx(fmt.Sprintf("/reports/export?from=%s&to=%s", day.Today().YearStart(), day.Today()))
	m := e.open(f, "Theo tháng", "Tháng", "Lợi nhuận", "Tổng thu", "Thuế, lệ phí", "Tổng chi")
	m.total("Tổng chi", 70_000)
	m.total("Lợi nhuận", -70_000)
	e.open(f, "Theo phòng", "Phòng", "Doanh thu").total("Doanh thu", 0)
	e.open(f, "Theo kênh", "Kênh", "Doanh thu").total("Doanh thu", 0)
	if f.GetSheetName(0) != "Tổng quan" || len(f.GetSheetList()) != 4 {
		t.Fatal("các trang báo cáo sai:", f.GetSheetList())
	}
	charts := 0
	f.Pkg.Range(func(name, _ any) bool {
		if strings.HasPrefix(name.(string), "xl/charts/chart") {
			charts++
		}
		return true
	})
	if charts != 3 {
		t.Fatal("trang tổng quan phải có 3 biểu đồ, được", charts)
	}
}

// File tổng quan: trang đầu có đủ biểu đồ, mọi biểu đồ trỏ tới trang có thật, số khớp với màn hình.
func TestExportDashboard(t *testing.T) {
	e := setup(t)
	e.login("xem1", "VIEWER")
	e.sql("INSERT INTO expenses (date, category, amount) VALUES ($1, 'TAX', 70000)", day.Today())
	f := e.xlsx("/dashboard/export")
	sheets := f.GetSheetList()
	if sheets[0] != "Dashboard" {
		t.Fatal("dashboard phải là trang đầu:", sheets)
	}
	e.open(f, "Theo tháng", "Tháng", "Lợi nhuận", "Tổng chi").total("Tổng chi", 70_000)
	charts := 0
	f.Pkg.Range(func(name, raw any) bool {
		if !strings.HasPrefix(name.(string), "xl/charts/chart") {
			return true
		}
		charts++
		for _, m := range regexp.MustCompile(`<(?:c:)?f>&#39;([^&]+)&#39;!|<(?:c:)?f>'([^']+)'!`).FindAllStringSubmatch(string(raw.([]byte)), -1) {
			if !slices.Contains(sheets, m[1]+m[2]) {
				t.Errorf("%s trỏ tới trang không có: %s", name, m[1]+m[2])
			}
		}
		return true
	})
	if charts != 8 {
		t.Fatal("dashboard phải có 8 biểu đồ, được", charts)
	}
	if n := scalar[int](e, "SELECT count(*) FROM audit_logs WHERE action = 'EXPORT' AND entity = 'dashboard'"); n != 1 {
		t.Fatal("xuất file tổng quan phải ghi nhật ký, được", n)
	}
}

// Người chỉ xem không lấy được thông tin riêng của khách qua bất kỳ file nào.
func TestExportPrivacy(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	e.sampleStay("Nguyễn Thử")
	e.must("PUT", path("/rooms/%d/door-code", e.room("P301")), map[string]any{"code": "778899#"})
	e.login("xem1", "VIEWER")
	d := string(day.Today())
	for _, p := range []string{"/guests/export", "/declarations/export", "/declarations/register?from=" + d + "&to=" + d, "/monthly/export?month=" + d} {
		e.expect(403, "FORBIDDEN", "GET", p, nil)
	}
	for _, p := range []string{"/invoices/export", "/bookings/export", "/rooms/export", "/inventory/export", "/expenses/export?from=" + d + "&to=" + d, "/reports/export?from=" + d + "&to=" + d} {
		f := e.xlsx(p)
		for _, s := range f.GetSheetList() {
			rows, _ := f.GetRows(s)
			raw, _ := json.Marshal(rows)
			for _, secret := range []string{secretID, secretPhone, secretNote, "06/05/1990", "778899"} {
				if strings.Contains(string(raw), secret) {
					t.Errorf("%s trang %s lộ %s", p, s, secret)
				}
			}
		}
	}
	// Có quyền khai báo mà không có quyền xem giấy tờ thì vẫn bị chặn.
	e.sql("INSERT INTO role_permissions SELECT id, 'guests:declare' FROM roles WHERE code = 'VIEWER'")
	e.expect(403, "FORBIDDEN", "GET", "/guests/export", nil)
	e.expect(403, "FORBIDDEN", "GET", "/declarations/export", nil)
}

// Quá giới hạn thì báo lỗi, không cắt bớt trong im lặng.
func TestExportLimit(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	e.sql("INSERT INTO guests (full_name, phone) SELECT 'Khách ' || n, '09' || lpad(n::text, 8, '0') FROM generate_series(1, 20001) n")
	e.expect(400, "INVALID", "GET", "/guests/export", nil)
	e.sql("DELETE FROM guests WHERE full_name = 'Khách 1'")
	g := e.open(e.xlsx("/guests/export"), "Hồ sơ khách", "Họ và tên", "Số điện thoại")
	g.text("Số điện thoại", g.find("Khách 2"), "0900000002")
	if last := g.find("20,000"); last != g.head+20000 {
		t.Fatal("thiếu dòng:", last)
	}
}

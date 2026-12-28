package tests

import (
	"fmt"
	"strings"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// File cho cổng Bộ Công an phải đúng tên sheet, đúng dòng, đúng mã; khách thiếu thông tin thì không tạo file.
func TestPortalFile(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	stay := func(room string, guest map[string]any) int64 {
		t.Helper()
		guest["phone"] = "0912345678"
		b := e.book(room, "SHORT_TERM", d, d.Add(2), map[string]any{"guest": guest})
		e.must("POST", path("/bookings/%d/check-in", b), map[string]any{})
		return scalar[int64](e, "SELECT id FROM booking_guests WHERE booking_id = $1", b)
	}
	an := stay("P201", map[string]any{"full_name": "Trần An", "nationality": "VN", "id_type": "CCCD", "id_number": "034 099 009 984", "gender": "MALE", "date_of_birth": "1999-02-10",
		"id_issued_on": "2021-05-01", "id_issued_by": "Nơi cấp thử", "id_expiry": "2039-02-10", "permanent_address": "Số 1 đường Thử"})
	other := stay("P202", map[string]any{"full_name": "Giới Tính Khác", "nationality": "VN", "id_type": "CCCD", "id_number": "034099009985", "gender": "OTHER", "date_of_birth": "1999-02-10"})
	de := stay("P301", map[string]any{"full_name": "Anna Muller", "nationality": "DE", "id_type": "PASSPORT", "id_number": "c01x00t47", "gender": "FEMALE", "date_of_birth": "1990-01-05", "residence_permit_expiry": d.Add(60)})

	// Bốn mục mới của hồ sơ lưu và đọc lại được.
	guest := scalar[int64](e, "SELECT guest_id FROM booking_guests WHERE id = $1", an)
	private := e.must("GET", path("/guests/%d", guest), nil).(map[string]any)["private"].(map[string]any)
	for k, want := range map[string]string{"id_issued_on": "2021-05-01", "id_issued_by": "Nơi cấp thử", "id_expiry": "2039-02-10", "permanent_address": "Số 1 đường Thử"} {
		if private[k] != want {
			t.Errorf("%s = %v, cần %q", k, private[k], want)
		}
	}

	file := "/declarations/portal/file?who="
	cells := func(f *excelize.File, sheet string, want map[string]string) {
		t.Helper()
		for cell, v := range want {
			if got, err := f.GetCellValue(sheet, cell); err != nil || got != v {
				t.Errorf("%s!%s = %q %v, cần %q", sheet, cell, got, err, v)
			}
		}
	}
	vn := e.xlsx(fmt.Sprintf("%sVN&pick=%d:2", file, an))
	if got := strings.Join(vn.GetSheetList(), ","); got != "DS_KHACH_VIET_NAM_LUU_TRU,TINH_THANH,PHUONG_XA,DANH_MUC" {
		t.Error("tên sheet khách Việt sai:", got)
	}
	cells(vn, "DS_KHACH_VIET_NAM_LUU_TRU", map[string]string{"B2": "HỌ TÊN (*)", "S2": "GHI CHÚ", "A4": "[EXAMPLE]", "A5": "1", "B5": "Trần An", "C5": "10/02/1999", "D5": "M - Nam", "E5": "VNM - Viet Nam", "F5": "1 - Thẻ CCCD",
		"H5": "034099009984", "I5": "0912345678", "N5": d.VN(), "O5": d.Add(2).VN(), "P5": "P201", "Q5": "2 - Công tác"})
	foreign := e.xlsx(fmt.Sprintf("%sFOREIGN&pick=%d", file, de))
	if got := strings.Join(foreign.GetSheetList(), ","); got != "Lookup,KBTT" {
		t.Error("tên sheet khách nước ngoài sai:", got)
	}
	cells(foreign, "KBTT", map[string]string{"B3": "[TEST] SAMPLE", "B4": "Anna Muller", "C4": "05/01/1990", "D4": "D - Ngày", "E4": "F - Nữ", "F4": "D - Germany", "G4": "C01X00T47", "H4": "P301", "I4": d.VN(), "J4": d.Add(2).VN(), "K4": "", "L4": d.Add(60).VN()})

	refuse := func(q, want string) {
		t.Helper()
		if out := e.expect(400, "INVALID", "GET", file+q, nil); !strings.Contains(fmt.Sprint(out), want) {
			t.Errorf("%s: cần báo %q, được %v", q, want, out)
		}
	}
	refuse("VN&pick=", "Chưa chọn")
	refuse(fmt.Sprintf("VN&pick=%d", an), "lý do cư trú")
	refuse(fmt.Sprintf("VN&pick=%d:20", an), "lý do cư trú") // mục 20 cần nhập chữ, app không đưa ra
	refuse(fmt.Sprintf("FOREIGN&pick=%d", an), "đã thay đổi")
	refuse(fmt.Sprintf("VN&pick=%d:1,%d:1", an, an), "không hợp lệ")
	refuse(fmt.Sprintf("VN&pick=%d:1", other), "Nam hoặc Nữ")

	list := e.must("GET", "/declarations/portal?who=VN", nil).(map[string]any)
	if items := list["items"].([]any); len(items) != 2 || len(list["reasons"].([]any)) != 19 {
		t.Error("danh sách chọn khách sai:", list)
	}

	// Đánh dấu cả nhóm: một người đã khai rồi thì không đánh dấu ai.
	e.must("POST", "/declarations/declared", map[string]any{"ids": []int64{an}})
	e.expect(400, "INVALID", "POST", "/declarations/declared", map[string]any{"ids": []int64{an, de}})
	if n := scalar[int64](e, "SELECT count(*) FROM booking_guests WHERE declared_at IS NOT NULL"); n != 1 {
		t.Error("số khách đã khai báo phải là 1, được", n)
	}
	log := scalar[string](e, "SELECT string_agg(summary, '|') FROM audit_logs")
	if !strings.Contains(log, "Tải file cho cổng Bộ Công an: 1 khách Việt Nam") || strings.Contains(log, "034099009984") {
		t.Error("nhật ký sai:", log)
	}

	e.login("xem1", "VIEWER")
	e.sql("INSERT INTO role_permissions SELECT id, 'guests:declare' FROM roles WHERE code = 'VIEWER'")
	e.expect(403, "FORBIDDEN", "GET", "/declarations/portal?who=VN", nil)
	e.expect(403, "FORBIDDEN", "GET", fmt.Sprintf("%sVN&pick=%d:2", file, an), nil)
}

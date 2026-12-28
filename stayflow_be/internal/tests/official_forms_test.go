package tests

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func docText(t *testing.T, data []byte) string {
	t.Helper()
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		t.Fatal("không phải file Word:", err)
	}
	f, err := z.Open("word/document.xml")
	if err != nil {
		t.Fatal(err)
	}
	var b strings.Builder
	d := xml.NewDecoder(f)
	for {
		tok, err := d.Token()
		if err == io.EOF {
			return b.String()
		}
		if err != nil {
			t.Fatal("XML hỏng:", err)
		}
		if c, ok := tok.(xml.CharData); ok {
			b.WriteString(string(c) + "|")
		}
	}
}

// Phiếu theo mẫu nhà nước: khách Việt Nam vào CT14, khách nước ngoài vào NA17, và chữ của mẫu gốc còn nguyên.
func TestOfficialForms(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	vn := e.sampleStay("Nguyễn <Thử> & Con")
	d := day.Today()
	foreign := e.book("P302", "SHORT_TERM", d, d.Add(2), map[string]any{"guest": map[string]any{"full_name": "Emma Test", "nationality": "GB", "id_type": "PASSPORT", "id_number": "PP998877", "phone": secretPhone, "gender": "FEMALE", "date_of_birth": "1991-02-03",
		"residence_permit_type": "Thị thực DL", "visa_number": "VS112233", "visa_issued_by": "Cục QLXNC", "residence_permit_expiry": d.Add(60), "entry_date": d, "entry_gate": "Tân Sơn Nhất"}})
	e.must("POST", path("/bookings/%d/check-in", foreign), map[string]any{})
	e.must("PUT", "/config", e.config("declare.police", "", "Công an phường Thử"))
	stay := func(booking int64) int64 {
		return scalar[int64](e, "SELECT id FROM booking_guests WHERE booking_id = $1", booking)
	}
	word := func(q string) string {
		t.Helper()
		code, out := e.do("GET", "/declarations/form/word?"+q, nil)
		raw, _ := out["raw"].([]byte)
		if code != 200 {
			t.Fatal(q, code, out)
		}
		text := docText(t, raw)
		if strings.Contains(text, "{{") {
			t.Error(q, "còn ô chưa điền")
		}
		return text
	}
	has := func(text string, want ...string) {
		t.Helper()
		for _, w := range want {
			if !strings.Contains(text, w) {
				t.Errorf("phiếu thiếu %q", w)
			}
		}
	}
	days := "&from=" + string(d) + "&to=" + string(d)
	ct := word(path("form=CT14&id=%d", stay(vn)))
	has(ct, "PHIẾU THÔNG BÁO LƯU TRÚ", "116/2026/TT-BCA", "Nguyễn <Thử> & Con", secretID, "06/05/1990", "Phòng P301", "Công an phường Thử")
	na := word("form=NA17" + days)
	has(na, "PHIẾU KHAI BÁO TẠM TRÚ CHO NGƯỜI NƯỚC NGOÀI", "70/2026/TT-BCA", "Emma Test", "PP998877", "VS112233", "Tân Sơn Nhất", "Vương quốc Anh", "Công an phường Thử")
	if strings.Contains(na, secretID) || strings.Contains(word("form=CT14"+days), "PP998877") {
		t.Error("khách bị ghi nhầm mẫu")
	}
	e.expect(400, "INVALID", "GET", path("/declarations/form?form=NA17&id=%d", stay(vn)), nil)
	e.expect(400, "INVALID", "GET", "/declarations/form?form=XX", nil)
	log := scalar[string](e, "SELECT string_agg(summary, '|') FROM audit_logs WHERE action = 'EXPORT'")
	if !strings.Contains(log, "Tải phiếu CT14 cho 1 khách") || strings.Contains(log, secretID) {
		t.Error("nhật ký tải phiếu sai:", log)
	}

	// Mã hồ sơ là của Bộ Công an: app không tự sinh, ghi thêm sau được mà không đổi thời điểm đã khai báo.
	id := stay(vn)
	e.must("POST", path("/declarations/%d", id), map[string]any{"ref": ""})
	if ref := scalar[string](e, "SELECT declaration_ref FROM booking_guests WHERE id = $1", id); ref != "" {
		t.Error("app tự tạo mã hồ sơ:", ref)
	}
	at := scalar[time.Time](e, "SELECT declared_at FROM booking_guests WHERE id = $1", id)
	e.must("POST", path("/declarations/%d", id), map[string]any{"ref": "BCA-1"})
	if !at.Equal(scalar[time.Time](e, "SELECT declared_at FROM booking_guests WHERE id = $1", id)) || scalar[string](e, "SELECT declaration_ref FROM booking_guests WHERE id = $1", id) != "BCA-1" {
		t.Error("ghi mã sau phải giữ thời điểm khai báo")
	}

	e.login("xem1", "VIEWER")
	e.sql("INSERT INTO role_permissions SELECT id, 'guests:declare' FROM roles WHERE code = 'VIEWER'")
	for _, p := range []string{"/declarations/form", "/declarations/form/word"} {
		e.expect(403, "FORBIDDEN", "GET", p+"?form=CT14"+days, nil)
	}
}

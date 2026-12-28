package tests

import (
	"bytes"
	"context"
	"hash/fnv"
	"image"
	"image/color"
	"image/png"
	"os"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/legacy"
)

// oldData là một bản cũ thu nhỏ, do chính mã của bản cũ tạo ra với khách không có thật. File ảnh được vẽ tại chỗ theo tên.
func oldData(t *testing.T) *legacy.Dump {
	t.Helper()
	raw, err := os.ReadFile("../legacy/testdata/ban-cu.json")
	if err != nil {
		t.Fatal(err)
	}
	d, err := legacy.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	d.Open = func(name string) ([]byte, error) {
		if strings.HasSuffix(name, ".pdf") {
			return []byte("%PDF-1.4 " + name), nil
		}
		h := fnv.New32a()
		_, _ = h.Write([]byte(name))
		n := h.Sum32()
		img := image.NewRGBA(image.Rect(0, 0, 40, 30))
		for i := range 40 * 30 {
			img.Set(i%40, i/40, color.RGBA{uint8(n), uint8(n >> 8), uint8(n >> 16), 255})
		}
		var b bytes.Buffer
		err := png.Encode(&b, img)
		return b.Bytes(), err
	}
	return d
}

func (e *env) importOld(d *legacy.Dump, dryRun bool) *legacy.Report {
	e.Helper()
	r, err := legacy.Run(context.Background(), e.Pool, e.Service, d, dryRun)
	if err != nil {
		e.Fatal(err)
	}
	return r
}

func (e *env) storedFiles() int {
	list, err := os.ReadDir(e.Config.Storage.UploadDir)
	if err != nil {
		e.Fatal(err)
	}
	return len(list)
}

func TestImportOld(t *testing.T) {
	e := setup(t)
	// Chạy thử thì không để lại gì, kể cả file.
	if r := e.importOld(oldData(t), true); !r.OK {
		t.Fatal(r)
	}
	if n := scalar[int64](e, "SELECT (SELECT count(*) FROM bookings) + (SELECT count(*) FROM audit_logs WHERE action = 'IMPORT_OLD')"); n != 0 || e.storedFiles() != 0 {
		t.Fatal("chạy thử mà vẫn lưu:", n, e.storedFiles())
	}
	r := e.importOld(oldData(t), false)
	if !r.OK || e.storedFiles() == 0 {
		t.Fatal(r)
	}
	if _, err := legacy.Run(context.Background(), e.Pool, e.Service, oldData(t), false); err == nil {
		t.Fatal("chuyển được hai lần")
	}
	// Vào bằng mật khẩu bản cũ; tài khoản tạo sẵn bị khóa.
	e.expect(401, "WRONG_LOGIN", "POST", "/auth/login", map[string]any{"username": "manage", "password": "manage@12345"})
	e.must("POST", "/auth/login", map[string]any{"username": "quanly1", "password": "mat-khau-thu-1"})

	for sql, want := range map[string]int64{
		"SELECT total - paid FROM invoices WHERE number = 'HD2611002'":                                                                                         9_260_000,
		"SELECT count(*) FROM invoices WHERE kind = 'STAY' AND status = 'VOID'":                                                                                3,
		"SELECT count(*) FROM maintenances WHERE room_id IS NULL":                                                                                              1,
		"SELECT count(*) FROM payments WHERE method NOT IN ('CASH','TRANSFER','CARD','OTA','DEPOSIT')":                                                         0,
		"SELECT count(*) FROM deposit_entries WHERE type = 'APPLIED' AND payment_id IS NULL":                                                                   0,
		"SELECT count(*) FROM invoice_items WHERE description ~ '(, tính \\d|\\d đến \\d| x\\d+$)'":                                                            0, // còn chữ kiểu cũ thì phiếu tiếng Anh không dịch được
		"SELECT count(*) FROM meter_readings r JOIN invoices i ON i.last_reading_id = r.id WHERE r.booking_id <> i.booking_id":                                 0,
		"SELECT count(*) FROM lookups WHERE kind = 'SOURCE' AND code = 'AIRBNB' AND code_prefix = 'AIR'":                                                       1,
		"SELECT count(*) FROM lookups WHERE kind = 'ROOM_TYPE' AND name_vi = 'Căn góc'":                                                                        1,
		"SELECT count(*) FROM audit_logs a WHERE entity = 'bookings' AND entity_id <> '' AND NOT EXISTS (SELECT 1 FROM bookings WHERE id::text = a.entity_id)": 0,
	} {
		if got := scalar[int64](e, sql); got != want {
			t.Errorf("%s = %d, cần %d", sql, got, want)
		}
	}
	// Số giấy tờ và mã cửa mở lại được đúng số.
	guest := scalar[int64](e, "SELECT id FROM guests WHERE id_number_enc IS NOT NULL ORDER BY id LIMIT 1")
	number := e.must("GET", path("/guests/%d", guest), nil).(map[string]any)["private"].(map[string]any)["id_number"]
	old := ""
	for _, g := range oldData(t).Tables["Guest"] {
		if g["idNumber"] != "" {
			old = g["idNumber"].(string)
			break
		}
	}
	if number != old {
		t.Error("số giấy tờ không còn đúng")
	}
	room := scalar[int64](e, "SELECT id FROM rooms WHERE door_code_enc IS NOT NULL")
	if code := e.must("GET", path("/rooms/%d/door-code", room), nil); code == nil {
		t.Error("không mở được mã cửa")
	}
	// Phiếu gộp tháng 11 và 12: cả hai tháng đều tính là đã lập.
	id := scalar[int64](e, "SELECT booking_id FROM invoices WHERE number = 'HD2611001'")
	for _, month := range []string{"2026-11-01", "2026-12-01"} {
		found := false
		for _, r := range e.must("GET", "/monthly?month="+month, nil).([]any) {
			if m := r.(map[string]any); m["booking_id"] == float64(id) {
				found = m["billed"] == true
			}
		}
		if !found {
			t.Error("tháng", month, "phải là đã lập phiếu")
		}
	}
}

// Dữ liệu cũ tự mâu thuẫn thì không được ghi gì.
func TestImportOldMismatch(t *testing.T) {
	e := setup(t)
	d := oldData(t)
	for _, i := range d.Tables["InvoiceItem"] {
		i["amount"] = i["quantity"] // tiền từng dòng không còn cộng ra tổng của phiếu
		break
	}
	if r := e.importOld(d, false); r.OK || !strings.Contains(r.String(), "LỆCH") {
		t.Fatal("lệch tiền mà vẫn báo khớp")
	}
	if n := scalar[int64](e, "SELECT count(*) FROM bookings"); n != 0 || e.storedFiles() != 0 {
		t.Fatal("lệch tiền mà vẫn lưu:", n)
	}
}

package backup

import (
	"bytes"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/xuri/excelize/v2"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
)

// Mở bản sao lưu ra file đọc được, không cần database và không cần app đang chạy.

// titles: tên trang tiếng Việt trong file Excel, theo thứ tự hay xem. Bảng không có ở đây vẫn được ghi, mang tên gốc.
var titles = [][2]string{{"guests", "Khách"}, {"bookings", "Đặt phòng"}, {"booking_guests", "Khách ở cùng"}, {"rooms", "Phòng"}, {"invoices", "Hóa đơn"}, {"invoice_items", "Dòng hóa đơn"}, {"payments", "Khoản thu"},
	{"deposit_entries", "Sổ cọc"}, {"expenses", "Chi phí"}, {"meter_readings", "Chỉ số điện nước"}, {"products", "Sản phẩm kho"}, {"stock_movements", "Nhập xuất kho"}, {"services", "Dịch vụ"}, {"maintenances", "Bảo trì"},
	{"booking_requests", "Yêu cầu đặt phòng"}, {"posts", "Bài viết"}, {"faqs", "Câu hỏi hay gặp"}, {"files", "File đính kèm"}, {"users", "Tài khoản"}, {"audit_logs", "Nhật ký"}}

// sealed: cột mã hóa trong database và ngữ cảnh lúc mã hóa (xem guest.go, room.go trong internal/service).
var sealed = map[string]func(id string) string{
	"guests.id_number_enc":           func(string) string { return "guest-id-number" },
	"guests.visa_number_enc":         func(string) string { return "guest-visa-number" },
	"visitors.id_number_enc":         func(string) string { return "visitor-id-number" },
	"contract_settings.owner_id_enc": func(string) string { return "contract-owner-id" },
	"rooms.door_code_enc":            func(id string) string { return "door:" + id },
}

// hidden: chỉ dùng để đăng nhập hoặc mở link, xem không để làm gì mà lộ thì hại.
var hidden = []string{"users.password_hash", "users.totp_enc", "users.totp_pending", "users.recovery_hashes", "visitors.id_number_hash", "guests.id_number_hash", "guest_links.token_hash", "guest_links.token_enc"}

var fileID = regexp.MustCompile(`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`)

type Opened struct {
	Manifest      Manifest
	Photos        int
	MissingPhotos int
	Excel, SQL    string
	Folder        string
}

// OpenFile giải mã một file trong kho ảnh (tên file là mã ảnh), trả về đường dẫn ảnh xem được.
func OpenFile(master []byte, path, out string) (string, error) {
	id := fileID.FindString(filepath.Base(path))
	if id == "" {
		return "", errors.New("tên file phải còn mã gốc, dạng 701cd60c-9f3b-…, vì mã này cần để giải mã")
	}
	box, err := cryptox.NewBox(master, "files")
	if err != nil {
		return "", err
	}
	return openPhoto(box, path, id, filepath.Join(out, id))
}

func openPhoto(box *cryptox.Box, path, id, to string) (string, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	plain, err := box.Open(raw, id)
	if err != nil {
		return "", err
	}
	ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf"}[http.DetectContentType(plain)]
	if err := os.MkdirAll(filepath.Dir(to), 0o700); err != nil {
		return "", err
	}
	return to + ext, os.WriteFile(to+ext, plain, 0o600)
}

// Open giải mã bản sao lưu .sfb thành một file Excel để xem, một file SQL để nạp vào database, và các ảnh. photoDirs là những nơi có thể chứa thư mục ảnh đi kèm.
func Open(master []byte, path, out string, photoDirs []string) (*Opened, error) {
	box, e1 := cryptox.NewBox(master, "backup")
	pii, e2 := cryptox.NewBox(master, "pii")
	photos, e3 := cryptox.NewBox(master, "files")
	if err := errors.Join(e1, e2, e3); err != nil {
		return nil, err
	}
	man, data, err := (&Manager{box: box}).read(path)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(out, 0o700); err != nil {
		return nil, err
	}
	res := &Opened{Manifest: man, Folder: out, Excel: filepath.Join(out, "du-lieu.xlsx"), SQL: filepath.Join(out, "du-lieu.sql")}
	if err := writeExcel(res.Excel, man, data, pii); err != nil {
		return nil, err
	}
	if err := writeSQL(res.SQL, man, data); err != nil {
		return nil, err
	}
	cols := man.Columns["files"]
	for _, r := range rows(data["files"]) {
		get := func(name string) string {
			if i := slices.Index(cols, name); i >= 0 && i < len(r) && r[i] != nil {
				return *r[i]
			}
			return ""
		}
		id, owner := get("id"), "khac"
		// Tên file chỉ mang mã khách, không mang tên hay số giấy tờ.
		for _, o := range [][2]string{{"guest_id", "khach"}, {"booking_id", "dat-phong"}, {"room_id", "phong"}, {"site_slot", "trang-gioi-thieu"}} {
			if v := get(o[0]); v != "" {
				owner = o[1] + "-" + v
			}
		}
		if !fileID.MatchString(id) {
			continue
		}
		kind := strings.NewReplacer("ID_FRONT", "mat-truoc", "ID_BACK", "mat-sau", "CONTRACT", "hop-dong", "ROOM_SMALL", "anh-nho", "ROOM", "anh", "SITE_SMALL", "anh-nho", "SITE", "anh").Replace(get("kind"))
		to, found := filepath.Join(out, "anh", filepath.Base(owner)+"-"+kind+"-"+id[:8]), false
		for _, dir := range photoDirs {
			for _, name := range []string{id, id + ".deleted"} {
				if _, err := os.Stat(filepath.Join(dir, name)); err != nil || found {
					continue
				}
				if _, err := openPhoto(photos, filepath.Join(dir, name), id, to); err != nil {
					return nil, fmt.Errorf("ảnh %s: %w", id, err)
				}
				found = true
			}
		}
		if found {
			res.Photos++
		} else {
			res.MissingPhotos++
		}
	}
	return res, nil
}

// rows đọc định dạng COPY dạng chữ của PostgreSQL: cột cách nhau bằng tab, \N là trống.
func rows(raw []byte) (out [][]*string) {
	unescape := strings.NewReplacer(`\\`, `\`, `\t`, "\t", `\n`, "\n", `\r`, "\r", `\b`, "\b", `\f`, "\f", `\v`, "\v")
	for line := range bytes.Lines(raw) {
		var row []*string
		for _, cell := range strings.Split(strings.TrimSuffix(string(line), "\n"), "\t") {
			if cell == `\N` {
				row = append(row, nil)
				continue
			}
			v := unescape.Replace(cell)
			row = append(row, &v)
		}
		out = append(out, row)
	}
	return out
}

func writeExcel(path string, man Manifest, data map[string][]byte, pii *cryptox.Box) error {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	head, err := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true, Color: "FFFFFF"}, Fill: excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{"1F5C4A"}}})
	if err != nil {
		return err
	}
	const index = "Mục lục"
	if err := f.SetSheetName("Sheet1", index); err != nil {
		return err
	}
	order := slices.Clone(titles)
	for _, t := range Tables {
		if !slices.ContainsFunc(titles, func(x [2]string) bool { return x[0] == t }) {
			order = append(order, [2]string{t, t})
		}
	}
	list := [][]any{{"Trang", "Tên bảng trong database", "Số dòng"}}
	for _, t := range order {
		table, title := t[0], t[1]
		cols, ok := man.Columns[table]
		if _, has := data[table]; !ok || !has {
			continue
		}
		body, err := cells(table, cols, rows(data[table]), pii)
		if err != nil {
			return err
		}
		if _, err := f.NewSheet(title); err != nil {
			return err
		}
		if err := writeSheet(f, title, head, body, 20); err != nil {
			return err
		}
		list = append(list, []any{title, table, len(body) - 1})
	}
	if err := writeSheet(f, index, head, list, 30); err != nil {
		return err
	}
	for i := 2; i <= len(list); i++ {
		at := fmt.Sprintf("A%d", i)
		if err := f.SetCellHyperLink(index, at, fmt.Sprintf("'%s'!A1", list[i-1][0]), "Location"); err != nil {
			return err
		}
	}
	b, err := f.WriteToBuffer()
	if err != nil {
		return err
	}
	return os.WriteFile(path, b.Bytes(), 0o600)
}

var number = regexp.MustCompile(`^-?(0|[1-9]\d{0,14})(\.\d+)?$`)

// cells bỏ cột ẩn, giải mã cột mã hóa. Dòng đầu là tên cột.
func cells(table string, cols []string, data [][]*string, pii *cryptox.Box) ([][]any, error) {
	var keep []int
	head := []any{}
	for i, c := range cols {
		if !slices.Contains(hidden, table+"."+c) {
			keep, head = append(keep, i), append(head, strings.TrimSuffix(c, "_enc"))
		}
	}
	out := [][]any{head}
	id := slices.Index(cols, "id")
	for _, r := range data {
		if len(r) != len(cols) {
			return nil, fmt.Errorf("bảng %s có dòng sai số cột", table)
		}
		row := make([]any, 0, len(keep))
		for _, i := range keep {
			if r[i] == nil {
				row = append(row, nil)
				continue
			}
			v := *r[i]
			if context := sealed[table+"."+cols[i]]; context != nil {
				raw, err := hex.DecodeString(strings.TrimPrefix(v, `\x`))
				if err != nil {
					return nil, err
				}
				plain, err := pii.Open(raw, context(*r[id]))
				if err != nil {
					return nil, fmt.Errorf("bảng %s, cột %s: %w", table, cols[i], err)
				}
				row = append(row, string(plain)) // luôn là chữ, để CCCD không mất số 0 đầu
				continue
			}
			if number.MatchString(v) && cols[i] != "phone" {
				var n float64
				if _, err := fmt.Sscan(v, &n); err == nil {
					row = append(row, n)
					continue
				}
			}
			if r := []rune(v); len(r) > excelize.TotalCellChars {
				v = string(r[:excelize.TotalCellChars])
			}
			row = append(row, v) // ghi dạng chữ, nội dung bắt đầu bằng = không chạy như công thức
		}
		out = append(out, row)
	}
	return out, nil
}

func writeSheet(f *excelize.File, name string, head int, body [][]any, width float64) error {
	w, err := f.NewStreamWriter(name)
	if err != nil {
		return err
	}
	if err := errors.Join(w.SetColWidth(1, max(len(body[0]), 1), width), w.SetPanes(&excelize.Panes{Freeze: true, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})); err != nil {
		return err
	}
	for i, r := range body {
		if i == 0 {
			for j := range r {
				r[j] = excelize.Cell{StyleID: head, Value: r[j]}
			}
		}
		if err := w.SetRow(fmt.Sprintf("A%d", i+1), r); err != nil {
			return err
		}
	}
	return w.Flush()
}

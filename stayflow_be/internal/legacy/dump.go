// Package legacy chuyển dữ liệu của bản StayFlow cũ (Next.js, SQLite) sang bản này. Bản cũ chỉ được đọc, không bao giờ bị sửa.
package legacy

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

//go:embed dump.mjs
var dumpScript string

// Dump là toàn bộ dữ liệu bản cũ, giữ nguyên tên bảng và tên cột của bản cũ. Open đọc một file ảnh hoặc hợp đồng.
type Dump struct {
	Tables map[string][]map[string]any `json:"tables"`
	Open   func(path string) ([]byte, error)
}

// Các bảng của lần nâng cấp cuối cùng ở bản cũ. Thiếu nghĩa là bản cũ chưa được mở lại sau khi cập nhật.
var needed = []string{"User", "Setting", "Room", "Guest", "Booking", "BookingRoom", "Invoice", "Payment", "DepositEntry", "TaxForm", "RoomAsset", "LeaseRenewal", "DataRequest"}

// Read đọc thư mục data của bản cũ.
func Read(ctx context.Context, dir string) (*Dump, error) {
	file := filepath.Join(dir, "stayflow.db")
	if _, err := os.Stat(file); err != nil {
		return nil, fmt.Errorf("không thấy file stayflow.db trong %s. Hãy chỉ đúng thư mục data của bản cũ", dir)
	}
	node, err := exec.LookPath("node")
	if err != nil {
		return nil, errors.New("cần Node.js 24 trở lên để đọc dữ liệu bản cũ")
	}
	cmd := exec.CommandContext(ctx, node, "--no-warnings", "--input-type=module", "-", file)
	cmd.Stdin = strings.NewReader(dumpScript)
	var out, problem bytes.Buffer
	cmd.Stdout, cmd.Stderr = &out, &problem
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("không đọc được dữ liệu bản cũ: %w\n%s", err, problem.String())
	}
	d, err := Parse(out.Bytes())
	if err != nil {
		return nil, err
	}
	uploads, err := os.OpenRoot(filepath.Join(dir, "uploads"))
	if errors.Is(err, os.ErrNotExist) {
		d.Open = func(string) ([]byte, error) { return nil, os.ErrNotExist }
		return d, nil
	}
	if err != nil {
		return nil, err
	}
	d.Open = func(path string) ([]byte, error) { return uploads.ReadFile(filepath.FromSlash(path)) } // không ra ngoài thư mục uploads được
	return d, nil
}

// Parse đọc JSON do dump.mjs in ra.
func Parse(raw []byte) (*Dump, error) {
	d := &Dump{}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(d); err != nil {
		return nil, err
	}
	for _, t := range needed {
		if _, ok := d.Tables[t]; !ok {
			return nil, fmt.Errorf("dữ liệu cũ thiếu bảng %s. Hãy mở bản cũ một lần để nó tự nâng cấp, tắt đi, rồi chạy lại", t)
		}
	}
	return d, nil
}

// row là một dòng của bản cũ. Sai tên cột hay sai kiểu thì ghi lỗi vào bad thay vì âm thầm ra số 0.
type row struct {
	table string
	cells map[string]any
	bad   *error
}

func (d *Dump) rows(table string, bad *error) []row {
	out := make([]row, len(d.Tables[table]))
	for i, cells := range d.Tables[table] {
		out[i] = row{table, cells, bad}
	}
	return out
}

func (r row) fail(column string, why any) {
	if *r.bad == nil {
		*r.bad = fmt.Errorf("dữ liệu cũ, bảng %s dòng %v, cột %s: %v", r.table, r.cells["id"], column, why)
	}
}

func (r row) get(column string) any {
	v, ok := r.cells[column]
	if !ok {
		r.fail(column, "không có cột này")
	}
	return v
}

func (r row) str(column string) string {
	switch v := r.get(column).(type) {
	case nil:
		return ""
	case string:
		return v
	default:
		r.fail(column, "không phải chữ")
		return ""
	}
}

func (r row) floatOrNil(column string) *float64 {
	v := r.get(column)
	if v == nil {
		return nil
	}
	n, ok := v.(json.Number)
	if !ok {
		r.fail(column, "không phải số")
		return nil
	}
	f, err := n.Float64()
	if err != nil {
		r.fail(column, err)
	}
	return &f
}

func (r row) float(column string) float64 {
	if f := r.floatOrNil(column); f != nil {
		return *f
	}
	return 0
}

func (r row) intOrNil(column string) *int64 {
	f := r.floatOrNil(column)
	if f == nil {
		return nil
	}
	n := int64(*f)
	if float64(n) != *f {
		r.fail(column, "không phải số nguyên")
	}
	return &n
}

func (r row) int(column string) int64 {
	if n := r.intOrNil(column); n != nil {
		return *n
	}
	return 0
}

func (r row) yes(column string) bool { return r.int(column) != 0 }

func (r row) dayOrNil(column string) *day.Day {
	s := r.str(column)
	if s == "" {
		return nil
	}
	d, err := day.Parse(s)
	if err != nil {
		r.fail(column, err)
		return nil
	}
	return &d
}

func (r row) day(column string) day.Day {
	if d := r.dayOrNil(column); d != nil {
		return *d
	}
	r.fail(column, "thiếu ngày")
	return ""
}

// timeOrNil: Prisma ghi thời điểm dạng ISO, giá trị mặc định của SQLite thì không có múi giờ (giờ UTC), còn bản rất cũ có thể ghi số mili giây.
func (r row) timeOrNil(column string) *time.Time {
	switch v := r.get(column).(type) {
	case nil:
		return nil
	case json.Number:
		ms, err := v.Int64()
		if err != nil {
			r.fail(column, err)
			return nil
		}
		t := time.UnixMilli(ms)
		return &t
	case string:
		for _, layout := range []string{time.RFC3339Nano, "2006-01-02 15:04:05.999999999"} {
			if t, err := time.Parse(layout, v); err == nil {
				return &t
			}
		}
	}
	r.fail(column, "không đọc được thời điểm")
	return nil
}

func (r row) time(column string) time.Time {
	if t := r.timeOrNil(column); t != nil {
		return *t
	}
	r.fail(column, "thiếu thời điểm")
	return time.Time{}
}

func (r row) json(column string, into any) {
	if s := r.str(column); s != "" {
		if err := json.Unmarshal([]byte(s), into); err != nil {
			r.fail(column, err)
		}
	}
}

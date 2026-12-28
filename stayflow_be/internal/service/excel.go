package service

import (
	"archive/zip"
	"bytes"
	"context"
	"fmt"
	"io"
	"math"
	"strings"
	"time"

	"github.com/xuri/excelize/v2"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// File này chỉ lo phần TRÌNH BÀY file Excel; dữ liệu của từng file nằm ở exports.go.

const (
	inkColor, mutedColor             = "22302B", "66736E"
	deepGreen, headGreen             = "17483A", "1F5C4A"
	zebraFill, totalFill, borderLine = "F3F8F5", "DFECE5", "D3DDD8"

	fmtText    = "@"
	fmtMoney   = `#,##0 "₫"`
	fmtInt     = "#,##0"
	fmtDecimal = "#,##0.##"
	fmtSigned  = "+#,##0;-#,##0;0"
	fmtPercent = "0.0%"
	fmtDay     = "dd/mm/yyyy"
	fmtMonth   = "mm/yyyy"
	fmtTime    = "dd/mm/yyyy hh:mm"
)

// tag là ô trạng thái: luôn có chữ, màu nền chỉ để nhìn nhanh.
type tag struct{ text, tone string }

var tones = map[string][2]string{ // màu chữ, màu nền
	"ready": {"17603F", "DDF0E6"}, "occupied": {"1D4E89", "DFEAF7"}, "dirty": {"805300", "FBEFD5"},
	"maintenance": {"A3261B", "FAE2DF"}, "neutral": {"55605B", "E9ECEA"},
}

type column struct {
	name   string
	width  float64
	fmt    string // định dạng số; để trống với chữ và ngày giờ
	group  string // các cột liền nhau cùng group có chung một ô tiêu đề phía trên
	sum    bool   // cộng ở dòng tổng
	center bool
}

type sheet struct {
	name, title, subtitle string
	notes                 []string
	cols                  []column
	rows                  [][]any
	fixed                 map[int]any // ô ở dòng tổng không cộng được, VD công suất; khóa là thứ tự cột từ 0
	skipCol               int         // dòng có ô này bằng skipText không được cộng vào tổng
	skipText              string
	sign                  []string // người ký, VD "Người lập"; bên trái là người xuất file
}

// placed cho biết bảng nằm ở đâu, để biểu đồ và công thức trỏ tới.
type placed struct{ head, first, last, total int }

type look struct {
	size                         float64
	bold, italic, wrap           bool
	color, fill, fmt, h, v, edge string
}

type book struct {
	f                    *excelize.File
	styles               map[look]int
	name, address, phone string
	by                   string
	at                   time.Time
	sheets               int
	err                  error
}

func (s *Service) newBook(ctx context.Context, actor *Actor) (*book, error) {
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return nil, err
	}
	b := &book{f: excelize.NewFile(), styles: map[look]int{}, name: c.PropertyName, address: c.PropertyAddress, phone: c.ContactPhone, by: actor.FullName, at: time.Now().In(day.VN)}
	b.check(b.f.SetDocProps(&excelize.DocProperties{Creator: "StayFlow", Title: c.PropertyName, Language: "vi-VN"}))
	b.check(b.f.SetCalcProps(&excelize.CalcPropsOptions{FullCalcOnLoad: ptr(true)}))
	return b, nil
}

// check giữ lỗi đầu tiên; bytes() trả nó ra, nên các bước vẽ ở giữa không phải kiểm từng dòng.
func (b *book) check(err error) {
	if b.err == nil {
		b.err = err
	}
}

func (b *book) style(l look) int {
	if id, ok := b.styles[l]; ok {
		return id
	}
	if l.size == 0 {
		l.size = 11
	}
	st := &excelize.Style{Font: &excelize.Font{Family: "Calibri", Size: l.size, Bold: l.bold, Italic: l.italic, Color: or(l.color, inkColor)},
		Alignment: &excelize.Alignment{Horizontal: l.h, Vertical: or(l.v, "center"), WrapText: l.wrap}}
	if l.h == "left" || l.h == "right" {
		st.Alignment.Indent = 1
	}
	if l.fill != "" {
		st.Fill = excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{l.fill}}
	}
	if l.fmt != "" {
		st.CustomNumFmt = ptr(l.fmt)
	}
	switch l.edge {
	case "cell", "head":
		color := borderLine
		if l.edge == "head" {
			color = "4C8371"
		}
		for _, side := range []string{"left", "right", "top", "bottom"} {
			st.Border = append(st.Border, excelize.Border{Type: side, Color: color, Style: 1})
		}
	case "total":
		st.Border = []excelize.Border{{Type: "top", Color: headGreen, Style: 2}, {Type: "bottom", Color: headGreen, Style: 2}}
	case "under":
		st.Border = []excelize.Border{{Type: "bottom", Color: headGreen, Style: 2}}
	}
	id, err := b.f.NewStyle(st)
	b.check(err)
	b.styles[l] = id
	return id
}

func or(a, b string) string {
	if a != "" {
		return a
	}
	return b
}

func cellName(col, row int) string { v, _ := excelize.CoordinatesToCellName(col, row); return v }
func colName(col int) string       { v, _ := excelize.ColumnNumberToName(col); return v }

// put ghi một ô. Chữ luôn ghi dạng chữ: số giấy tờ giữ số 0 ở đầu, và nội dung bắt đầu bằng "=" không thành công thức.
func (b *book) put(name string, col, row int, v any, l look) {
	cell := cellName(col, row)
	switch v := v.(type) {
	case nil:
	case string:
		b.check(b.f.SetCellStr(name, cell, v))
	case time.Time:
		// Excel không có múi giờ: ghi đúng giờ Việt Nam đọc trên đồng hồ.
		t := v.In(day.VN)
		b.check(b.f.SetCellValue(name, cell, time.Date(t.Year(), t.Month(), t.Day(), t.Hour(), t.Minute(), 0, 0, time.UTC)))
	default:
		b.check(b.f.SetCellValue(name, cell, v))
	}
	b.check(b.f.SetCellStyle(name, cell, cell, b.style(l)))
}

// span ghi vào một dải ô gộp trên một dòng.
func (b *book) span(name string, from, to, row int, v any, l look) {
	b.put(name, from, row, v, l)
	if to > from {
		b.check(b.f.SetCellStyle(name, cellName(from, row), cellName(to, row), b.style(l)))
		b.check(b.f.MergeCell(name, cellName(from, row), cellName(to, row)))
	}
}

// formula ghi công thức kèm kết quả đã tính, để trình xem trước không biết tính vẫn hiện đúng số.
func (b *book) formula(name string, col, row int, formula string, cached any, l look) {
	b.put(name, col, row, cached, l)
	b.check(b.f.SetCellFormula(name, cellName(col, row), formula))
}

func (b *book) height(name string, row int, h float64) {
	b.check(b.f.SetRowHeight(name, row, min(h, 400)))
}

// lines ước lượng số dòng chữ sau khi tự xuống dòng; Excel không tự giãn được ô gộp nên phải tính trước.
func lines(text string, width, size float64) float64 {
	n := 0.0
	for _, p := range strings.Split(text, "\n") {
		fill := float64(len([]rune(p))) * size / 11 * 0.95 / max(width-1.5, 1)
		if fill > 1 { // xuống dòng theo từ nên mỗi dòng bỏ phí một ít
			fill *= 1.12
		}
		n += max(math.Ceil(fill), 1)
	}
	return n
}

func (b *book) addSheet(name string, widths []float64) {
	if b.sheets == 0 {
		b.check(b.f.SetSheetName("Sheet1", name))
	} else {
		_, err := b.f.NewSheet(name)
		b.check(err)
	}
	b.sheets++
	for i, w := range widths {
		b.check(b.f.SetColWidth(name, colName(i+1), colName(i+1), w))
	}
	b.check(b.f.SetSheetView(name, 0, &excelize.ViewOptions{ShowGridLines: ptr(false)}))
}

// split tìm chỗ chia các cột thành hai phần sát tỷ lệ share nhất; trả về cột cuối của phần trái.
func split(widths []float64, share float64) int {
	total, left, best := 0.0, 0.0, 1
	for _, w := range widths {
		total += w
	}
	gap := total
	for i, w := range widths[:len(widths)-1] {
		left += w
		if d := math.Abs(left - total*share); d < gap {
			gap, best = d, i+1
		}
	}
	return best
}

// letterhead vẽ phần đầu thư, tên và khoảng thời gian; trả về dòng trống kế tiếp.
func (b *book) letterhead(name, title, subtitle string, notes []string, widths []float64) int {
	n, mid, full := len(widths), split(widths, 0.6), 0.0
	left := 0.0
	for i, w := range widths {
		full += w
		if i < mid {
			left += w
		}
	}
	contact := b.address
	if b.phone != "" {
		contact = strings.TrimPrefix(contact+"  |  ĐT: "+b.phone, "  |  ")
	}
	b.span(name, 1, mid, 1, b.name, look{size: 13, bold: true, color: deepGreen, h: "left", wrap: true})
	b.span(name, mid+1, n, 1, "Người xuất: "+b.by, look{size: 9, color: mutedColor, h: "right", wrap: true})
	b.height(name, 1, max(20, 17*lines(b.name, left, 14), 13*lines("Người xuất: "+b.by, full-left, 9)))
	b.span(name, 1, mid, 2, contact, look{size: 9, color: mutedColor, h: "left", wrap: true, edge: "under"})
	when := "Lúc " + b.at.Format("15:04, 02/01/2006")
	b.span(name, mid+1, n, 2, when, look{size: 9, color: mutedColor, h: "right", wrap: true, edge: "under"})
	b.height(name, 2, max(17, 13*max(lines(contact, left, 9), lines(when, full-left, 9))+3))
	b.span(name, 1, n, 3, title, look{size: 17, bold: true, color: deepGreen, h: "center", v: "bottom", wrap: true})
	b.height(name, 3, 25*lines(title, full, 20)+7)
	b.span(name, 1, n, 4, subtitle, look{size: 11, italic: true, color: mutedColor, h: "center", wrap: true})
	b.height(name, 4, 16*lines(subtitle, full, 11)+3)
	row := 5
	for _, note := range notes {
		b.span(name, 1, n, row, note, look{size: 9.5, color: mutedColor, h: "left", wrap: true})
		b.height(name, row, 13*lines(note, full, 9.5)+3)
		row++
	}
	b.height(name, row, 6)
	return row + 1
}

// page đặt khổ in: A4, vừa bề ngang, lặp lại tiêu đề bảng, chân trang có số trang.
func (b *book) page(name string, landscape bool, headFrom, headTo int) {
	side, pagesTall := "portrait", 0
	if landscape {
		side = "landscape"
	}
	if headFrom == 0 {
		pagesTall = 1
	} else {
		b.check(b.f.SetDefinedName(&excelize.DefinedName{Name: "_xlnm.Print_Titles", RefersTo: fmt.Sprintf("'%s'!$%d:$%d", name, headFrom, headTo), Scope: name}))
	}
	b.check(b.f.SetSheetProps(name, &excelize.SheetPropsOptions{FitToPage: ptr(true), TabColorRGB: ptr(headGreen)}))
	b.check(b.f.SetPageLayout(name, &excelize.PageLayoutOptions{Size: ptr(9), Orientation: &side, FitToWidth: ptr(1), FitToHeight: &pagesTall}))
	b.check(b.f.SetPageMargins(name, &excelize.PageLayoutMarginsOptions{Left: ptr(0.4), Right: ptr(0.4), Top: ptr(0.5), Bottom: ptr(0.6), Header: ptr(0.25), Footer: ptr(0.3), Horizontally: ptr(true)}))
	owner := []rune(b.name)
	owner = owner[:min(len(owner), 60)] // chân trang tối đa 255 ký tự
	b.check(b.f.SetHeaderFooter(name, &excelize.HeaderFooterOptions{OddFooter: "&L&8 " + strings.ReplaceAll(string(owner), "&", "&&") + "&C&8 " + name + "&R&8 Trang &P / &N"}))
}

// cellLook chọn cách hiện theo kiểu dữ liệu của ô.
func cellLook(v any, c column, zebra bool) (any, look) {
	l := look{edge: "cell", wrap: true, h: "left"}
	if zebra {
		l.fill = zebraFill
	}
	date := func(d day.Day) (any, look) {
		l.h, l.fmt = "center", or(c.fmt, fmtDay)
		if d == "" {
			return nil, l
		}
		return d.Start(), l
	}
	switch v := v.(type) {
	case string:
		l.fmt = fmtText
		if c.center {
			l.h = "center"
		}
		return v, l
	case tag:
		l.h, l.bold = "center", true
		if t, ok := tones[v.tone]; ok {
			l.color, l.fill = t[0], t[1]
		}
		return v.text, l
	case day.Day:
		return date(v)
	case *day.Day:
		if v == nil {
			return date("")
		}
		return date(*v)
	case time.Time:
		l.h, l.fmt = "center", fmtTime
		return v, l
	case *time.Time:
		l.h, l.fmt = "center", fmtTime
		if v == nil {
			return nil, l
		}
		return *v, l
	}
	l.h, l.fmt, l.wrap = "right", numFmt(c.fmt, v), false
	if c.center {
		l.h = "center"
	}
	return v, l
}

// numFmt: số lẻ chỉ hiện phần lẻ khi có, vì "#,##0.##" hiện số tròn thành "1.".
func numFmt(format string, v any) string {
	if format == fmtDecimal && toFloat(v) == math.Trunc(toFloat(v)) {
		return fmtInt
	}
	return or(format, fmtInt)
}

func toFloat(v any) float64 {
	switch v := v.(type) {
	case int:
		return float64(v)
	case int32:
		return float64(v)
	case int64:
		return float64(v)
	case float64:
		return v
	}
	return 0
}

// table vẽ trọn một trang: đầu thư, bảng, dòng tổng, chữ ký.
func (b *book) table(s sheet) placed {
	widths, full, grouped, summed := make([]float64, len(s.cols)), 0.0, false, false
	for i, c := range s.cols {
		widths[i] = c.width
		full += c.width
		grouped = grouped || c.group != ""
		summed = summed || c.sum
	}
	b.addSheet(s.name, widths)
	head := b.letterhead(s.name, s.title, s.subtitle, s.notes, widths)
	top := head
	if grouped {
		head++
		b.height(s.name, top, 20)
	}
	headLook := look{size: 10.5, bold: true, color: "FFFFFF", fill: headGreen, h: "center", wrap: true, edge: "head"}
	groupLook := headLook
	groupLook.fill = deepGreen
	tall := 1.0
	for i := 0; i < len(s.cols); i++ {
		c := s.cols[i]
		need := lines(c.name, c.width-1.5, 11.5) // chừa chỗ cho nút lọc ở góc phải
		if grouped && c.group == "" {
			need-- // ô này cao cả hai dòng tiêu đề
		}
		tall = max(tall, need)
		b.put(s.name, i+1, head, c.name, headLook)
		if !grouped {
			continue
		}
		if c.group == "" {
			b.put(s.name, i+1, top, c.name, headLook)
			b.check(b.f.MergeCell(s.name, cellName(i+1, top), cellName(i+1, head)))
		} else if i == 0 || s.cols[i-1].group != c.group {
			end := i
			for end+1 < len(s.cols) && s.cols[end+1].group == c.group {
				end++
			}
			b.span(s.name, i+1, end+1, top, c.group, groupLook)
		}
	}
	b.height(s.name, head, max(24, 15*tall+6))
	b.check(b.f.SetPanes(s.name, &excelize.Panes{Freeze: true, YSplit: head, TopLeftCell: cellName(1, head+1), ActivePane: "bottomLeft",
		Selection: []excelize.Selection{{SQRef: cellName(1, head+1), ActiveCell: cellName(1, head+1), Pane: "bottomLeft"}}}))

	p := placed{head: head, first: head + 1, last: head}
	totals, skipped := make([]float64, len(s.cols)), false
	for i, values := range s.rows {
		p.last++
		need := 1.0
		skip := false
		if s.skipText != "" {
			t, _ := values[s.skipCol].(tag)
			skip = t.text == s.skipText
			skipped = skipped || skip
		}
		for c, v := range values {
			shown, l := cellLook(v, s.cols[c], i%2 == 1)
			if text, ok := shown.(string); ok {
				need = max(need, lines(text, s.cols[c].width, 11))
			}
			if skip && l.color == "" {
				l.color = mutedColor
			}
			b.put(s.name, c+1, p.last, shown, l)
			if s.cols[c].sum && !skip {
				totals[c] += toFloat(v)
			}
		}
		b.height(s.name, p.last, max(19, 15*need+4))
	}
	next := p.last + 1
	if len(s.rows) == 0 {
		b.span(s.name, 1, len(s.cols), next, "Không có dữ liệu.", look{italic: true, color: mutedColor, h: "center", edge: "cell"})
		b.height(s.name, next, 28)
		next++
	} else {
		b.check(b.f.AutoFilter(s.name, cellName(1, head)+":"+cellName(len(s.cols), p.last), nil))
	}
	if summed && len(s.rows) > 0 {
		p.total = next
		b.totalRow(s, p, totals, skipped)
		next++
	}
	b.page(s.name, full > 120, top, head) // phải sau AutoFilter, vì AutoFilter ghi đè thuộc tính của trang
	if len(s.sign) > 0 {
		b.signatures(s.name, s.sign, widths, next+1)
	}
	return p
}

func (b *book) totalRow(s sheet, p placed, totals []float64, skipped bool) {
	base := look{bold: true, color: deepGreen, fill: totalFill, edge: "total", h: "right"}
	labelEnd := len(s.cols)
	for i, c := range s.cols {
		l := base
		l.fmt = numFmt(c.fmt, totals[i])
		if c.center {
			l.h = "center"
		}
		b.put(s.name, i+1, p.total, nil, l)
		_, isFixed := s.fixed[i]
		if (c.sum || isFixed) && labelEnd == len(s.cols) {
			labelEnd = i
		}
		if isFixed {
			b.put(s.name, i+1, p.total, s.fixed[i], l)
		}
		if !c.sum {
			continue
		}
		at := func(col int) string { return fmt.Sprintf("%s%d:%s%d", colName(col), p.first, colName(col), p.last) }
		f := "SUM(" + at(i+1) + ")"
		if skipped {
			f = fmt.Sprintf(`SUMIF(%s,"<>%s",%s)`, at(s.skipCol+1), s.skipText, at(i+1))
		}
		b.formula(s.name, i+1, p.total, f, totals[i], l)
	}
	base.h = "left"
	b.span(s.name, 1, max(labelEnd, 1), p.total, "TỔNG CỘNG", base)
	b.height(s.name, p.total, 24)
}

// signatures nằm gọn trong MỘT dòng cao, vì Excel không bao giờ cắt đôi một dòng khi sang trang.
func (b *book) signatures(name string, roles []string, widths []float64, row int) {
	mid, n := split(widths, 0.5), len(widths)
	date := fmt.Sprintf("Ngày %s tháng %s năm %s", b.at.Format("02"), b.at.Format("01"), b.at.Format("2006"))
	small := &excelize.Font{Family: "Calibri", Size: 10, Italic: true, Color: mutedColor}
	strong := &excelize.Font{Family: "Calibri", Size: 11, Bold: true, Color: deepGreen}
	half := func(from, to int, first, role, signer string) {
		b.span(name, from, to, row, nil, look{h: "center", v: "top", wrap: true})
		b.check(b.f.SetCellRichText(name, cellName(from, row), []excelize.RichTextRun{{Text: first + "\n", Font: small}, {Text: strings.ToUpper(role) + "\n", Font: strong},
			{Text: "(Ký, ghi rõ họ tên)\n\n\n\n\n", Font: small}, {Text: signer, Font: strong}}))
	}
	half(1, mid, " ", roles[0], b.by)
	half(mid+1, n, date, roles[1], " ")
	b.height(name, row, 132)
}

func (b *book) bytes() ([]byte, error) {
	defer b.f.Close()
	if b.err != nil {
		return nil, b.err
	}
	var raw bytes.Buffer
	if err := b.f.Write(&raw); err != nil {
		return nil, err
	}
	return numericFormulas(raw.Bytes())
}

// numericFormulas: excelize luôn ghi kết quả công thức là chữ (t="str"). Mọi công thức ở đây ra số,
// nên bỏ dấu đó để trình xem trước định dạng đúng tiền. Bỏ luôn dấu "đang lọc" mà AutoFilter đặt dù chưa lọc gì.
// Chữ người dùng nhập không khớp nhầm được vì dấu < và " đã bị mã hóa.
func numericFormulas(raw []byte) ([]byte, error) {
	in, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for _, file := range in.File {
		if !strings.HasPrefix(file.Name, "xl/worksheets/sheet") {
			if err := w.Copy(file); err != nil {
				return nil, err
			}
			continue
		}
		r, err := file.Open()
		if err != nil {
			return nil, err
		}
		data, err := io.ReadAll(r)
		_ = r.Close()
		if err != nil {
			return nil, err
		}
		dst, err := w.Create(file.Name)
		if err != nil {
			return nil, err
		}
		data = bytes.ReplaceAll(data, []byte(` t="str"><f>`), []byte(`><f>`))
		data = bytes.Replace(data, []byte(` filterMode="true"`), nil, 1)
		if _, err := dst.Write(data); err != nil {
			return nil, err
		}
	}
	err = w.Close()
	return out.Bytes(), err
}

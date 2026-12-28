// Package pdf vẽ chứng từ gửi cho khách thành file PDF.
package pdf

import (
	"bytes"
	"strconv"
	"strings"

	"codeberg.org/go-pdf/fpdf"
	"github.com/skip2/go-qrcode"
)

// Label là một nhãn kèm giá trị đã định dạng. Main là tiếng của khách, Alt là tiếng thứ hai viết màu xám.
type Label struct{ Main, Alt, Value string }

func (l Label) pair() string {
	if l.Alt == "" {
		return l.Main
	}
	return l.Main + " / " + l.Alt
}

type Item struct{ Text, Alt, Sub, Qty, Price, Tax, Amount string }

// Invoice là nội dung phiếu báo tiền. Mọi con số đã định dạng sẵn, ở đây chỉ vẽ.
// Bản tiếng Việt giống src/print/InvoicePaper.tsx: chỉ hai cỡ chữ, phân biệt bằng nét đậm và màu.
type Invoice struct {
	Lang                  string
	Word                  func(key string) Label // câu chữ cố định trên phiếu
	Number, Name          string
	Contact               []string // địa chỉ, điện thoại, email
	Left, Right           []Label  // khách và phòng; số phiếu và ngày
	Head                  string   // số còn phải trả, hoặc đã trả đủ
	HeadNote              Label
	Items                 []Item
	Taxed                 bool
	Sums                  []Label // dòng cuối là số còn lại
	Deposits              []Label // sổ tiền cọc, chỉ có ở phiếu quyết toán
	Payments              []Label // Main: ngày và cách trả, Value: số tiền
	QR                    string  // nội dung VietQR, trống khi không còn nợ
	Bank, Account, Holder string
	PayNote               string // cách trả cho khách không dùng được VietQR
	Thanks                Label
}

type rgb [3]int

var (
	ink   = rgb{20, 32, 28}
	grey  = rgb{85, 100, 94}
	green = rgb{23, 72, 58}
	line  = rgb{214, 222, 218}
)

const (
	left  = 16.0
	width = 178.0
	right = left + width
	half  = left + width/2 + 5
	foot  = 278.0
	big   = 18.0
	text  = 9.75
	step  = 5.4 // chiều cao một dòng chữ thường
)

type sheet struct {
	*fpdf.Fpdf
	base  string // phông chính
	style string
	size  float64
	added map[string]bool
}

// use đặt phông viết được s và trả về s đã làm sạch.
func (p *sheet) use(s string) string {
	name, s := fit(p.base, s)
	if !p.added[name] {
		f := faces[name]()
		p.AddUTF8FontFromBytes(name, "", f.regular)
		p.AddUTF8FontFromBytes(name, "B", f.bold)
		p.added[name] = true
	}
	p.SetFont(name, p.style, p.size)
	return s
}

func (p *sheet) font(size float64, strong bool, c rgb) {
	p.size, p.style = size, ""
	if strong {
		p.style = "B"
	}
	p.SetTextColor(c[0], c[1], c[2])
}

func (p *sheet) at(x, y, w float64, s, align string) {
	s = p.use(s)
	p.SetXY(x, y)
	p.CellFormat(w, 5, s, "", 0, align+"M", false, 0, "")
}

func (p *sheet) wrap(s string, w float64) []string {
	if s == "" {
		return nil
	}
	return p.SplitText(p.use(s), w)
}

// both viết tiếng của khách rồi tiếng thứ hai màu xám trên cùng một dòng.
func (p *sheet) both(x, y float64, l Label, strong bool) {
	p.font(text, strong, ink)
	p.at(x, y, 0, l.Main, "L")
	if l.Alt != "" {
		w := p.GetStringWidth(p.use(l.Main))
		if w > 0 {
			w += 1.4
		}
		p.font(text, false, grey)
		p.at(x+w, y, 0, l.Alt, "L")
	}
}

func (p *sheet) width(s string, strong bool) float64 {
	p.font(text, strong, ink)
	return p.GetStringWidth(p.use(s))
}

// info viết một cột nhãn và giá trị, trả về vị trí dưới cùng.
func (p *sheet) info(x, y float64, rows []Label) float64 {
	label := 28.0 // một thứ tiếng thì nhãn ngắn, nhường chỗ cho giá trị
	if len(rows) > 0 && rows[0].Alt != "" {
		label = 43
	}
	for _, r := range rows {
		p.font(text, false, grey)
		p.at(x, y, 0, r.pair(), "L")
		p.font(text, false, ink)
		for _, l := range p.wrap(r.Value, width/2-5-label) {
			p.at(x+label, y, 0, l, "L")
			y += step
		}
		y += 0.6
	}
	return y
}

// logo giống src/print/kit.tsx, khung 32x32 thu về size mm.
func (p *sheet) logo(x, y, size float64) {
	k := size / 32
	box := func(c rgb, a, b, w, h float64) {
		p.SetFillColor(c[0], c[1], c[2])
		p.Rect(x+a*k, y+b*k, w*k, h*k, "F")
	}
	p.SetFillColor(green[0], green[1], green[2])
	p.RoundedRect(x, y, size, size, 4*k, "1234", "F")
	box(rgb{244, 247, 245}, 10, 7, 12, 20)
	for _, w := range [][2]float64{{12.5, 10}, {16.5, 10}, {12.5, 16}} {
		box(green, w[0], w[1], 3, 4)
	}
	box(rgb{224, 166, 58}, 16.5, 16, 3, 4)
	box(green, 14, 22.5, 4, 4.5)
}

func (p *sheet) rule(y float64, c rgb, w float64) {
	p.SetDrawColor(c[0], c[1], c[2])
	p.SetLineWidth(w)
	p.Line(left, y, right, y)
}

// room sang trang mới khi không còn đủ h mm.
func (p *sheet) room(y, h float64) float64 {
	if y+h <= foot {
		return y
	}
	p.AddPage()
	return 16
}

func (v Invoice) Render() ([]byte, error) {
	p := &sheet{Fpdf: fpdf.New("P", "mm", "A4", ""), base: baseFont(v.Lang), added: map[string]bool{}}
	title := v.Word("doc_title")
	p.SetMargins(left, 14, 210-right)
	p.SetAutoPageBreak(false, 0)
	p.SetCellMargin(0)
	p.SetTitle(title.Main+" "+v.Number, true)
	p.AliasNbPages("{all}")
	p.SetFooterFunc(func() {
		p.font(text, false, grey)
		p.at(left, 283, 0, strings.Trim(v.Name+" · "+v.Number, " ·"), "L")
		p.at(left, 283, width+4, strconv.Itoa(p.PageNo())+" / {all}", "R")
	})
	p.AddPage()

	// Tên phiếu bên trái, nơi lập bên phải
	p.font(big, true, ink)
	p.at(left, 15, 0, title.Main, "L")
	p.font(text, false, grey)
	p.at(left, 21.5, 0, title.Alt, "L")
	p.logo(half, 14, 11)
	y := 13.2
	p.font(text, true, ink)
	for _, l := range p.wrap(v.Name, right-half-14) {
		p.at(half+14, y, 0, l, "L")
		y += step
	}
	p.font(text, false, ink)
	for _, c := range v.Contact {
		for _, l := range p.wrap(c, right-half-14) {
			p.at(half+14, y, 0, l, "L")
			y += step
		}
	}
	y = max(y, 27) + 7
	y = max(p.info(left, y, v.Left), p.info(half, y, v.Right)) + 6

	// Điều khách cần biết nhất
	p.font(big, true, ink)
	p.at(left, y, 0, v.Head, "L")
	p.both(left, y+6.8, v.HeadNote, false)
	y += 17

	// Các khoản
	type col struct {
		Label
		w     float64
		align string
	}
	cols := []col{{v.Word("description"), 0, "L"}, {v.Word("qty"), 16, "R"}, {v.Word("unit_price"), 32, "R"}}
	if v.Taxed {
		cols = append(cols, col{v.Word("tax_col"), 16, "R"})
	}
	cols = append(cols, col{v.Word("amount"), 36, "R"})
	cols[0].w = width
	for _, c := range cols[1:] {
		cols[0].w -= c.w
	}
	header := func() {
		p.rule(y, green, 0.5)
		x := left
		for _, c := range cols {
			p.font(text, true, ink)
			p.at(x, y+1.4, c.w, c.Main, c.align)
			p.font(text, false, grey)
			p.at(x, y+1.4+step*0.88, c.w, c.Alt, c.align)
			x += c.w
		}
		y += 8
		if cols[0].Alt != "" {
			y += 5
		}
		p.rule(y, rgb{185, 199, 193}, 0.25)
	}
	y = p.room(y, 24)
	header()
	for _, it := range v.Items {
		p.font(text, false, ink)
		lines := p.wrap(it.Text, cols[0].w-4)
		black := len(lines)
		lines = append(lines, p.wrap(it.Alt, cols[0].w-4)...)
		lines = append(lines, p.wrap(it.Sub, cols[0].w-4)...)
		need := float64(len(lines))*step + 3.4
		if next := p.room(y, need); next != y {
			y = next
			header()
		}
		cells := []string{"", it.Qty, it.Price}
		if v.Taxed {
			cells = append(cells, it.Tax)
		}
		x := left
		for i, s := range append(cells, it.Amount) {
			if i > 0 {
				p.at(x, y+1.7, cols[i].w, s, "R")
			}
			x += cols[i].w
		}
		for i, l := range lines {
			if i == black {
				p.font(text, false, grey)
			}
			p.at(left, y+1.7+float64(i)*step, 0, l, "L")
		}
		y += need
		p.rule(y, line, 0.2)
	}

	// Tổng, đã trả, còn lại
	y = p.room(y+3, float64(len(v.Sums))*6.2+4)
	for i, s := range v.Sums {
		last := i == len(v.Sums)-1
		if last {
			p.SetDrawColor(green[0], green[1], green[2])
			p.SetLineWidth(0.5)
			p.Line(half, y+0.6, right, y+0.6)
			y += 2.4
		}
		if p.width(s.Main, last)+p.width(s.Alt, false)+p.width(s.Value, last)+5 > right-half {
			s.Alt = "" // hết chỗ thì giữ tiếng của khách, không để chữ dính vào số tiền
		}
		p.both(half, y, s, last)
		p.font(text, last, ink)
		p.at(half, y, right-half, s.Value, "R")
		y += 6.2
	}

	// Cách trả và các khoản đã nhận
	y += 6
	if v.QR != "" {
		y = p.room(y, 38)
		png, err := qrcode.Encode(v.QR, qrcode.Medium, 512)
		if err != nil {
			return nil, err
		}
		p.both(left, y, v.Word("scan"), true)
		p.RegisterImageOptionsReader("qr", fpdf.ImageOptions{ImageType: "PNG"}, bytes.NewReader(png))
		p.ImageOptions("qr", left-2.6, y+5, 34, 34, false, fpdf.ImageOptions{ImageType: "PNG"}, 0, "") // ảnh có sẵn viền trắng
		for i, s := range []string{v.Bank, v.Account, v.Holder, v.Word("reference").Main + ": " + v.Number} {
			p.font(text, i == 1 || i == 3, ink)
			p.at(left+36, y+8+float64(i)*step, 0, s, "L")
		}
		y += 42
	}
	if v.PayNote != "" {
		p.font(text, false, ink)
		lines := p.wrap(v.PayNote, width)
		y = p.room(y, float64(len(lines)+1)*step)
		p.both(left, y, v.Word("how"), true)
		y += step + 0.6
		p.font(text, false, ink)
		for _, l := range lines {
			p.at(left, y, 0, l, "L")
			y += step
		}
		y += 5
	}
	for _, list := range []struct {
		title string
		rows  []Label
	}{{"received", v.Payments}, {"deposit", v.Deposits}} {
		if len(list.rows) == 0 {
			continue
		}
		y = p.room(y, 14)
		p.both(left, y, v.Word(list.title), true)
		y += step + 1
		for _, x := range list.rows {
			y = p.room(y, 8)
			p.font(text, false, ink)
			p.at(left, y, 0, x.Main, "L")
			p.at(left, y, width*0.62, x.Value, "R")
			y += 6.2
			p.SetDrawColor(line[0], line[1], line[2])
			p.SetLineWidth(0.2)
			p.Line(left, y, left+width*0.62, y)
			y += 1.2
		}
		y += 4
	}
	y = p.room(y, 14)
	p.rule(y, line, 0.2)
	y += 3
	if v.Thanks.Main != "" || v.Thanks.Alt != "" {
		p.both(left, y, v.Thanks, false)
		y += step
	}
	p.font(text, false, grey)
	last := v.Word("not_tax")
	p.at(left, y, 0, last.pair(), "L")

	var out bytes.Buffer
	err := p.Output(&out)
	return out.Bytes(), err
}

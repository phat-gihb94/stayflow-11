// Package papers soạn hợp đồng thuê và phụ lục gia hạn.
//
// Nội dung chỉ dựng ở một chỗ này, rồi dùng cho cả trang in lẫn file Word, nên hai bản không bao giờ lệch nhau.
package papers

import (
	"strconv"
	"strings"
)

// Bi là một câu có bản tiếng Việt và bản tiếng Anh. Hai bản khác nhau thì bản tiếng Việt có giá trị (điều cuối của hợp đồng).
type Bi struct {
	Vi string `json:"vi"`
	En string `json:"en"`
}

type Row struct {
	Label Bi     `json:"label"`
	Value string `json:"value"` // trống thì nơi hiện thay bằng dòng chấm để viết tay
}

type Party struct {
	Title Bi    `json:"title"`
	Rows  []Row `json:"rows"`
}

type Clause struct {
	Title Bi   `json:"title"`
	Items []Bi `json:"items"`
}

type Sign struct {
	Title Bi     `json:"title"`
	Name  string `json:"name"`
}

type Paper struct {
	Title      Bi       `json:"title"`
	Number     string   `json:"number"`
	Place      Bi       `json:"place"`
	Parties    []Party  `json:"parties"`
	Clauses    []Clause `json:"clauses"`
	Signatures []Sign   `json:"signatures"`
}

// Dots thay cho thông tin chưa có. Short dùng giữa câu.
const (
	Dots  = "…………………………………"
	Short = "…………"
)

func or(v, blank string) string {
	if v == "" {
		return blank
	}
	return v
}

func vnd(n int64) string { return group(n, ".") + " ₫" }
func en(n int64) string  { return "VND " + group(n, ",") }

func group(n int64, sep string) string {
	raw := strconv.FormatInt(n, 10)
	var b strings.Builder
	for i, c := range raw {
		if i > 0 && (len(raw)-i)%3 == 0 {
			b.WriteString(sep)
		}
		b.WriteRune(c)
	}
	return b.String()
}

var digits = [10]string{"không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"}

// triple đọc nhóm 3 chữ số. full: phía trước còn số, nên phải đọc cả "không trăm".
func triple(n int64, full bool) string {
	h, t, u := n/100, n/10%10, n%10
	var out []string
	if h > 0 || full {
		out = append(out, digits[h], "trăm")
	}
	switch {
	case t > 1:
		out = append(out, digits[t], "mươi")
	case t == 1:
		out = append(out, "mười")
	case u > 0 && len(out) > 0:
		out = append(out, "linh")
	}
	switch {
	case u == 0:
	case u == 1 && t > 1:
		out = append(out, "mốt")
	case u == 4 && t > 1:
		out = append(out, "tư")
	case u == 5 && t > 0:
		out = append(out, "lăm")
	default:
		out = append(out, digits[u])
	}
	return strings.Join(out, " ")
}

func read(n int64, full bool) string {
	const billion = 1_000_000_000
	if n >= billion {
		out := read(n/billion, full) + " tỷ"
		if rest := n % billion; rest > 0 {
			out += " " + read(rest, true)
		}
		return out
	}
	var out []string
	for _, g := range []struct {
		unit int64
		name string
	}{{1_000_000, " triệu"}, {1_000, " nghìn"}, {1, ""}} {
		if v := n / g.unit % 1000; v > 0 {
			out = append(out, triple(v, full || len(out) > 0)+g.name)
		}
	}
	return strings.Join(out, " ")
}

// Words đọc số tiền thành chữ: 1500000 → "Một triệu năm trăm nghìn đồng". Cách đọc giống src/print/words.ts.
func Words(n int64) string {
	s := "không"
	if n > 0 {
		s = read(n, false)
	}
	r := []rune(s + " đồng")
	return strings.ToUpper(string(r[:1])) + string(r[1:])
}

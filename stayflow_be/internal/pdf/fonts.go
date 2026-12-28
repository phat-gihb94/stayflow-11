package pdf

import (
	"bytes"
	"compress/gzip"
	"embed"
	"io"
	"strings"
	"sync"

	"golang.org/x/image/font/sfnt"
	"golang.org/x/text/unicode/norm"
)

// Phông chữ đã cắt bớt ký tự và nén: vn (Be Vietnam Pro) cho chữ Latin và tiếng Việt, ns, kr, sc (Noto Sans) cho chữ Nga, Hàn, Trung giản thể.
//
//go:embed fonts/*.gz
var files embed.FS

type face struct {
	regular, bold []byte
	chars         *sfnt.Font
}

func load(name string) func() face {
	return sync.OnceValue(func() face {
		read := func(weight string) []byte {
			f, err := files.Open("fonts/" + name + "-" + weight + ".ttf.gz")
			if err != nil {
				panic(err)
			}
			defer f.Close()
			z, err := gzip.NewReader(f)
			if err != nil {
				panic(err)
			}
			data, err := io.ReadAll(z)
			if err != nil {
				panic(err)
			}
			return data
		}
		out := face{regular: read("regular"), bold: read("bold")}
		chars, err := sfnt.ParseReaderAt(bytes.NewReader(out.regular))
		if err != nil {
			panic(err)
		}
		out.chars = chars
		return out
	})
}

var faces = map[string]func() face{"vn": load("vn"), "ns": load("ns"), "kr": load("kr"), "sc": load("sc")}

func has(name string, r rune) bool {
	i, err := faces[name]().chars.GlyphIndex(nil, r)
	return err == nil && i != 0
}

// baseFont là phông chính của từng thứ tiếng.
func baseFont(lang string) string {
	if f := map[string]string{"ko": "kr", "zh": "sc", "ru": "ns"}[lang]; f != "" {
		return f
	}
	return "vn"
}

// fit chọn phông viết được trọn chuỗi, ưu tiên phông chính: tên khách chữ Hàn trên phiếu tiếng Anh vẫn hiện đúng.
// Không phông nào đủ thì thay ký tự lạ bằng dấu hỏi.
func fit(base, s string) (string, string) {
	s = norm.NFC.String(s)
	for _, name := range []string{base, "vn", "ns", "kr", "sc"} {
		if !strings.ContainsFunc(s, func(r rune) bool { return !has(name, r) }) {
			return name, s
		}
	}
	return base, strings.Map(func(r rune) rune {
		if has(base, r) {
			return r
		}
		return '?'
	}, s)
}

// Covers cho biết phông chính của lang có đủ ký tự để viết s.
func Covers(lang, s string) bool {
	name, _ := fit(baseFont(lang), s)
	return name == baseFont(lang) && !strings.ContainsFunc(norm.NFC.String(s), func(r rune) bool { return !has(name, r) })
}

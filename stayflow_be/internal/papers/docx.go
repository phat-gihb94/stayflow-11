package papers

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"strings"
)

func escape(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s)) // bytes.Buffer không bao giờ báo lỗi
	return b.String()
}

type style struct {
	bold, italic bool
	size         int // cỡ chữ theo điểm, 0 là cỡ chung
}

func run(text string, s style) string {
	var p strings.Builder
	if s.bold {
		p.WriteString("<w:b/>")
	}
	if s.italic {
		p.WriteString("<w:i/>")
	}
	if s.size > 0 {
		fmt.Fprintf(&p, `<w:sz w:val="%d"/><w:szCs w:val="%d"/>`, s.size*2, s.size*2)
	}
	return "<w:r><w:rPr>" + p.String() + `</w:rPr><w:t xml:space="preserve">` + escape(text) + "</w:t></w:r>"
}

// para: khoảng cách và thụt lề tính bằng 1/20 điểm.
type para struct {
	center, keep          bool
	before, after, indent int
}

func (p para) of(runs ...string) string {
	var b strings.Builder
	b.WriteString("<w:p><w:pPr>")
	if p.keep {
		b.WriteString("<w:keepNext/>")
	}
	fmt.Fprintf(&b, `<w:spacing w:before="%d" w:after="%d"/>`, p.before, p.after)
	if p.indent > 0 {
		fmt.Fprintf(&b, `<w:ind w:left="%d"/>`, p.indent)
	}
	if p.center {
		b.WriteString(`<w:jc w:val="center"/>`)
	}
	return b.String() + "</w:pPr>" + strings.Join(runs, "") + "</w:p>"
}

var (
	bold = style{bold: true}
	note = style{italic: true, size: 11}
)

func (p Paper) body() string {
	var b strings.Builder
	add := func(s string) { b.WriteString(s) }
	add(para{center: true, after: 20}.of(run("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", bold)))
	add(para{center: true}.of(run("Độc lập - Tự do - Hạnh phúc", bold)))
	add(para{center: true, after: 240}.of(run("SOCIALIST REPUBLIC OF VIETNAM. Independence - Freedom - Happiness", style{italic: true, size: 10})))
	add(para{center: true}.of(run(p.Title.Vi, style{bold: true, size: 16})))
	add(para{center: true, after: 60}.of(run(p.Title.En, style{italic: true, size: 12})))
	add(para{center: true, after: 200}.of(run("Số / No.: "+p.Number, style{})))
	add(para{}.of(run(p.Place.Vi, style{})))
	add(para{after: 120}.of(run(p.Place.En, note)))
	for _, x := range p.Parties {
		add(para{before: 120, after: 80, keep: true}.of(run(x.Title.Vi, bold), run(" / "+x.Title.En, style{italic: true})))
		for _, r := range x.Rows {
			add(para{after: 40}.of(run(r.Label.Vi+" / ", style{}), run(r.Label.En, style{italic: true}), run(": ", style{}), run(or(r.Value, Dots), bold)))
		}
	}
	for i, c := range p.Clauses {
		add(para{before: 160, after: 80, keep: true}.of(run(fmt.Sprintf("Điều %d. %s", i+1, c.Title.Vi), bold), run(fmt.Sprintf(" / Article %d. %s", i+1, c.Title.En), style{italic: true})))
		for j, t := range c.Items {
			no := fmt.Sprintf("%d.%d. ", i+1, j+1)
			if t.Vi != "" {
				after := 80
				if t.En != "" {
					after = 0
				}
				add(para{after: after, indent: 200}.of(run(no+t.Vi, style{})))
				no = ""
			}
			if t.En != "" {
				add(para{after: 80, indent: 200}.of(run(no+t.En, note)))
			}
		}
	}
	add(`<w:tbl><w:tblPr><w:tblW w:w="9638" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4819"/><w:gridCol w:w="4819"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>`)
	for _, s := range p.Signatures {
		add(`<w:tc><w:tcPr><w:tcW w:w="4819" w:type="dxa"/></w:tcPr>`)
		add(para{center: true, before: 360}.of(run(s.Title.Vi, bold)))
		add(para{center: true}.of(run(s.Title.En, note)))
		add(para{center: true, after: 1500}.of(run("(Ký, ghi rõ họ tên / Signature and full name)", style{italic: true, size: 10})))
		add(para{center: true, after: 80}.of(run(s.Name, bold)))
		add("</w:tc>")
	}
	add("</w:tr></w:tbl>" + para{}.of()) // Word đòi một đoạn văn sau bảng cuối cùng
	return b.String()
}

const (
	nsWord  = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"`
	relType = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
	docType = "application/vnd.openxmlformats-officedocument.wordprocessingml"
	relsNS  = "http://schemas.openxmlformats.org/package/2006/relationships"
)

// Docx xuất file Word khổ A4, lề 2 cm, để người quản lý sửa thêm trước khi in ký.
func (p Paper) Docx() ([]byte, error) {
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for _, f := range [][2]string{
		{"[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="` + docType + `.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="` + docType + `.styles+xml"/></Types>`},
		{"_rels/.rels", `<Relationships xmlns="` + relsNS + `"><Relationship Id="rId1" Type="` + relType + `/officeDocument" Target="word/document.xml"/></Relationships>`},
		{"word/_rels/document.xml.rels", `<Relationships xmlns="` + relsNS + `"><Relationship Id="rId1" Type="` + relType + `/styles" Target="styles.xml"/></Relationships>`},
		{"word/styles.xml", `<w:styles ` + nsWord + `><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`},
		{"word/document.xml", `<w:document ` + nsWord + `><w:body>` + p.body() + `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`},
	} {
		to, err := w.Create(f[0])
		if err != nil {
			return nil, err
		}
		if _, err := to.Write([]byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n" + f[1])); err != nil {
			return nil, err
		}
	}
	err := w.Close() // ghi mục lục của file zip, phải xong rồi mới lấy nội dung
	return out.Bytes(), err
}

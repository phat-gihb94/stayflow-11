// Package forms điền dữ liệu vào mẫu giấy tờ gốc của Bộ Công an (file Word).
//
// na17.docx: phiếu khai báo tạm trú cho người nước ngoài, kèm Thông tư 70/2026/TT-BCA.
// ct14.docx: phiếu thông báo lưu trú, kèm Thông tư 116/2026/TT-BCA.
// Hai file giữ nguyên chữ và bố cục của mẫu gốc, chỉ thay dòng chấm bằng {{tên ô}}; dòng mẫu của bảng nằm giữa <!--row--> và <!--/row-->.
package forms

import (
	"archive/zip"
	"bytes"
	"embed"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"strings"
)

//go:embed *.docx
var files embed.FS

const document = "word/document.xml"

// Fill trả về file Word đã điền. Bảng luôn có ít nhất minRows dòng để ghi tay thêm.
func Fill(name string, fields map[string]string, rows [][]string, minRows int) ([]byte, error) {
	raw, err := files.ReadFile(name + ".docx")
	if err != nil {
		return nil, err
	}
	in, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for _, f := range in.File {
		r, err := f.Open()
		if err != nil {
			return nil, err
		}
		data, err := io.ReadAll(r)
		if err = errors.Join(err, r.Close()); err != nil {
			return nil, err
		}
		if f.Name == document {
			text, err := fill(string(data), fields, rows, minRows)
			if err != nil {
				return nil, fmt.Errorf("mẫu %s: %w", name, err)
			}
			data = []byte(text)
		}
		to, err := w.Create(f.Name)
		if err != nil {
			return nil, err
		}
		if _, err := to.Write(data); err != nil {
			return nil, err
		}
	}
	err = w.Close() // ghi mục lục của file zip, phải xong rồi mới lấy nội dung
	return out.Bytes(), err
}

func fill(doc string, fields map[string]string, rows [][]string, minRows int) (string, error) {
	head, rest, ok := strings.Cut(doc, "<!--row-->")
	row, tail, ok2 := strings.Cut(rest, "<!--/row-->")
	if !ok || !ok2 {
		return "", errors.New("không có dòng mẫu")
	}
	cols := strings.Count(row, "{{c")
	for len(rows) < minRows {
		rows = append(rows, make([]string, cols))
	}
	pairs := make([]string, 0, len(fields)*2)
	for k, v := range fields {
		pairs = append(pairs, "{{"+k+"}}", escape(v))
	}
	r := strings.NewReplacer(pairs...)
	var b strings.Builder
	b.WriteString(r.Replace(head))
	for _, cells := range rows {
		if len(cells) != cols {
			return "", fmt.Errorf("dòng có %d ô, mẫu có %d", len(cells), cols)
		}
		pairs := make([]string, 0, cols*2)
		for i, v := range cells {
			pairs = append(pairs, fmt.Sprintf("{{c%d}}", i), escape(v))
		}
		b.WriteString(strings.NewReplacer(pairs...).Replace(row))
	}
	b.WriteString(r.Replace(tail))
	return b.String(), nil
}

func escape(s string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(s)) // bytes.Buffer không bao giờ báo lỗi
	return b.String()
}

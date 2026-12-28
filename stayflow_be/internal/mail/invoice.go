package mail

import (
	"bytes"
	_ "embed"
	"fmt"
	"html/template"
	"strings"
)

//go:embed invoice.html
var invoiceHTML string

var invoiceTemplate = template.Must(template.New("invoice").Parse(invoiceHTML))

type Line struct {
	Label, Sub, Value string
	Strong            bool
}

// Invoice là thư gửi hóa đơn cho khách. Chỉ có tên khách, phòng, ngày ở và các khoản tiền; không có số giấy tờ, SĐT hay mã cửa.
type Invoice struct {
	Lang, Subject, Preview, Heading, Lead string
	MainLabel, MainValue, MainSub         string
	Rows, Items, Sums                     []Line
	ItemsTitle, PayTitle                  string
	Pay                                   []Line
	PayNote                               string
	QR                                    []byte // ảnh PNG, trống khi không còn nợ
	Note, Footer, ReplyTo                 string
	File                                  File
}

func (v Invoice) text() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n%s\n\n%s: %s\n%s\n\n", v.Heading, v.Lead, v.MainLabel, v.MainValue, v.MainSub)
	for i, list := range [][]Line{v.Rows, v.Items, v.Sums, v.Pay} {
		if len(list) == 0 {
			continue
		}
		if i == 1 {
			fmt.Fprintf(&b, "%s\n", v.ItemsTitle)
		} else if i == 3 {
			fmt.Fprintf(&b, "%s\n", v.PayTitle)
		}
		for _, x := range list {
			fmt.Fprintf(&b, "%s: %s\n", x.Label, x.Value)
		}
		b.WriteByte('\n')
	}
	if v.PayNote != "" {
		fmt.Fprintf(&b, "%s\n%s\n\n", v.PayTitle, v.PayNote)
	}
	fmt.Fprintf(&b, "%s\n\n%s\n", v.Note, v.Footer)
	return b.String()
}

func (v Invoice) compose() (content, error) {
	var page bytes.Buffer
	err := invoiceTemplate.Execute(&page, v)
	images := map[string][]byte{"banner.jpg": banner}
	if len(v.QR) > 0 {
		images["qr.png"] = v.QR
	}
	return content{subject: v.Subject, text: v.text(), replyTo: v.ReplyTo, html: page.Bytes(), images: images, files: []File{v.File}}, err
}

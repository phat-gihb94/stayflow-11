package mail

import (
	"bytes"
	_ "embed"
	"html/template"
	"strings"
)

//go:embed confirm.html
var confirmHTML string

var confirmTemplate = template.Must(template.New("confirm").Parse(confirmHTML))

// Confirm là thư xác nhận đặt phòng. Không có số giấy tờ và số điện thoại của khách.
type Confirm struct {
	Lang, Subject, Footer, ReplyTo string
	Parts                          []ConfirmPart // mỗi thứ tiếng một phần
	Text                           []string
	Cover, Logo                    []byte // ảnh JPEG; không có ảnh bìa thì dùng ảnh có sẵn
}

type ConfirmPart struct {
	Title             string
	Greeting, Closing []string
	Rows, Items, Sums []Line
	Notes             []string
	Blocks            []ConfirmBlock
}

type ConfirmBlock struct {
	Title string
	Items []string
}

func (v Confirm) compose() (content, error) {
	images := map[string][]byte{"banner.jpg": banner}
	if v.Cover != nil {
		images["banner.jpg"] = v.Cover
	}
	if v.Logo != nil {
		images["logo.jpg"] = v.Logo
	}
	var page bytes.Buffer
	err := confirmTemplate.Execute(&page, v)
	return content{subject: v.Subject, text: strings.Join(v.Text, "\n\n---\n\n") + "\n", replyTo: v.ReplyTo, html: page.Bytes(), images: images}, err
}

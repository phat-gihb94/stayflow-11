package mail

import (
	"bytes"
	_ "embed"
	"fmt"
	"html/template"
)

//go:embed thanks.html
var thanksHTML string

var thanksTemplate = template.Must(template.New("thanks").Parse(thanksHTML))

// Thanks là thư cảm ơn sau khi khách trả phòng, kèm lời mời viết đánh giá.
type Thanks struct {
	Lang, Subject, Heading, Lead, Ask, Button, URL, Note, Footer, ReplyTo string
}

func (v Thanks) compose() (content, error) {
	var page bytes.Buffer
	err := thanksTemplate.Execute(&page, v)
	text := fmt.Sprintf("%s\n\n%s\n\n%s\n%s: %s\n\n%s\n\n%s\n", v.Heading, v.Lead, v.Ask, v.Button, v.URL, v.Note, v.Footer)
	return content{subject: v.Subject, text: text, replyTo: v.ReplyTo, html: page.Bytes(), images: map[string][]byte{"banner.jpg": banner}}, err
}

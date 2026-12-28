// Package mail gửi thư qua SMTP. Luôn dùng TLS, không bao giờ gửi mật khẩu qua đường truyền trần.
package mail

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	_ "embed"
	"encoding/base64"
	"errors"
	"fmt"
	"html/template"
	"maps"
	"mime"
	"mime/multipart"
	"net"
	"net/mail"
	"net/smtp"
	"net/textproto"
	"path"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
)

//go:embed banner.jpg
var banner []byte

//go:embed request.html
var requestHTML string

var requestTemplate = template.Must(template.New("request").Parse(requestHTML))

type Row struct{ Label, Value string }

// Request là nội dung thư báo có khách hỏi phòng. Không có tên, số điện thoại hay lời nhắn của khách:
// thư đi qua dịch vụ bên ngoài, nên người nhận phải đăng nhập mới xem được.
type Request struct {
	Subject, Preview, Heading, Lead            string
	CheckIn, CheckInDay, CheckOut, CheckOutDay string
	Rows                                       []Row
	URL, Button, Note, Footer                  string
}

func (r Request) text() string {
	var b strings.Builder
	fmt.Fprintf(&b, "%s\n%s\n\nNgày đến: %s (%s)\nNgày đi: %s (%s)\n", r.Heading, r.Lead, r.CheckIn, r.CheckInDay, r.CheckOut, r.CheckOutDay)
	for _, row := range r.Rows {
		fmt.Fprintf(&b, "%s: %s\n", row.Label, row.Value)
	}
	fmt.Fprintf(&b, "\n%s: %s\n\n%s\n\n%s\n", r.Button, r.URL, r.Note, r.Footer)
	return b.String()
}

func (r Request) compose() (content, error) {
	var page bytes.Buffer
	err := requestTemplate.Execute(&page, r)
	return content{subject: r.Subject, text: r.text(), html: page.Bytes(), images: map[string][]byte{"banner.jpg": banner}}, err
}

// File là file đính kèm.
type File struct {
	Name, Type string
	Data       []byte
}

// Mail là một loại thư: Request hoặc Invoice.
type Mail interface{ compose() (content, error) }

type content struct {
	subject, text, replyTo string
	html                   []byte
	images                 map[string][]byte // banner.jpg dùng trong HTML là cid:banner
	files                  []File
}

// Build dựng thư: bản chữ, bản HTML, ảnh trong thư (gửi kèm nên không bị chặn) và file đính kèm.
func Build(from mail.Address, to []string, x Mail) ([]byte, error) {
	c, err := x.compose()
	if err != nil {
		return nil, err
	}
	var alt, related, mixed bytes.Buffer
	a, m, all := multipart.NewWriter(&alt), multipart.NewWriter(&related), multipart.NewWriter(&mixed)
	err = errors.Join(
		part(a, textproto.MIMEHeader{"Content-Type": {"text/plain; charset=utf-8"}}, []byte(c.text)),
		part(a, textproto.MIMEHeader{"Content-Type": {"text/html; charset=utf-8"}}, c.html), a.Close(),
		nest(m, "alternative", a.Boundary(), alt.Bytes()))
	for _, name := range slices.Sorted(maps.Keys(c.images)) {
		id, _, _ := strings.Cut(name, ".")
		err = errors.Join(err, part(m, textproto.MIMEHeader{"Content-Type": {mime.TypeByExtension(path.Ext(name))}, "Content-ID": {"<" + id + ">"}, "Content-Disposition": {`inline; filename="` + name + `"`}}, c.images[name]))
	}
	err = errors.Join(err, m.Close(), nest(all, "related", m.Boundary(), related.Bytes()))
	for _, f := range c.files {
		err = errors.Join(err, part(all, textproto.MIMEHeader{"Content-Type": {f.Type}, "Content-Disposition": {mime.FormatMediaType("attachment", map[string]string{"filename": f.Name})}}, f.Data))
	}
	err = errors.Join(err, all.Close())
	head := "From: " + from.String() + "\r\nTo: " + oneLine(strings.Join(to, ", ")) + "\r\nSubject: " + mime.QEncoding.Encode("utf-8", oneLine(c.subject))
	if c.replyTo != "" {
		head += "\r\nReply-To: " + oneLine(c.replyTo)
	}
	// Thư thiếu Message-ID dễ bị xếp vào mục rác.
	_, domain, _ := strings.Cut(from.Address, "@")
	head += "\r\nMessage-ID: <" + strings.ToLower(rand.Text()) + "@" + oneLine(domain) + ">"
	head += "\r\nDate: " + time.Now().Format(time.RFC1123Z) + "\r\nMIME-Version: 1.0\r\nAuto-Submitted: auto-generated\r\nContent-Type: multipart/mixed; boundary=\"" + all.Boundary() + "\"\r\n\r\n"
	return append([]byte(head), mixed.Bytes()...), err
}

func nest(w *multipart.Writer, kind, boundary string, data []byte) error {
	p, err := w.CreatePart(textproto.MIMEHeader{"Content-Type": {"multipart/" + kind + `; boundary="` + boundary + `"`}})
	if err != nil {
		return err
	}
	_, err = p.Write(data)
	return err
}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

func part(w *multipart.Writer, h textproto.MIMEHeader, data []byte) error {
	h.Set("Content-Transfer-Encoding", "base64")
	p, err := w.CreatePart(h)
	if err != nil {
		return err
	}
	for s := base64.StdEncoding.EncodeToString(data); len(s) > 0; {
		n := min(76, len(s))
		if _, err := p.Write([]byte(s[:n] + "\r\n")); err != nil {
			return err
		}
		s = s[n:]
	}
	return nil
}

// Send gửi thư. Khi cấu hình có test_to thì mọi thư chỉ tới địa chỉ đó.
func Send(ctx context.Context, c config.Email, fromName string, to []string, r Mail) error {
	if !c.Enabled() {
		return errors.New("chưa cấu hình email")
	}
	if c.TestTo != "" {
		to = []string{c.TestTo}
	}
	msg, err := Build(mail.Address{Name: oneLine(fromName), Address: c.User}, to, r)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	addr := net.JoinHostPort(c.SMTP, strconv.Itoa(c.Port))
	secure := &tls.Config{ServerName: c.SMTP, MinVersion: tls.VersionTLS12}
	var conn net.Conn
	if c.Port == 465 {
		conn, err = (&tls.Dialer{Config: secure}).DialContext(ctx, "tcp", addr)
	} else {
		conn, err = (&net.Dialer{}).DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return err
	}
	defer conn.Close()
	deadline, _ := ctx.Deadline()
	_ = conn.SetDeadline(deadline)
	cl, err := smtp.NewClient(conn, c.SMTP)
	if err != nil {
		return err
	}
	if c.Port != 465 {
		if err := cl.StartTLS(secure); err != nil {
			return err
		}
	}
	if err := cl.Auth(smtp.PlainAuth("", c.User, c.Password, c.SMTP)); err != nil {
		return err
	}
	if err := cl.Mail(c.User); err != nil {
		return err
	}
	for _, x := range to {
		if err := cl.Rcpt(x); err != nil {
			return err
		}
	}
	w, err := cl.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return cl.Quit()
}

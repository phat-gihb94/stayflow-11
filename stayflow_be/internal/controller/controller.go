// Package controller chỉ đọc request, gọi service, trả kết quả. Không có nghiệp vụ ở đây.
package controller

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"reflect"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/go-playground/validator/v10"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/response"
)

const (
	CookieName = "stayflow_session"
	actorKey   = "actor"
)

type Controller struct {
	s   *service.Service
	cfg *config.Config
}

func New(s *service.Service, cfg *config.Config) *Controller {
	if v, ok := binding.Validator.Engine().(*validator.Validate); ok {
		v.RegisterTagNameFunc(func(f reflect.StructField) string { return strings.Split(f.Tag.Get("json"), ",")[0] })
	}
	return &Controller{s, cfg}
}

func SetActor(c *gin.Context, a *service.Actor) { c.Set(actorKey, a) }
func ActorOf(c *gin.Context) *service.Actor     { return c.MustGet(actorKey).(*service.Actor) }

func send(c *gin.Context, data any, err error) {
	if err != nil {
		response.Fail(c, err)
		return
	}
	response.OK(c, data)
}

func bind(c *gin.Context, in any) bool {
	err := c.ShouldBindJSON(in)
	if err != nil {
		response.Fail(c, bindError(err))
	}
	return err == nil
}

func bindError(err error) error {
	var invalid validator.ValidationErrors
	if errors.As(err, &invalid) {
		e := apperr.Bad("Một số ô chưa đúng. Hãy kiểm tra lại.")
		e.Fields = map[string]string{}
		for _, f := range invalid {
			_, name, _ := strings.Cut(f.Namespace(), ".")
			e.Fields[name] = ruleText(f)
		}
		return e
	}
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		return apperr.Bad("Dữ liệu gửi lên quá lớn.")
	}
	var app *apperr.Error
	if errors.As(err, &app) {
		return app
	}
	var typ *json.UnmarshalTypeError
	if errors.As(err, &typ) {
		return apperr.Field(typ.Field, "Giá trị không đúng định dạng.")
	}
	return apperr.Bad("Dữ liệu gửi lên không đúng định dạng.")
}

func ruleText(f validator.FieldError) string {
	text := f.Kind() == reflect.String
	switch f.Tag() {
	case "required":
		return "Không được để trống."
	case "min":
		if text {
			return "Cần ít nhất " + f.Param() + " ký tự."
		}
		return "Phải từ " + f.Param() + " trở lên."
	case "max":
		if text {
			return "Tối đa " + f.Param() + " ký tự."
		}
		return "Tối đa " + f.Param() + "."
	case "gt":
		return "Phải lớn hơn " + f.Param() + "."
	case "email":
		return "Email không đúng."
	}
	return "Giá trị không hợp lệ."
}

func paramID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id < 1 {
		response.Fail(c, apperr.NotFound)
		return 0, false
	}
	return id, true
}

func queryDays(c *gin.Context, names ...string) ([]day.Day, bool) {
	out := make([]day.Day, len(names))
	for i, n := range names {
		d, err := day.Parse(c.Query(n))
		if err != nil {
			response.Fail(c, apperr.Field(n, "Ngày không hợp lệ."))
			return nil, false
		}
		out[i] = d
	}
	return out, true
}

type ok = map[string]bool

var done = ok{"ok": true}

// Các hàm dựng handler: mỗi API chỉ còn một dòng, và không quên bước đọc id hay kiểm tra dữ liệu.

func Read[T any](fn func(ctx context.Context, a *service.Actor) (T, error)) gin.HandlerFunc {
	return func(c *gin.Context) { v, err := fn(c, ActorOf(c)); send(c, v, err) }
}

func ReadID[T any](fn func(ctx context.Context, a *service.Actor, id int64) (T, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		if id, ok := paramID(c); ok {
			v, err := fn(c, ActorOf(c), id)
			send(c, v, err)
		}
	}
}

func ReadQuery[Q, T any](fn func(ctx context.Context, a *service.Actor, q Q) (T, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var q Q
		if err := c.ShouldBindQuery(&q); err != nil {
			response.Fail(c, bindError(err))
			return
		}
		v, err := fn(c, ActorOf(c), q)
		send(c, v, err)
	}
}

// List dùng cho danh sách ngắn. Không có ?page thì trả đủ, cho các ô chọn; có ?page thì lọc theo match rồi cắt trang.
func List[T any](fn func(ctx context.Context, a *service.Actor) ([]T, error), match func(T, service.Query) bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		var q service.Query
		if err := c.ShouldBindQuery(&q); err != nil {
			response.Fail(c, bindError(err))
			return
		}
		rows, err := fn(c, ActorOf(c))
		if err != nil || c.Query("page") == "" {
			send(c, rows, err)
			return
		}
		found := []T{}
		for _, r := range rows {
			if match(r, q) {
				found = append(found, r)
			}
		}
		send(c, service.PageOf(found, q.Page), nil)
	}
}

func Post[In any](fn func(ctx context.Context, a *service.Actor, in In) error) gin.HandlerFunc {
	return PostData(func(ctx context.Context, a *service.Actor, in In) (ok, error) { return done, fn(ctx, a, in) })
}

func PostData[In, T any](fn func(ctx context.Context, a *service.Actor, in In) (T, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var in In
		if bind(c, &in) {
			v, err := fn(c, ActorOf(c), in)
			send(c, v, err)
		}
	}
}

func PostID[In any](fn func(ctx context.Context, a *service.Actor, id int64, in In) error) gin.HandlerFunc {
	return PostIDData(func(ctx context.Context, a *service.Actor, id int64, in In) (ok, error) {
		return done, fn(ctx, a, id, in)
	})
}

func PostIDData[In, T any](fn func(ctx context.Context, a *service.Actor, id int64, in In) (T, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var in In
		if id, ok := paramID(c); ok && bind(c, &in) {
			v, err := fn(c, ActorOf(c), id, in)
			send(c, v, err)
		}
	}
}

func Do(fn func(ctx context.Context, a *service.Actor, id int64) error) gin.HandlerFunc {
	return ReadID(func(ctx context.Context, a *service.Actor, id int64) (ok, error) { return done, fn(ctx, a, id) })
}

// ───────────── Các API không theo khuôn chung ─────────────

func (h *Controller) setCookie(c *gin.Context, token string, maxAge int) {
	http.SetCookie(c.Writer, &http.Cookie{Name: CookieName, Value: token, Path: "/", MaxAge: maxAge, HttpOnly: true, Secure: h.cfg.Security.CookieSecure, SameSite: http.SameSiteLaxMode})
}

func (h *Controller) Login(c *gin.Context) {
	var in service.LoginInput
	if !bind(c, &in) {
		return
	}
	token, _, err := h.s.Login(c, in, c.ClientIP())
	if err != nil {
		response.Fail(c, err)
		return
	}
	h.setCookie(c, token, h.cfg.Security.SessionDays*86400)
	response.OK(c, done)
}

func (h *Controller) Logout(c *gin.Context) {
	token, _ := c.Cookie(CookieName)
	err := h.s.Logout(c, token)
	h.setCookie(c, "", -1)
	send(c, done, err)
}

func (h *Controller) ChangePassword(c *gin.Context) {
	var in service.ChangePasswordInput
	if bind(c, &in) {
		token, _ := c.Cookie(CookieName)
		send(c, done, h.s.ChangePassword(c, ActorOf(c), in, token))
	}
}

func (h *Controller) ConfirmTwoStep(c *gin.Context) {
	var in service.CodeInput
	if bind(c, &in) {
		token, _ := c.Cookie(CookieName)
		codes, err := h.s.ConfirmTwoStep(c, ActorOf(c), in, token)
		send(c, codes, err)
	}
}

func (h *Controller) Public(c *gin.Context) {
	v, err := h.s.Public(c)
	send(c, v, err)
}

func (h *Controller) Calendar(c *gin.Context) {
	if d, ok := queryDays(c, "from", "to"); ok {
		v, err := h.s.Calendar(c, ActorOf(c), d[0], d[1])
		send(c, v, err)
	}
}

func (h *Controller) DoorCode(c *gin.Context) {
	if id, ok := paramID(c); ok {
		code, err := h.s.DoorCode(c, id)
		send(c, gin.H{"code": code}, err)
	}
}

func (h *Controller) Guests(c *gin.Context) {
	var p service.Page
	_ = c.ShouldBindQuery(&p)
	v, err := h.s.ListGuests(c, ActorOf(c), c.Query("search"), p)
	send(c, v, err)
}

func (h *Controller) Monthly(c *gin.Context) {
	if d, ok := queryDays(c, "month"); ok {
		v, err := h.s.MonthlyPreview(c, d[0])
		send(c, v, err)
	}
}

func (h *Controller) Report(c *gin.Context) {
	if d, ok := queryDays(c, "from", "to"); ok {
		v, err := h.s.Report(c, d[0], d[1])
		send(c, v, err)
	}
}

func xlsx(c *gin.Context, name string, data []byte, err error) {
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-%s.xlsx"`, name, day.Today()))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", data)
}

// Word như Export, cho file .docx.
func Word[Q any](name string, fn func(ctx context.Context, a *service.Actor, q Q) ([]byte, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var q Q
		if err := c.ShouldBindQuery(&q); err != nil {
			response.Fail(c, bindError(err))
			return
		}
		data, err := fn(c, ActorOf(c), q)
		if err != nil {
			response.Fail(c, err)
			return
		}
		file := name
		if n, ok := any(q).(interface{ FileSuffix() string }); ok {
			file += n.FileSuffix()
		}
		c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s-%s.docx"`, file, day.Today()))
		c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", data)
	}
}

// XML như Word nhưng trả file .xml.
func XML[Q any](name string, fn func(ctx context.Context, a *service.Actor, q Q) ([]byte, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var q Q
		if err := c.ShouldBindQuery(&q); err != nil {
			response.Fail(c, bindError(err))
			return
		}
		data, err := fn(c, ActorOf(c), q)
		if err != nil {
			response.Fail(c, err)
			return
		}
		if n, ok := any(q).(interface{ FileSuffix() string }); ok {
			name += n.FileSuffix()
		}
		c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.xml"`, name))
		c.Data(http.StatusOK, "application/xml; charset=utf-8", data)
	}
}

// Export dựng handler tải file Excel, điều kiện lọc đọc từ query như màn hình danh sách.
func Export[Q any](name string, fn func(ctx context.Context, a *service.Actor, q Q) ([]byte, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var q Q
		if err := c.ShouldBindQuery(&q); err != nil {
			response.Fail(c, bindError(err))
			return
		}
		data, err := fn(c, ActorOf(c), q)
		file := name
		if n, ok := any(q).(interface{ FileSuffix() string }); ok {
			file += n.FileSuffix()
		}
		xlsx(c, file, data, err)
	}
}

// ExportDays như Export nhưng bắt buộc các ngày trong query phải hợp lệ.
func ExportDays(name string, fn func(c *gin.Context, a *service.Actor, d []day.Day) ([]byte, error), days ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if d, ok := queryDays(c, days...); ok {
			data, err := fn(c, ActorOf(c), d)
			xlsx(c, name, data, err)
		}
	}
}

// Sensitive chặn người không được xem số giấy tờ, dùng thêm vào quyền chính của route.
func Sensitive(next gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		if !ActorOf(c).Can("guests:sensitive") {
			response.Fail(c, apperr.Forbidden)
			return
		}
		next(c)
	}
}

func (h *Controller) upload(c *gin.Context, of service.FileOwner) {
	f, _, err := c.Request.FormFile("file")
	if err != nil {
		response.Fail(c, apperr.Bad(fmt.Sprintf("Hãy chọn file, tối đa %d MB.", h.cfg.Storage.MaxUploadMB)))
		return
	}
	defer f.Close()
	send(c, done, h.s.Upload(c, ActorOf(c), of, c.PostForm("kind"), io.Reader(f)))
}

func (h *Controller) UploadGuestFile(c *gin.Context) {
	if id, ok := paramID(c); ok {
		h.upload(c, service.FileOwner{GuestID: &id})
	}
}

func (h *Controller) UploadContract(c *gin.Context) {
	if id, ok := paramID(c); ok {
		h.upload(c, service.FileOwner{BookingID: &id})
	}
}

func (h *Controller) UploadRenewal(c *gin.Context) {
	id, ok := paramID(c)
	if !ok {
		return
	}
	f, _, err := c.Request.FormFile("file")
	if err != nil {
		response.Fail(c, apperr.Bad(fmt.Sprintf("Hãy chọn file, tối đa %d MB.", h.cfg.Storage.MaxUploadMB)))
		return
	}
	defer f.Close()
	send(c, done, h.s.UploadRenewal(c, ActorOf(c), id, f))
}

func (h *Controller) UploadMeterPhoto(c *gin.Context) {
	id, ok := paramID(c)
	if !ok {
		return
	}
	f, _, err := c.Request.FormFile("file")
	if err != nil {
		response.Fail(c, apperr.Bad(fmt.Sprintf("Hãy chọn ảnh, tối đa %d MB.", h.cfg.Storage.MaxUploadMB)))
		return
	}
	defer f.Close()
	send(c, done, h.s.UploadMeterPhoto(c, ActorOf(c), id, c.PostForm("kind"), f))
}

func (h *Controller) UploadVisitorFile(c *gin.Context) {
	if id, ok := paramID(c); ok {
		h.upload(c, service.FileOwner{VisitorID: &id})
	}
}

func (h *Controller) File(c *gin.Context) {
	data, mime, err := h.s.OpenFile(c, c.Param("id"))
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.Header("Content-Disposition", "inline")
	c.Header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
	c.Data(http.StatusOK, mime, data)
}

func (h *Controller) DeleteFile(c *gin.Context) {
	send(c, done, h.s.DeleteFile(c, ActorOf(c), c.Param("id")))
}

func (h *Controller) InspectBackup(c *gin.Context) {
	v, err := h.s.InspectBackup(c.Param("name"))
	send(c, v, err)
}

func (h *Controller) DownloadBackup(c *gin.Context) {
	path, err := h.s.BackupPath(c, ActorOf(c), c.Param("name"))
	if err != nil {
		response.Fail(c, err)
		return
	}
	c.FileAttachment(path, c.Param("name"))
}

func (h *Controller) RestoreBackup(c *gin.Context) {
	var in service.RestoreInput
	if bind(c, &in) {
		send(c, done, h.s.RestoreBackup(c, ActorOf(c), c.Param("name"), in))
	}
}

// Create nhận nội dung và trả về mã của dòng vừa tạo.
func Create[In any](fn func(ctx context.Context, a *service.Actor, in In) (int64, error)) gin.HandlerFunc {
	return PostData(func(ctx context.Context, a *service.Actor, in In) (gin.H, error) {
		id, err := fn(ctx, a, in)
		return gin.H{"id": id}, err
	})
}

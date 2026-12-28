package service

import (
	"cmp"
	"context"
	"fmt"
	netmail "net/mail"
	"strconv"
	"strings"
	"time"

	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Thư báo có khách hỏi phòng ─────────────

// emailList tách danh sách địa chỉ người dùng nhập, cách nhau bằng dấu phẩy.
func emailList(text string) ([]string, error) {
	out := []string{}
	for _, x := range strings.FieldsFunc(text, func(r rune) bool { return r == ',' || r == ';' || r == ' ' || r == '\n' }) {
		a, err := netmail.ParseAddress(x)
		if err != nil || a.Address != x {
			return nil, apperr.Field("request_emails", "Địa chỉ "+x+" không đúng.")
		}
		out = append(out, x)
	}
	if len(out) > 5 {
		return nil, apperr.Field("request_emails", "Tối đa 5 địa chỉ.")
	}
	return out, nil
}

func recipients(c repo.Setting) []string {
	if to, _ := emailList(c.RequestEmails); len(to) > 0 {
		return to
	}
	if c.ContactEmail != "" {
		return []string{c.ContactEmail}
	}
	return nil
}

var weekdays = [7]string{"Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"}

func (s *Service) requestMail(ctx context.Context, c repo.Setting, r repo.BookingRequest) (mail.Request, error) {
	site, err := s.q.GetSite(ctx)
	if err != nil {
		return mail.Request{}, err
	}
	base := site.SiteUrl
	if base == "" {
		base = fmt.Sprintf("http://%s:%d", s.cfg.Server.Host, s.cfg.Server.Port)
	}
	nights, kind := day.Between(r.CheckIn, r.CheckOut), "Theo đêm"
	if r.Type == "LONG_TERM" {
		kind = "Theo tháng"
	}
	lang := r.Lang
	if l, err := s.q.GetLookupByCode(ctx, repo.GetLookupByCodeParams{Kind: "LANGUAGE", Code: r.Lang}); err == nil {
		lang = l.NameVi
	}
	rows := []mail.Row{{Label: "Muốn thuê", Value: kind}, {Label: "Số đêm", Value: strconv.Itoa(nights)}, {Label: "Số người", Value: strconv.Itoa(int(r.Guests))}, {Label: "Khách xem trang bằng tiếng", Value: lang}}
	if l, err := s.q.GetLookupByCode(ctx, repo.GetLookupByCodeParams{Kind: "CONTACT", Code: r.ContactVia}); err == nil {
		rows = append(rows, mail.Row{Label: "Muốn được liên hệ qua", Value: l.NameVi})
	}
	rows = append(rows, mail.Row{Label: "Gửi lúc (giờ Việt Nam)", Value: r.CreatedAt.In(day.VN).Format("15:04, 02/01/2006")})
	return mail.Request{
		Subject: fmt.Sprintf("Có khách hỏi phòng %s đến %s, %d người", r.CheckIn.VN(), r.CheckOut.VN(), r.Guests),
		Preview: fmt.Sprintf("%s, %d đêm, %d người. Mở để xem cách liên hệ và trả lời khách.", kind, nights, r.Guests),
		Heading: "Có khách hỏi phòng",
		Lead:    "Yêu cầu vừa được gửi từ trang giới thiệu của " + c.PropertyName + ". Trả lời sớm thì khách dễ chốt hơn.",
		CheckIn: r.CheckIn.VN(), CheckInDay: weekdays[r.CheckIn.Weekday()], CheckOut: r.CheckOut.VN(), CheckOutDay: weekdays[r.CheckOut.Weekday()],
		Rows:   rows,
		URL:    base + "/manage/requests",
		Button: "Xem và trả lời khách",
		Note:   "Tên, cách liên hệ và lời nhắn của khách chỉ hiện sau khi đăng nhập, để thông tin của khách không nằm trong hộp thư.",
		Footer: "Thư tự động từ " + c.PropertyName + ". Đổi nơi nhận trong Quản lý, mục Cấu hình.",
	}, nil
}

// StartNotify gửi thư báo yêu cầu mới, thư cảm ơn khách đã trả phòng và dọn yêu cầu quá hạn giữ. Gửi lỗi thì thử lại thưa dần, tối đa 12 lần.
func (s *Service) StartNotify(ctx context.Context) {
	go func() {
		tick := time.NewTicker(time.Minute)
		defer tick.Stop()
		for {
			if err := s.Notify(ctx); err != nil && ctx.Err() == nil {
				zap.L().Error("gửi thư báo yêu cầu đặt phòng lỗi", zap.Error(err))
			}
			if err := s.ThankGuests(ctx); err != nil && ctx.Err() == nil {
				zap.L().Error("gửi thư cảm ơn lỗi", zap.Error(err))
			}
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			case <-s.newRequest:
			}
		}
	}()
}

func (s *Service) Notify(ctx context.Context) error {
	cfg, err := s.config(ctx)
	if err != nil {
		return err
	}
	if keep := cfg.days("request.keep_days"); keep > 0 {
		if err := s.q.PurgeBookingRequests(ctx, time.Now().AddDate(0, 0, -keep)); err != nil {
			return err
		}
	}
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return err
	}
	to := recipients(c)
	if !s.cfg.Email.Enabled() || len(to) == 0 && s.cfg.Email.TestTo == "" {
		return nil
	}
	list, err := s.q.RequestsToNotify(ctx)
	if err != nil {
		return err
	}
	for _, r := range list {
		m, err := s.requestMail(ctx, c, r)
		if err != nil {
			return err
		}
		failed := s.send(ctx, s.cfg.Email, c.PropertyName, to, m)
		if err := s.q.MarkRequestNotified(ctx, repo.MarkRequestNotifiedParams{ID: r.ID, Sent: failed == nil}); err != nil {
			return err
		}
		if failed != nil {
			return failed
		}
	}
	return nil
}

type EmailStatus struct {
	Enabled bool     `json:"enabled"`
	TestTo  string   `json:"test_to"`
	To      []string `json:"to"`
}

func (s *Service) EmailStatus(ctx context.Context, _ *Actor) (*EmailStatus, error) {
	c, err := s.q.GetSettings(ctx)
	return &EmailStatus{s.cfg.Email.Enabled(), s.cfg.Email.TestTo, append([]string{}, recipients(c)...)}, err
}

type TestEmailInput struct {
	Kind string `json:"kind" binding:"omitempty,oneof=REQUEST THANKS"`
	Lang string `json:"lang" binding:"omitempty,oneof=vi en ko zh es ru"` // chỉ dùng cho thư cảm ơn
}

// TestEmail gửi một thư mẫu với số liệu giả định, để xem thư trông thế nào và SMTP có chạy không.
func (s *Service) TestEmail(ctx context.Context, actor *Actor, in TestEmailInput) error {
	st, err := s.EmailStatus(ctx, actor)
	if err != nil {
		return err
	}
	if !st.Enabled {
		return apperr.Bad("Chưa cấu hình email. Điền mục email trong config/local.yaml rồi khởi động lại.")
	}
	if len(st.To) == 0 && st.TestTo == "" {
		return apperr.Bad("Chưa có nơi nhận. Điền địa chỉ email rồi lưu trước.")
	}
	if err := s.hit(ctx, fmt.Sprintf("test-email:%d", actor.ID), 5); err != nil {
		return err
	}
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return err
	}
	if in.Kind == "THANKS" {
		return s.testThanks(ctx, c, st.To, cmp.Or(in.Lang, "vi"))
	}
	m, err := s.requestMail(ctx, c, repo.BookingRequest{Type: "SHORT_TERM", CheckIn: day.Today().Add(7), CheckOut: day.Today().Add(10), Guests: 2, Lang: "ko", ContactVia: "KAKAOTALK", CreatedAt: time.Now()})
	if err != nil {
		return err
	}
	m.Subject = "Thư thử: " + m.Subject
	m.Lead = "Đây là thư thử với số liệu ví dụ. Khi có khách hỏi thật, bạn sẽ nhận thư giống thế này."
	if err := s.send(ctx, s.cfg.Email, c.PropertyName, st.To, m); err != nil {
		zap.L().Error("gửi thư thử lỗi", zap.Error(err))
		return apperr.Bad("Không gửi được thư. Kiểm tra lại tài khoản, mật khẩu ứng dụng và mạng của máy chủ.")
	}
	return nil
}

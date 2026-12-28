package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Thư cảm ơn, mời đánh giá ─────────────

func thanksMail(c repo.Setting, guest string, from, to day.Day, lang, link string) mail.Thanks {
	w := words(lang)
	return mail.Thanks{
		Lang: lang, Subject: fmt.Sprintf(w("th_subject"), c.PropertyName), Heading: fmt.Sprintf(w("th_heading"), guest),
		Lead: fmt.Sprintf(w("th_lead"), c.PropertyName, mailDate(lang, from), mailDate(lang, to)),
		Ask:  w("th_ask"), Button: w("th_button"), URL: link, Note: w("th_note"), ReplyTo: c.ContactEmail,
		Footer: strings.Join(filled(c.PropertyName, c.PropertyAddress, c.ContactPhone), ", "),
	}
}

// thank gửi thư cho một lần ở. actor là nil khi app tự gửi.
func (s *Service) thank(ctx context.Context, actor *Actor, b repo.ThanksInfoRow, link string) error {
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return err
	}
	lookups, err := s.q.ListLookups(ctx)
	if err != nil {
		return err
	}
	// Ngày ở thật: khách có thể tới muộn hay về sớm hơn ngày đặt.
	actual := func(t *time.Time, planned day.Day) day.Day {
		if t != nil {
			return day.Of(*t)
		}
		return planned
	}
	m := thanksMail(c, b.FullName, actual(b.ActualCheckInAt, b.CheckIn), actual(b.ActualCheckOutAt, b.CheckOut), guestLang(b.Nationality, b.AskedLang, activeMailLangs(lookups)), link)
	if err := s.send(ctx, s.cfg.Email, c.PropertyName, []string{b.Email}, m); err != nil {
		return mailError(err, b.Email)
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if s.cfg.Email.TestTo != "" { // khách chưa nhận được gì: không ghi là đã gửi, nhưng cũng không tự gửi lại mỗi phút
			return Log{Action: "EMAIL", Entity: "bookings", EntityID: b.ID, Summary: "Gửi thử thư cảm ơn của " + b.Code + " tới hộp thư thử"}, q.AddThanksTries(ctx, repo.AddThanksTriesParams{ID: b.ID, N: 100})
		}
		return Log{Action: "EMAIL", Entity: "bookings", EntityID: b.ID, Summary: "Gửi thư cảm ơn cho khách của " + b.Code}, q.MarkThanked(ctx, b.ID)
	})
}

// ThankGuests tự gửi thư cảm ơn cho khách đã trả phòng và trả đủ tiền. Chưa có link đánh giá thì không gửi.
// Mỗi địa chỉ một thư trong 30 ngày kể cả khi đặt nhiều phòng; còn phòng chưa trả thì chờ.
func (s *Service) ThankGuests(ctx context.Context) error {
	cfg, err := s.config(ctx)
	if err != nil || cfg["review.url"] == "" || !s.cfg.Email.Enabled() {
		return err
	}
	list, err := s.q.ThanksDue(ctx, time.Now().Add(-time.Duration(cfg.days("review.delay_hours"))*time.Hour))
	if err != nil {
		return err
	}
	var errs []error
	seen := map[string]bool{}
	for _, x := range list {
		if seen[x.Email] {
			continue
		}
		seen[x.Email] = true
		b, err := s.q.ThanksInfo(ctx, x.ID)
		if err != nil {
			return err
		}
		// Một địa chỉ sai không được chặn thư của khách khác. Lỗi thì thử lại thưa dần, tối đa 6 lần.
		if err := s.thank(ctx, nil, b, cfg["review.url"]); err != nil {
			errs = append(errs, err, s.q.AddThanksTries(ctx, repo.AddThanksTriesParams{ID: x.ID, N: 1}))
		}
	}
	return errors.Join(errs...)
}

// SendThanks gửi khi người dùng bấm, kể cả khi đã gửi rồi.
func (s *Service) SendThanks(ctx context.Context, actor *Actor, id int64) error {
	b, err := s.q.ThanksInfo(ctx, id)
	if err != nil {
		return err
	}
	cfg, err := s.config(ctx)
	if err != nil {
		return err
	}
	switch {
	case !s.cfg.Email.Enabled():
		return apperr.Bad("Chưa cấu hình email. Điền mục email trong config/local.yaml rồi khởi động lại.")
	case cfg["review.url"] == "":
		return apperr.Bad("Chưa có link đánh giá. Dán link ở Cấu hình, tab Thông số hệ thống, mục Thư cảm ơn.")
	case b.Status != "CHECKED_OUT":
		return apperr.Bad("Chỉ gửi thư cảm ơn sau khi khách trả phòng.")
	case b.Owing:
		return apperr.Bad("Khách còn nợ tiền. Thu đủ rồi hãy gửi thư cảm ơn.")
	case b.Email == "":
		return apperr.Bad("Khách chưa có email. Thêm email trong hồ sơ khách rồi gửi lại.")
	}
	if err := s.hit(ctx, fmt.Sprintf("thanks-email:%d", actor.ID), 40); err != nil {
		return err
	}
	if err := s.thank(ctx, actor, b, cfg["review.url"]); err != nil {
		zap.L().Error("gửi thư cảm ơn lỗi", zap.Int64("booking_id", id), zap.Error(err))
		return apperr.Bad("Không gửi được email. Kiểm tra lại địa chỉ trong hồ sơ khách và mạng của máy chủ rồi thử lại.")
	}
	return nil
}

func (s *Service) testThanks(ctx context.Context, c repo.Setting, to []string, lang string) error {
	cfg, err := s.config(ctx)
	if err != nil {
		return err
	}
	guest := map[string]string{"vi": "Nguyễn Văn A"}
	m := thanksMail(c, cmp.Or(guest[lang], "Alex"), day.Today().Add(-3), day.Today(), lang, cmp.Or(cfg["review.url"], "https://www.google.com/maps"))
	if err := s.send(ctx, s.cfg.Email, c.PropertyName, to, m); err != nil {
		zap.L().Error("gửi thư thử lỗi", zap.Error(err))
		return apperr.Bad("Không gửi được thư. Kiểm tra lại tài khoản, mật khẩu ứng dụng và mạng của máy chủ.")
	}
	return nil
}

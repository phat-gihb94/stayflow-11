package service

import (
	"context"
	"fmt"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Mức gấp của hạn tạm trú, theo ba mốc trong Cấu hình. Ngày hết hạn là ngày cuối còn được ở lại.
const (
	permitOK     = "OK"
	permitSoon   = "SOON"
	permitHigh   = "HIGH"
	permitUrgent = "URGENT"
	permitLate   = "LATE"
)

type permitDays [3]int

func (c configMap) permitDays() permitDays {
	return permitDays{c.days("notice.permit_days"), c.days("notice.permit_days_2"), c.days("notice.permit_days_3")}
}

func (p permitDays) level(expiry, on day.Day) string {
	switch left := day.Between(on, expiry); {
	case left < 0:
		return permitLate
	case left <= p[2]:
		return permitUrgent
	case left <= p[1]:
		return permitHigh
	case left <= p[0]:
		return permitSoon
	}
	return permitOK
}

// needsReminder: đã nhắc ở mốc nào thì đợi tới mốc kế tiếp mới nhắc lại, quá hạn thì nhắc mỗi ngày.
// Khách trả phòng trước khi hết hạn thì không nhắc; khách được gia hạn thì lần nhắc cũ không còn tính.
func (p permitDays) needsReminder(expiry, checkOut, today day.Day, reminded, remindedFor *day.Day) bool {
	now := p.level(expiry, today)
	if now == permitOK || now != permitLate && checkOut <= expiry {
		return false
	}
	if reminded == nil || remindedFor == nil || *remindedFor != expiry {
		return true
	}
	if now == permitLate {
		return *reminded < today
	}
	return p.level(expiry, *reminded) != now
}

// permitConflict báo khi lịch ở vượt hạn tạm trú. Trả phòng đúng ngày hết hạn thì không vượt.
func permitConflict(expiry *day.Day, checkIn, checkOut day.Day) string {
	switch {
	case expiry == nil || checkOut <= *expiry:
		return ""
	case *expiry < checkIn:
		return "Hạn tạm trú đang ghi là " + expiry.VN() + ", trước ngày nhận phòng. Hãy cập nhật theo dấu nhập cảnh mới."
	}
	return fmt.Sprintf("Chỉ được tạm trú đến %s, nhưng trả phòng sau đó %d ngày.", expiry.VN(), day.Between(*expiry, checkOut))
}

type Permit struct {
	ID          int64    `json:"id"`
	GuestID     int64    `json:"guest_id"`
	BookingID   int64    `json:"booking_id"`
	FullName    string   `json:"full_name"`
	Nationality string   `json:"nationality"`
	RoomNumber  string   `json:"room_number"`
	InHouse     bool     `json:"in_house"`
	CheckIn     day.Day  `json:"check_in"`
	CheckOut    day.Day  `json:"check_out"`
	PermitType  string   `json:"permit_type"`
	Expiry      *day.Day `json:"expiry"`
	Days        int      `json:"days"`
	Level       string   `json:"level"` // rỗng khi chưa nhập hạn
	Conflict    string   `json:"conflict"`
	Remind      bool     `json:"remind"`
	RemindedOn  *day.Day `json:"reminded_on"`
	RemindedBy  string   `json:"reminded_by"`
	Message     string   `json:"message"`
}

func (s *Service) permits(ctx context.Context) ([]Permit, error) {
	cfg, err := s.config(ctx)
	if err != nil {
		return nil, err
	}
	set, err := s.q.GetSettings(ctx)
	if err != nil {
		return nil, err
	}
	rows, err := s.q.PermitStays(ctx)
	if err != nil {
		return nil, err
	}
	points, today := cfg.permitDays(), day.Today()
	out := make([]Permit, len(rows))
	for i, r := range rows {
		p := Permit{ID: r.ID, GuestID: r.GuestID, BookingID: r.BookingID, FullName: r.FullName, Nationality: r.Nationality, RoomNumber: r.RoomNumber, InHouse: r.Status == "CHECKED_IN",
			CheckIn: r.CheckIn, CheckOut: r.CheckOut, PermitType: r.ResidencePermitType, Expiry: r.ResidencePermitExpiry, Conflict: permitConflict(r.ResidencePermitExpiry, r.CheckIn, r.CheckOut)}
		if e := r.ResidencePermitExpiry; e != nil {
			p.Days, p.Level = day.Between(today, *e), points.level(*e, today)
			if r.PermitRemindedAt != nil && r.PermitRemindedFor != nil && *r.PermitRemindedFor == *e {
				p.RemindedOn = ptr(day.Of(*r.PermitRemindedAt))
				if r.RemindedByName != nil {
					p.RemindedBy = *r.RemindedByName
				}
			}
			p.Remind = p.InHouse && points.needsReminder(*e, r.CheckOut, today, p.RemindedOn, r.PermitRemindedFor)
			p.Message = permitMessage(r.FullName, r.RoomNumber, *e, p.Days, set.PropertyName)
		}
		out[i] = p
	}
	return out, nil
}

// permitMessage soạn sẵn lời nhắc hai thứ tiếng. Quản lý sửa lại rồi tự gửi, app không gửi thay.
func permitMessage(name, room string, expiry day.Day, days int, property string) string {
	plural := func(n int) string {
		if n == 1 {
			return "1 day"
		}
		return fmt.Sprintf("%d days", n)
	}
	date := expiry.Start().Format("2 January 2006")
	var en, vi string
	if days < 0 {
		en = fmt.Sprintf("Your permitted stay in Vietnam expired on %s (%s ago). Please contact us today so we can help you with the next steps.", date, plural(-days))
		vi = fmt.Sprintf("Hạn tạm trú của bạn đã hết ngày %s (quá %d ngày). Vui lòng liên hệ với chúng tôi ngay hôm nay để được hỗ trợ.", expiry.VN(), -days)
	} else {
		leftEN, leftVI := plural(days)+" left", fmt.Sprintf("còn %d ngày", days)
		if days == 0 {
			leftEN, leftVI = "today", "hết hạn hôm nay"
		}
		en = fmt.Sprintf("Your permitted stay in Vietnam ends on %s (%s). An extension usually takes about 5 working days. Please apply early, or let us know if you plan to leave before that date.", date, leftEN)
		vi = fmt.Sprintf("Hạn tạm trú của bạn tại Việt Nam là ngày %s (%s). Thủ tục gia hạn thường mất khoảng 5 ngày làm việc. Bạn vui lòng làm sớm, hoặc báo cho chúng tôi nếu bạn rời đi trước ngày này.", expiry.VN(), leftVI)
	}
	return fmt.Sprintf("Dear %s (Room %s),\n\n%s\nAfter the extension, please send us a photo of the new stamp or document.\n\n---\n\nChào %s (Phòng %s),\n\n%s\nSau khi gia hạn, bạn gửi cho chúng tôi ảnh dấu hoặc giấy tờ mới nhé.\n\n%s", name, room, en, name, room, vi, property)
}

// ListPermits: Status REMIND là các khách cần nhắc, MISSING là chưa nhập hạn. Khách đang ở đứng trước, rồi tới hạn gần nhất.
func (s *Service) ListPermits(ctx context.Context, _ *Actor, in Query) (List[Permit], error) {
	all, err := s.permits(ctx)
	rows := []Permit{}
	for _, inHouse := range []bool{true, false} {
		for _, p := range all {
			if p.InHouse == inHouse && in.Has(p.FullName, p.RoomNumber) && (in.Status == "" || in.Status == "REMIND" && p.Remind || in.Status == "MISSING" && p.Expiry == nil) {
				rows = append(rows, p)
			}
		}
	}
	return PageOf(rows, in.Page), err
}

func (s *Service) MarkPermitReminded(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		g, err := q.MarkPermitReminded(ctx, repo.MarkPermitRemindedParams{ID: id, UserID: &actor.ID})
		return Log{Action: "REMIND", Entity: "guests", EntityID: g.ID, Summary: "Đã nhắc " + g.FullName + " về hạn tạm trú"}, err
	})
}

// assertPermit chặn một lần khi ngày trả phòng sau hạn tạm trú; người dùng xác nhận thì cho qua.
func assertPermit(ctx context.Context, q *repo.Queries, b repo.Booking, checkOut day.Day, confirmed bool) error {
	if confirmed {
		return nil
	}
	msg, err := permitWarning(ctx, q, b, checkOut)
	if err != nil || msg == "" {
		return err
	}
	return apperr.Confirm("confirm", msg+" Vẫn đổi ngày?")
}

// permitWarning là lời nhắc khi hạn tạm trú của khách nào đó hết trước ngày trả mới, trống nếu không ai vướng.
func permitWarning(ctx context.Context, q *repo.Queries, b repo.Booking, checkOut day.Day) (string, error) {
	guests, err := q.ListBookingGuests(ctx, b.ID)
	if err != nil {
		return "", err
	}
	for _, r := range guests {
		g, err := q.GetGuest(ctx, r.GuestID)
		if err != nil {
			return "", err
		}
		if msg := permitConflict(g.ResidencePermitExpiry, b.CheckIn, checkOut); msg != "" && r.LeftAt == nil && g.Nationality != "VN" {
			return g.FullName + ": " + msg, nil
		}
	}
	return "", nil
}

package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Yêu cầu của khách về dữ liệu cá nhân. Số ngày phải làm xong tính từ ngày nhận, được gia hạn một lần thêm đúng số ngày đó.
var (
	dataRequestName = map[string]string{"VIEW": "Xem dữ liệu của mình", "CORRECT": "Sửa dữ liệu sai", "WITHDRAW": "Ngừng dùng dữ liệu", "DELETE": "Xóa dữ liệu"}
	dataRequestDays = map[string]int{"VIEW": 10, "CORRECT": 10, "WITHDRAW": 15, "DELETE": 20}
)

const ackWorkdays = 2 // số ngày làm việc để báo cho khách là đã nhận yêu cầu

// ackDue bỏ thứ Bảy, Chủ nhật. Chưa tính ngày lễ, nên hạn báo ra có thể sớm hơn thật chứ không trễ hơn.
func ackDue(received day.Day) day.Day {
	for left := ackWorkdays; left > 0; {
		received = received.Add(1)
		if w := received.Weekday(); w != 0 && w != 6 {
			left--
		}
	}
	return received
}

func dataRequestDue(r repo.DataRequest) day.Day {
	days := dataRequestDays[r.Kind]
	if r.Extended {
		days *= 2
	}
	return r.ReceivedDate.Add(days)
}

type DataRequest struct {
	ID           int64      `json:"id"`
	GuestID      *int64     `json:"guest_id"`
	PersonName   string     `json:"person_name"`
	Contact      string     `json:"contact"`
	Kind         string     `json:"kind"`
	ReceivedDate day.Day    `json:"received_date"`
	Note         string     `json:"note"`
	Acked        bool       `json:"acked"`
	Extended     bool       `json:"extended"`
	FinalDue     day.Day    `json:"final_due"`
	StepDue      day.Day    `json:"step_due"` // hạn của việc kế tiếp: báo đã nhận trước, rồi mới tới làm xong
	Late         bool       `json:"late"`
	DoneAt       *time.Time `json:"done_at"`
	DoneBy       string     `json:"done_by"`
	Result       string     `json:"result"`
	Version      int32      `json:"version"`
}

func dataRequestView(r repo.DataRequest) DataRequest {
	v := DataRequest{ID: r.ID, GuestID: r.GuestID, PersonName: r.PersonName, Contact: r.Contact, Kind: r.Kind, ReceivedDate: r.ReceivedDate, Note: r.Note, Acked: r.AckedAt != nil, Extended: r.Extended,
		FinalDue: dataRequestDue(r), DoneAt: r.DoneAt, Result: r.Result, Version: r.Version}
	v.StepDue = v.FinalDue
	if !v.Acked {
		v.StepDue = ackDue(r.ReceivedDate)
	}
	v.Late = r.DoneAt == nil && v.StepDue < day.Today()
	return v
}

// ListDataRequests: Status DONE là đã xong, còn lại là đang chờ.
func (s *Service) ListDataRequests(ctx context.Context, _ *Actor, in Query) (List[DataRequest], error) {
	limit, offset := in.bounds()
	rows, err := s.q.ListDataRequests(ctx, repo.ListDataRequestsParams{Status: in.Status, Search: in.Search, Lim: limit, Off: offset})
	out := List[DataRequest]{Items: make([]DataRequest, len(rows))}
	for i, r := range rows {
		v := dataRequestView(repo.DataRequest{ID: r.ID, GuestID: r.GuestID, PersonName: r.PersonName, Contact: r.Contact, Kind: r.Kind, ReceivedDate: r.ReceivedDate, Note: r.Note, AckedAt: r.AckedAt, Extended: r.Extended, DoneAt: r.DoneAt, Result: r.Result, Version: r.Version})
		if r.DoneByName != nil {
			v.DoneBy = *r.DoneByName
		}
		out.Total, out.Items[i] = r.TotalCount, v
	}
	return out, err
}

func (s *Service) openDataRequests(ctx context.Context) ([]DataRequest, error) {
	rows, err := s.q.OpenDataRequests(ctx)
	out := make([]DataRequest, len(rows))
	for i, r := range rows {
		out[i] = dataRequestView(r)
	}
	return out, err
}

type DataRequestInput struct {
	GuestID      *int64  `json:"guest_id"`
	PersonName   string  `json:"person_name" binding:"max=100"`
	Contact      string  `json:"contact" binding:"max=100"`
	Kind         string  `json:"kind" binding:"required,oneof=VIEW CORRECT WITHDRAW DELETE"`
	ReceivedDate day.Day `json:"received_date" binding:"required"`
	Note         string  `json:"note" binding:"max=1000"`
}

func (s *Service) CreateDataRequest(ctx context.Context, actor *Actor, in DataRequestInput) error {
	if in.ReceivedDate > day.Today() {
		return apperr.Field("received_date", "Không chọn ngày trong tương lai.")
	}
	name, contact := strings.TrimSpace(in.PersonName), strings.TrimSpace(in.Contact)
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if in.GuestID != nil {
			g, err := q.GetGuest(ctx, *in.GuestID)
			if err != nil {
				return Log{}, err
			}
			name = g.FullName
			for _, c := range []string{g.Phone, g.Email} {
				if contact == "" {
					contact = c
				}
			}
		}
		if name == "" {
			return Log{}, apperr.Field("person_name", "Hãy nhập tên người yêu cầu.")
		}
		id, err := q.CreateDataRequest(ctx, repo.CreateDataRequestParams{GuestID: in.GuestID, PersonName: name, Contact: contact, Kind: in.Kind, ReceivedDate: in.ReceivedDate, Note: strings.TrimSpace(in.Note)})
		return Log{Action: "CREATE", Entity: "data_requests", EntityID: id, Summary: fmt.Sprintf("Ghi yêu cầu về dữ liệu của %s: %s", name, dataRequestName[in.Kind])}, err
	})
}

type DataRequestStep struct {
	Version int32  `json:"version" binding:"required"`
	Step    string `json:"step" binding:"required,oneof=ACK EXTEND DONE"`
	Result  string `json:"result" binding:"max=1000"`
}

// UpdateDataRequest làm một bước: báo đã nhận, gia hạn một lần, hoặc ghi kết quả.
func (s *Service) UpdateDataRequest(ctx context.Context, actor *Actor, id int64, in DataRequestStep) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		r, err := q.LockDataRequest(ctx, repo.LockDataRequestParams{ID: id, Version: in.Version})
		if errors.Is(err, pgx.ErrNoRows) {
			return Log{}, apperr.Stale
		}
		if err != nil {
			return Log{}, err
		}
		p := repo.SaveDataRequestParams{ID: id, Version: in.Version, AckedAt: r.AckedAt, Extended: r.Extended}
		var what string
		switch in.Step {
		case "ACK":
			if r.AckedAt != nil {
				return Log{}, apperr.Stale
			}
			p.AckedAt, what = ptr(time.Now()), "Đã báo nhận yêu cầu"
		case "EXTEND":
			if r.Extended {
				return Log{}, apperr.Bad("Yêu cầu này đã gia hạn một lần rồi.")
			}
			if dataRequestDue(r) < day.Today() {
				return Log{}, apperr.Bad("Đã quá hạn nên không gia hạn được nữa. Hãy làm xong sớm nhất có thể.")
			}
			p.Extended, what = true, "Gia hạn trả lời yêu cầu"
		case "DONE":
			if p.Result = strings.TrimSpace(in.Result); p.Result == "" {
				return Log{}, apperr.Field("result", "Hãy ghi đã làm gì cho khách.")
			}
			p.DoneAt, p.DoneBy, what = ptr(time.Now()), &actor.ID, "Làm xong yêu cầu"
		}
		return Log{Action: "UPDATE", Entity: "data_requests", EntityID: id, Summary: what + " về dữ liệu của " + r.PersonName}, stale(q.SaveDataRequest(ctx, p))
	})
}

type PrivacyNotice struct {
	Name       string `json:"name"`
	Phone      string `json:"phone"`
	KeepMonths int32  `json:"keep_months"`
}

// PrivacyNotice là số liệu để in thông báo về dữ liệu cá nhân, lấy từ Cấu hình.
func (s *Service) PrivacyNotice(ctx context.Context, _ *Actor) (PrivacyNotice, error) {
	c, err := s.q.GetSettings(ctx)
	return PrivacyNotice{Name: c.PropertyName, Phone: c.ContactPhone, KeepMonths: c.IDPhotoRetentionMonths}, err
}

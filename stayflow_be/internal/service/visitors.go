package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

const visitorContext = "visitor-id-number"

type VisitorInput struct {
	BookingID int64  `json:"booking_id" binding:"required"`
	FullName  string `json:"full_name" binding:"required,max=100"`
	IDType    string `json:"id_type" binding:"required,oneof=CCCD PASSPORT OTHER"`
	IDNumber  string `json:"id_number" binding:"required,max=30"`
	Phone     string `json:"phone" binding:"max=30"`
	Notes     string `json:"notes" binding:"max=300"`
}

type Visitor struct {
	ID         int64      `json:"id"`
	BookingID  int64      `json:"booking_id"`
	Code       string     `json:"code"`
	RoomNumber string     `json:"room_number"`
	HostName   string     `json:"host_name"`
	FullName   string     `json:"full_name"`
	IDType     string     `json:"id_type"`
	IDNumber   string     `json:"id_number"`
	Phone      string     `json:"phone"`
	Notes      string     `json:"notes"`
	ArrivedAt  time.Time  `json:"arrived_at"`
	LeftAt     *time.Time `json:"left_at"`
	RecordedBy string     `json:"recorded_by"`
}

func visitorNumber(v string) string {
	return normalizeID(strings.NewReplacer(".", "", "-", "").Replace(v))
}

// CreateVisitor trả về mã dòng vừa ghi, để giao diện gửi ảnh giấy tờ vào đúng người.
func (s *Service) CreateVisitor(ctx context.Context, actor *Actor, in VisitorInput) (id int64, err error) {
	number := visitorNumber(in.IDNumber)
	if number == "" {
		return 0, apperr.Field("id_number", "Hãy nhập số giấy tờ.")
	}
	if in.IDType == "CCCD" && (len(number) != 12 || strings.Trim(number, "0123456789") != "") {
		return 0, apperr.Field("id_number", "Số CCCD phải đủ 12 chữ số.")
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, in.BookingID)
		if err != nil {
			return Log{}, err
		}
		if b.Status != "CHECKED_IN" {
			return Log{}, apperr.Field("booking_id", "Chỉ ghi người đến thăm khi khách đang ở.")
		}
		room, err := q.GetRoom(ctx, b.RoomID)
		if err != nil {
			return Log{}, err
		}
		name := strings.TrimSpace(in.FullName)
		id, err = q.CreateVisitor(ctx, repo.CreateVisitorParams{BookingID: b.ID, RoomID: b.RoomID, FullName: name, IDType: in.IDType, IDNumberEnc: s.pii.Seal([]byte(number), visitorContext),
			IDNumberHash: s.pii.Index(number), Phone: strings.TrimSpace(in.Phone), Notes: strings.TrimSpace(in.Notes), RecordedBy: &actor.ID})
		return Log{Action: "VISITOR", Entity: "visitors", EntityID: id, Summary: fmt.Sprintf("Ghi người đến thăm %s, phòng %s (%s)", name, room.RoomNumber, b.Code)}, err
	})
	return id, err
}

func (s *Service) VisitorLeft(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		v, err := q.GetVisitor(ctx, id)
		if err != nil {
			return Log{}, err
		}
		n, err := q.VisitorLeft(ctx, id)
		if err == nil && n == 0 {
			err = apperr.Bad("Người này đã được ghi là ra về.")
		}
		return Log{Action: "VISITOR", Entity: "visitors", EntityID: id, Summary: v.FullName + " rời phòng " + v.RoomNumber}, err
	})
}

// ListVisitors: Status INSIDE là đang ở trong nhà, LEFT là đã về. Tìm được theo số giấy tờ khi gõ đủ số.
func (s *Service) ListVisitors(ctx context.Context, _ *Actor, in Query) (List[Visitor], error) {
	limit, offset := in.bounds()
	return s.visitors(ctx, repo.ListVisitorsParams{Status: in.Status, Search: in.Search, IDHash: s.pii.Index(normalizeID(in.Search)), Lim: limit, Off: offset})
}

func (s *Service) visitors(ctx context.Context, p repo.ListVisitorsParams) (List[Visitor], error) {
	rows, err := s.q.ListVisitors(ctx, p)
	out := List[Visitor]{Items: make([]Visitor, len(rows))}
	for i, r := range rows {
		number, e := s.unseal(r.IDNumberEnc, visitorContext)
		err = errors.Join(err, e)
		out.Total = r.TotalCount
		v := Visitor{ID: r.ID, BookingID: r.BookingID, Code: r.Code, RoomNumber: r.RoomNumber, HostName: r.HostName, FullName: r.FullName, IDType: r.IDType, IDNumber: number, Phone: r.Phone, Notes: r.Notes, ArrivedAt: r.ArrivedAt, LeftAt: r.LeftAt}
		if r.RecordedByName != nil {
			v.RecordedBy = *r.RecordedByName
		}
		out.Items[i] = v
	}
	return out, err
}

type KnownVisitor struct {
	FullName string `json:"full_name"`
	IDType   string `json:"id_type"`
	IDNumber string `json:"id_number"`
	Phone    string `json:"phone"`
}

// KnownVisitors là những người từng đến, mỗi người một dòng, để ghi lại lần sau khỏi gõ.
func (s *Service) KnownVisitors(ctx context.Context, _ *Actor) ([]KnownVisitor, error) {
	rows, err := s.q.KnownVisitors(ctx)
	out := make([]KnownVisitor, len(rows))
	for i, r := range rows {
		number, e := s.unseal(r.IDNumberEnc, visitorContext)
		err = errors.Join(err, e)
		out[i] = KnownVisitor{FullName: r.FullName, IDType: r.IDType, IDNumber: number, Phone: r.Phone}
	}
	return out, err
}

// VisitorFiles gồm cả ảnh chụp ở các lần đến trước của cùng người đó, nên không phải chụp lại.
func (s *Service) VisitorFiles(ctx context.Context, _ *Actor, id int64) ([]repo.File, error) {
	return s.q.VisitorFiles(ctx, id)
}

func (s *Service) ExportVisitors(ctx context.Context, actor *Actor, f SearchFilter) ([]byte, error) {
	if !actor.Can("guests:sensitive") || !actor.Can("guests:declare") {
		return nil, apperr.Forbidden
	}
	list, err := s.visitors(ctx, repo.ListVisitorsParams{Search: f.Search, IDHash: s.pii.Index(normalizeID(f.Search)), Lim: maxExportRows + 1})
	if err = errors.Join(err, tooMany(list.Items, maxExportRows)); err != nil {
		return nil, err
	}
	t := sheet{name: "Người đến thăm", title: "SỔ NGƯỜI ĐẾN THĂM", subtitle: describe(count(len(list.Items), "lượt"), searched(f.Search)),
		notes: []string{"File có thông tin cá nhân. Chỉ gửi cho người có trách nhiệm và xóa khi dùng xong."},
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Họ và tên", width: 25}, {name: "Loại giấy tờ", width: 14}, {name: "Số giấy tờ", width: 16, center: true}, {name: "Số điện thoại", width: 14, center: true}, {name: "Phòng", width: 9, center: true},
			{name: "Khách được thăm", width: 25}, {name: "Mã đặt phòng", width: 16}, {name: "Vào lúc", width: 17}, {name: "Ra lúc", width: 17}, {name: "Người ghi", width: 18}, {name: "Ghi chú", width: 24}}}
	for i, v := range list.Items {
		t.rows = append(t.rows, []any{i + 1, v.FullName, idTypeVN[v.IDType], v.IDNumber, v.Phone, v.RoomNumber, v.HostName, v.Code, &v.ArrivedAt, v.LeftAt, v.RecordedBy, v.Notes})
	}
	b, err := s.newBook(ctx, actor)
	if err != nil {
		return nil, err
	}
	b.table(t)
	return s.loggedExport(ctx, actor, b, "visitors", fmt.Sprintf("Xuất Excel sổ người đến thăm, %d lượt", len(list.Items)))
}

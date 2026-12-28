package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type HistoryFilter struct {
	Search string  `form:"search" binding:"max=100"`
	Room   string  `form:"room" binding:"max=20"`
	Month  day.Day `form:"month"` // ngày đầu tháng; bỏ trống là mọi lúc
	Who    string  `form:"who" binding:"omitempty,oneof=GUEST VISITOR"`
	Now    bool    `form:"now"` // chỉ người đang ở trong nhà
}

type HistoryQuery struct {
	Page
	HistoryFilter
}

// StayRow là một người ở một phòng. Chuyển phòng giữa kỳ thì người đó có nhiều dòng.
type StayRow struct {
	Kind        string     `json:"kind"`
	BookingID   int64      `json:"booking_id"`
	GuestID     int64      `json:"guest_id"`
	RoomNumber  string     `json:"room_number"`
	FullName    string     `json:"full_name"`
	Nationality string     `json:"nationality"`
	IDType      string     `json:"id_type"`
	IDNumber    string     `json:"id_number"`
	FromAt      time.Time  `json:"from_at"`
	ToAt        *time.Time `json:"to_at"`
	Nights      int        `json:"nights"`
	CheckOut    day.Day    `json:"check_out"`
	Code        string     `json:"code"`
	Type        string     `json:"type"`
	Source      string     `json:"source"`
	HostName    string     `json:"host_name"`
}

func (s *Service) ListHistory(ctx context.Context, actor *Actor, in HistoryQuery) (List[StayRow], error) {
	limit, offset := in.bounds()
	return s.history(ctx, actor, in.HistoryFilter, limit, offset)
}

func (s *Service) history(ctx context.Context, actor *Actor, f HistoryFilter, limit, offset int32) (List[StayRow], error) {
	secret := actor.Can("guests:sensitive")
	from, to, err := Range{}.times()
	if f.Month != "" {
		month, bad := day.Parse(string(f.Month))
		if bad != nil {
			return List[StayRow]{}, apperr.Bad("Tháng không hợp lệ.")
		}
		from, to = month.MonthStart().Start(), month.NextMonth().Start()
	} else if err != nil {
		return List[StayRow]{}, err
	}
	p := repo.StayHistoryParams{Who: f.Who, Visitors: secret, Room: f.Room, Current: f.Now, FromDay: from, ToDay: to, Search: strings.TrimSpace(f.Search), Lim: limit, Off: offset}
	if secret && p.Search != "" {
		p.IDHash = s.pii.Index(normalizeID(p.Search))
	}
	rows, err := s.q.StayHistory(ctx, p)
	out := List[StayRow]{Items: make([]StayRow, len(rows))}
	for i, r := range rows {
		v := StayRow{Kind: r.Kind, BookingID: r.BookingID, GuestID: r.GuestID, RoomNumber: r.RoomNumber, FullName: r.FullName, Nationality: r.Nationality, IDType: r.IDType,
			FromAt: r.FromAt, CheckOut: r.CheckOut, Code: r.Code, Type: r.Type, Source: r.Source, HostName: r.HostName, Nights: day.Between(day.Of(r.FromAt), day.Of(r.ToAt))}
		if !r.Current {
			v.ToAt = &r.ToAt
		}
		if secret {
			box := idContext
			if r.Kind == "VISITOR" {
				box = visitorContext
			}
			var e error
			v.IDNumber, e = s.unseal(r.IDNumberEnc, box)
			err = errors.Join(err, e)
		}
		out.Total, out.Items[i] = r.TotalCount, v
	}
	return out, err
}

func (s *Service) ExportHistory(ctx context.Context, actor *Actor, f HistoryFilter) ([]byte, error) {
	if !actor.Can("guests:sensitive") || !actor.Can("guests:declare") {
		return nil, apperr.Forbidden
	}
	sources, _, e1 := s.lookupNames(ctx, "SOURCE")
	list, e2 := s.history(ctx, actor, f, maxExportRows+1, 0)
	if err := errors.Join(e1, e2, tooMany(list.Items, maxExportRows)); err != nil {
		return nil, err
	}
	notes := []string{"File có thông tin cá nhân. Chỉ gửi cho người có trách nhiệm và xóa khi dùng xong."}
	who := []column{{name: "STT", width: 6, center: true}, {name: "Phòng", width: 9, center: true}, {name: "Họ và tên", width: 25}}
	doc := []column{{name: "Loại giấy tờ", width: 14}, {name: "Số giấy tờ", width: 16, center: true}}
	guests := sheet{name: "Khách ở", title: "LỊCH SỬ KHÁCH Ở", notes: notes, cols: append(append(append([]column{}, who...), column{name: "Quốc tịch", width: 10, center: true}), append(doc, column{name: "Từ lúc", width: 17}, column{name: "Đến lúc", width: 17}, column{name: "Số đêm", width: 9, center: true}, column{name: "Nguồn", width: 14}, column{name: "Mã đặt phòng", width: 16})...)}
	visitors := sheet{name: "Người đến thăm", title: "NGƯỜI ĐẾN THĂM", notes: notes, cols: append(append(append([]column{}, who...), doc...), column{name: "Thăm khách", width: 25}, column{name: "Vào lúc", width: 17}, column{name: "Ra lúc", width: 17}, column{name: "Mã đặt phòng", width: 16})}
	for _, r := range list.Items {
		if r.Kind == "VISITOR" {
			visitors.rows = append(visitors.rows, []any{len(visitors.rows) + 1, r.RoomNumber, r.FullName, idTypeVN[r.IDType], r.IDNumber, r.HostName, &r.FromAt, r.ToAt, r.Code})
			continue
		}
		source := sources[r.Source]
		guests.rows = append(guests.rows, []any{len(guests.rows) + 1, r.RoomNumber, r.FullName, r.Nationality, idTypeVN[r.IDType], r.IDNumber, &r.FromAt, r.ToAt, r.Nights, source, r.Code})
	}
	guests.subtitle, visitors.subtitle = count(len(guests.rows), "lượt ở"), count(len(visitors.rows), "lượt đến thăm")
	b, err := s.newBook(ctx, actor)
	if err != nil {
		return nil, err
	}
	b.table(guests)
	b.table(visitors)
	return s.loggedExport(ctx, actor, b, "booking_guests", fmt.Sprintf("Xuất Excel lịch sử ở, %d dòng", len(list.Items)))
}

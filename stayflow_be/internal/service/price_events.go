package service

import (
	"context"
	"errors"
	"fmt"
	"slices"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Giá theo sự kiện ─────────────

type EventInput struct {
	Name    string  `json:"name" binding:"required,max=60"`
	From    day.Day `json:"from_date" binding:"required"`
	To      day.Day `json:"to_date" binding:"required"` // tính cả đêm này
	Mode    string  `json:"mode" binding:"required,oneof=PERCENT AMOUNT"`
	Value   int64   `json:"value" binding:"required,min=-100000000,max=100000000"` // số âm là giảm giá
	RoomIDs []int64 `json:"room_ids" binding:"required,min=1,max=100"`
	ID      int64   `json:"id"` // sự kiện đang sửa, khi xem trước
}

func (in EventInput) check() error {
	if in.To < in.From || day.Between(in.From, in.To) > 92 {
		return apperr.Field("to_date", "Khoảng ngày không hợp lệ (tối đa 3 tháng).")
	}
	if in.To < day.Today() {
		return apperr.Field("to_date", "Sự kiện này đã qua.")
	}
	if in.Mode == "PERCENT" && (in.Value < -90 || in.Value > 500) {
		return apperr.Field("value", "Mức tăng giảm từ -90% tới 500%.")
	}
	return nil
}

// eventPrice cộng mức tăng vào giá thường của đêm đó, làm tròn lên. Không bao giờ âm.
func eventPrice(base int64, mode string, value, round int64) int64 {
	p := base + value
	if mode == "PERCENT" {
		p = (base*(100+value) + 99) / 100
	}
	round = max(round, 1)
	return max((p+round-1)/round*round, 0)
}

type EventRoom struct {
	RoomID     int64  `json:"room_id"`
	RoomNumber string `json:"room_number"`
	OldMin     int64  `json:"old_min"`
	OldMax     int64  `json:"old_max"`
	NewMin     int64  `json:"new_min"`
	NewMax     int64  `json:"new_max"`
	Replaced   int    `json:"replaced"` // số đêm đang có giá riêng đặt tay, sẽ bị thay
	Booked     int64  `json:"booked"`   // số đêm đã có người đặt, giữ giá cũ
}

type EventPreview struct {
	Nights int         `json:"nights"`
	Rooms  []EventRoom `json:"rooms"`
}

type eventNight struct {
	room  int64
	date  day.Day
	price int64
}

// planEvent tính giá từng đêm. Giá gốc luôn là giá thường hoặc cuối tuần, không cộng chồng lên giá riêng có sẵn.
func (s *Service) planEvent(ctx context.Context, q *repo.Queries, in EventInput) (*EventPreview, []eventNight, error) {
	if err := in.check(); err != nil {
		return nil, nil, err
	}
	rooms, e1 := q.ListRooms(ctx)
	events, e2 := q.ListPriceEvents(ctx)
	rates, e3 := q.ListRates(ctx, repo.ListRatesParams{FromDate: in.From, ToDate: in.To.Add(1)})
	booked, e4 := q.CountBookedNights(ctx, repo.CountBookedNightsParams{FromDate: in.From, ToDate: in.To})
	c, e5 := q.GetSettings(ctx)
	cfg, e6 := s.config(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6); err != nil {
		return nil, nil, err
	}
	for _, e := range events {
		if e.ID != in.ID && e.FromDate <= in.To && e.ToDate >= in.From && slices.ContainsFunc(e.RoomIds, func(id int64) bool { return slices.Contains(in.RoomIDs, id) }) {
			return nil, nil, apperr.Field("from_date", fmt.Sprintf("Trùng ngày với sự kiện “%s” (%s – %s). Hãy sửa sự kiện đó hoặc chọn phòng khác.", e.Name, e.FromDate.VN(), e.ToDate.VN()))
		}
	}
	out := &EventPreview{Nights: day.Between(in.From, in.To) + 1, Rooms: []EventRoom{}}
	var nights []eventNight
	round := int64(cfg.days("price.round_to"))
	for _, r := range rooms {
		if !slices.Contains(in.RoomIDs, r.ID) {
			continue
		}
		v := EventRoom{RoomID: r.ID, RoomNumber: r.RoomNumber}
		for i, n := range nightPrices(r, nil, c.WeekendDays, in.From, in.To.Add(1)) {
			p := eventPrice(n.Price, in.Mode, in.Value, round)
			if i == 0 {
				v.OldMin, v.OldMax, v.NewMin, v.NewMax = n.Price, n.Price, p, p
			}
			v.OldMin, v.OldMax, v.NewMin, v.NewMax = min(v.OldMin, n.Price), max(v.OldMax, n.Price), min(v.NewMin, p), max(v.NewMax, p)
			nights = append(nights, eventNight{r.ID, n.Date, p})
		}
		for _, x := range rates {
			if x.RoomID == r.ID && x.EventID == nil {
				v.Replaced++
			}
		}
		for _, b := range booked {
			if b.RoomID == r.ID {
				v.Booked = b.Nights
			}
		}
		out.Rooms = append(out.Rooms, v)
	}
	if len(out.Rooms) != len(slices.Compact(slices.Sorted(slices.Values(in.RoomIDs)))) {
		return nil, nil, apperr.Field("room_ids", "Có phòng không còn tồn tại. Hãy tải lại trang.")
	}
	return out, nights, nil
}

func (s *Service) PreviewEvent(ctx context.Context, _ *Actor, in EventInput) (*EventPreview, error) {
	p, _, err := s.planEvent(ctx, s.q, in)
	return p, err
}

func (s *Service) ListPriceEvents(ctx context.Context, _ *Actor) ([]repo.PriceEvent, error) {
	return s.q.ListPriceEvents(ctx)
}

// SaveEvent ghi sự kiện và giá từng đêm. Đặt phòng đã có giữ nguyên giá, vì giá mỗi đêm được chốt lúc đặt.
func (s *Service) SaveEvent(ctx context.Context, actor *Actor, id int64, in EventInput) error {
	in.ID = id
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		plan, nights, err := s.planEvent(ctx, q, in)
		if err != nil {
			return Log{}, err
		}
		action := "UPDATE"
		if id == 0 {
			action = "CREATE"
			if id, err = q.CreatePriceEvent(ctx, repo.CreatePriceEventParams{Name: in.Name, FromDate: in.From, ToDate: in.To, Mode: in.Mode, Value: in.Value, RoomIds: in.RoomIDs}); err != nil {
				return Log{}, err
			}
		} else {
			n, err := q.UpdatePriceEvent(ctx, repo.UpdatePriceEventParams{ID: id, Name: in.Name, FromDate: in.From, ToDate: in.To, Mode: in.Mode, Value: in.Value, RoomIds: in.RoomIDs})
			if err != nil {
				return Log{}, err
			}
			if n == 0 {
				return Log{}, apperr.NotFound
			}
			if err := q.ClearEventRates(ctx, &id); err != nil {
				return Log{}, err
			}
		}
		for _, n := range nights {
			if err := q.SetEventRate(ctx, repo.SetEventRateParams{RoomID: n.room, Date: n.date, Price: n.price, Label: in.Name, EventID: &id}); err != nil {
				return Log{}, err
			}
		}
		change := fmt.Sprintf("%+d%%", in.Value)
		if in.Mode == "AMOUNT" {
			change = vnd(in.Value) + " mỗi đêm"
		}
		return Log{Action: action, Entity: "price_events", EntityID: id, Summary: fmt.Sprintf("Giá sự kiện %s, %s – %s, %s cho %d phòng", in.Name, in.From.VN(), in.To.VN(), change, len(plan.Rooms))}, nil
	})
}

func (s *Service) DeleteEvent(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		e, err := q.GetPriceEvent(ctx, id)
		if err != nil {
			return Log{}, err
		}
		_, err = q.DeletePriceEvent(ctx, id)
		return Log{Action: "DELETE", Entity: "price_events", EntityID: id, Summary: fmt.Sprintf("Bỏ giá sự kiện %s, %s – %s", e.Name, e.FromDate.VN(), e.ToDate.VN())}, err
	})
}

package service

import (
	"context"
	"errors"
	"fmt"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type MonthRow struct {
	Month     day.Day          `json:"month"`
	ShortTerm int64            `json:"short_term"`
	LongTerm  int64            `json:"long_term"`
	Revenue   int64            `json:"revenue"`
	Expense   int64            `json:"expense"`
	Profit    int64            `json:"profit"`
	Occupancy float64          `json:"occupancy"` // phần trăm số đêm có khách trên số đêm bán được
	Expenses  map[string]int64 `json:"expenses"`
}

type RoomRow struct {
	RoomNumber string  `json:"room_number"`
	RoomType   string  `json:"room_type"`
	Revenue    int64   `json:"revenue"`
	Nights     int64   `json:"nights"`
	Occupancy  float64 `json:"occupancy"`
}

type Report struct {
	From    day.Day          `json:"from"`
	To      day.Day          `json:"to"`
	Months  []MonthRow       `json:"months"`
	Rooms   []RoomRow        `json:"rooms"`
	Sources map[string]int64 `json:"sources"`
	Total   MonthRow         `json:"total"`
	// Doanh thu tính thuế của năm nay so với ngưỡng, cùng cách tính với sổ doanh thu và tờ khai.
	Tax         TaxState `json:"tax"`
	DepositHeld int64    `json:"deposit_held"`
	Receivable  int64    `json:"receivable"`
}

func percent(part, whole int64) float64 {
	if whole <= 0 {
		return 0
	}
	return min(float64(part*1000/whole)/10, 100)
}

// occupancy chỉ tính tới hết hôm nay, để tháng đang chạy không bị kéo thấp vì những ngày chưa tới.
func (s *Service) occupancy(ctx context.Context, rooms int64, from, to day.Day) (float64, error) {
	to = day.Min(to, day.Today().Add(1))
	if to <= from {
		return 0, nil
	}
	occupied, e1 := s.q.OccupiedNights(ctx, repo.OccupiedNightsParams{FromDate: from, ToDate: to})
	blocked, e2 := s.q.BlockedNights(ctx, repo.BlockedNightsParams{FromDate: from, ToDate: to})
	return percent(occupied, rooms*int64(day.Between(from, to))-blocked), errors.Join(e1, e2)
}

// Report theo tiền THỰC THU, theo ngày thu. Tiền cọc chỉ thành doanh thu khi bị giữ lại hoặc cấn trừ.
func (s *Service) Report(ctx context.Context, from, to day.Day) (*Report, error) {
	// Có ngày hôm nay trong tên vì công suất tính tới hôm nay.
	return cache.Get(ctx, s.Cache, fmt.Sprintf("report:%s:%s:%s", day.Today(), from, to), func() (*Report, error) { return s.loadReport(ctx, from, to) })
}

func (s *Service) loadReport(ctx context.Context, from, to day.Day) (*Report, error) {
	from, to = from.MonthStart(), to.NextMonth()
	if n := day.Between(from, to); n < 1 || n > 1100 {
		return nil, apperr.Bad("Khoảng thời gian không hợp lệ (tối đa 3 năm).")
	}
	rooms, e1 := s.q.NightsByRoom(ctx, repo.NightsByRoomParams{FromDate: from, ToDate: day.Min(to, day.Today().Add(1))})
	revenue, e2 := s.q.RevenueByMonth(ctx, repo.RevenueByMonthParams{FromDate: from, ToDate: to})
	expenses, e3 := s.q.ExpensesByMonth(ctx, repo.ExpensesByMonthParams{FromDate: from, ToDate: to})
	byRoom, e4 := s.q.RevenueByRoom(ctx, repo.RevenueByRoomParams{FromDate: from, ToDate: to})
	today := day.Today()
	held, e5 := s.q.DepositHeld(ctx, 0)
	owed, e6 := s.q.Receivables(ctx, today)
	cfg, e7 := s.config(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6, e7); err != nil {
		return nil, err
	}
	state, err := s.taxState(ctx, cfg)
	if err != nil {
		return nil, err
	}
	r := &Report{Tax: state, DepositHeld: held, Receivable: owed.Amount, From: from, To: to.Add(-1), Sources: map[string]int64{}, Total: MonthRow{Expenses: map[string]int64{}}, Rooms: []RoomRow{}}
	for m := from; m < to; m = m.NextMonth() {
		row := MonthRow{Month: m, Expenses: map[string]int64{}}
		for _, v := range revenue {
			if v.Month == m {
				if v.Type == "LONG_TERM" {
					row.LongTerm += v.Amount
				} else {
					row.ShortTerm += v.Amount
				}
			}
		}
		for _, v := range expenses {
			if v.Month == m {
				row.Expenses[v.Category] += v.Amount
				r.Total.Expenses[v.Category] += v.Amount
				row.Expense += v.Amount
			}
		}
		row.Revenue = row.ShortTerm + row.LongTerm
		row.Profit = row.Revenue - row.Expense
		if row.Occupancy, err = s.occupancy(ctx, int64(len(rooms)), m, m.NextMonth()); err != nil {
			return nil, err
		}
		r.Total.ShortTerm += row.ShortTerm
		r.Total.LongTerm += row.LongTerm
		r.Total.Revenue += row.Revenue
		r.Total.Expense += row.Expense
		r.Total.Profit += row.Profit
		r.Months = append(r.Months, row)
	}
	if r.Total.Occupancy, err = s.occupancy(ctx, int64(len(rooms)), from, to); err != nil {
		return nil, err
	}
	days := int64(day.Between(from, day.Min(to, day.Today().Add(1))))
	for _, n := range rooms {
		row := RoomRow{RoomNumber: n.RoomNumber, RoomType: n.RoomType, Nights: n.Nights, Occupancy: percent(n.Nights, days)}
		for _, v := range byRoom {
			if v.ID == n.ID {
				row.Revenue += v.Amount
			}
		}
		r.Rooms = append(r.Rooms, row)
	}
	for _, v := range byRoom {
		r.Sources[v.Source] += v.Amount
	}
	return r, nil
}

type Dashboard struct {
	Today       day.Day                    `json:"today"`
	Rooms       []RoomView                 `json:"rooms"`
	States      map[string]int             `json:"states"`
	Upcoming    []repo.UpcomingBookingsRow `json:"upcoming"`
	Overdue     int                        `json:"overdue_stays"`
	Undeclared  int                        `json:"undeclared"`
	NewRequests int64                      `json:"new_requests"`
	Permits     []Permit                   `json:"permits,omitempty"`       // khách cần nhắc hạn tạm trú hôm nay
	DataAsks    []DataRequest              `json:"data_requests,omitempty"` // yêu cầu về dữ liệu cá nhân đang chờ
	Maintenance []repo.ListMaintenancesRow `json:"maintenance,omitempty"`
	LowStock    []repo.ListProductsRow     `json:"low_stock,omitempty"`
	Receivables *repo.ReceivablesRow       `json:"receivables,omitempty"`
	DepositHeld *int64                     `json:"deposit_held,omitempty"`
	Report      *Report                    `json:"report,omitempty"`
	TaxNotice   string                     `json:"tax_notice,omitempty"`   // gần hoặc đã vượt ngưỡng doanh thu năm
	PriceNotice string                     `json:"price_notice,omitempty"` // giá điện đang thu cao hơn hóa đơn điện lực
	Forecast    []BookedDay                `json:"forecast,omitempty"`     // số phòng đã có người đặt, 30 ngày tới kể từ hôm nay
}

type BookedDay struct {
	Date  day.Day `json:"date"`
	Short int     `json:"short_term"`
	Long  int     `json:"long_term"`
}

func (s *Service) forecast(ctx context.Context, from day.Day, days int) ([]BookedDay, error) {
	stays, err := s.q.BookedStays(ctx, repo.BookedStaysParams{FromDate: from, ToDate: from.Add(days)})
	out := make([]BookedDay, days)
	for i := range out {
		out[i].Date = from.Add(i)
	}
	for _, b := range stays {
		for i := max(day.Between(from, b.CheckIn), 0); i < min(day.Between(from, b.CheckOut), days); i++ {
			if b.Type == "LONG_TERM" {
				out[i].Long++
			} else {
				out[i].Short++
			}
		}
	}
	return out, err
}

// GetDashboard chỉ trả từng khối khi người xem có quyền tương ứng.
func (s *Service) GetDashboard(ctx context.Context, actor *Actor) (*Dashboard, error) {
	today := day.Today()
	d := &Dashboard{Today: today, States: map[string]int{"READY": 0, "OCCUPIED": 0, "DIRTY": 0, "MAINTENANCE": 0}, Upcoming: []repo.UpcomingBookingsRow{}, Rooms: []RoomView{}}
	var errs []error
	keep := func(err error) { errs = append(errs, err) }
	var err error
	if actor.Can("rooms:view") {
		d.Rooms, err = s.ListRooms(ctx, actor)
		keep(err)
		for _, r := range d.Rooms {
			d.States[r.State]++
			if r.Stay != nil && r.Stay.Overdue {
				d.Overdue++
			}
		}
	}
	cfg, err := s.config(ctx)
	keep(err)
	if actor.Can("bookings:view") {
		d.Upcoming, err = s.q.UpcomingBookings(ctx, repo.UpcomingBookingsParams{Soon: today.Add(cfg.days("notice.short_days")), Horizon: today.Add(cfg.days("notice.long_days"))})
		keep(err)
		d.Forecast, err = s.forecast(ctx, today, 30)
		keep(err)
		d.NewRequests, err = s.q.CountNewRequests(ctx)
		keep(err)
	}
	if actor.Can("guests:view") {
		n, err := s.q.CountDeclarations(ctx, repo.CountDeclarationsParams{State: "PENDING"})
		keep(err)
		d.Undeclared = int(n.Total)
	}
	if actor.Can("guests:sensitive") {
		list, err := s.ListPermits(ctx, actor, Query{Page: Page{Limit: 100}, Status: "REMIND"})
		keep(err)
		d.Permits = list.Items
		d.DataAsks, err = s.openDataRequests(ctx)
		keep(err)
	}
	if actor.Can("maintenance:view") {
		d.Maintenance, err = s.q.ListMaintenances(ctx, repo.ListMaintenancesParams{Status: "PENDING", Lim: 300})
		keep(err)
	}
	if actor.Can("inventory:view") {
		list, err := s.q.ListProducts(ctx)
		keep(err)
		for _, p := range list {
			if p.IsActive && p.Stock <= int64(p.MinStock) {
				d.LowStock = append(d.LowStock, p)
			}
		}
	}
	if actor.Can("invoices:view") {
		r, err := s.q.Receivables(ctx, today)
		keep(err)
		d.Receivables = &r
		held, err := s.q.DepositHeld(ctx, 0)
		keep(err)
		d.DepositHeld = &held
	}
	if actor.Can("reports:view") {
		d.Report, err = s.Report(ctx, today.MonthStart().AddMonths(-11), today)
		keep(err)
		if d.Report != nil {
			d.TaxNotice = d.Report.Tax.notice()
		}
	}
	if actor.Can("invoices:create") {
		over, err := electricOver(ctx, s.q)
		keep(err)
		if over != nil {
			d.PriceNotice = over.text() + " Hãy hạ giá trước khi lập phiếu"
		}
	}
	return d, errors.Join(errs...)
}

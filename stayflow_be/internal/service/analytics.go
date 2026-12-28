package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/tax"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Totals là các chỉ số của một khoảng ngày. Số đêm và công suất chỉ tính tới hết hôm nay.
type Totals struct {
	Revenue        int64   `json:"revenue"` // tiền thực thu, theo ngày thu
	Expense        int64   `json:"expense"`
	Profit         int64   `json:"profit"`
	Nights         int64   `json:"nights"`
	ShortNights    int64   `json:"short_nights"`
	LongNights     int64   `json:"long_nights"`
	Available      int64   `json:"available"` // số đêm có thể bán, đã trừ đêm khóa phòng
	Occupancy      float64 `json:"occupancy"`
	NightPrice     int64   `json:"night_price"`     // giá trung bình một đêm đã ở của khách theo đêm (ADR)
	PerAvailable   int64   `json:"per_available"`   // tiền thực thu chia cho số đêm có thể bán
	Made           int64   `json:"made"`            // số đặt phòng được tạo
	Cancelled      int64   `json:"cancelled"`       // trong số đó đã hủy
	NoShow         int64   `json:"no_show"`         // trong số đó không đến
	CancelRate     float64 `json:"cancel_rate"`     // phần trăm hủy và không đến
	LeadDays       float64 `json:"lead_days"`       // đặt trước trung bình bao nhiêu ngày
	StayNights     float64 `json:"stay_nights"`     // khách theo đêm ở trung bình mấy đêm
	Arrivals       int64   `json:"arrivals"`        // lượt khách đến
	ForeignPercent float64 `json:"foreign_percent"` // tỷ lệ khách nước ngoài trong lượt khách đến
}

type Point struct {
	Date      day.Day `json:"date"`
	Short     int64   `json:"short_term"`
	Long      int64   `json:"long_term"`
	Revenue   int64   `json:"revenue"`
	Expense   int64   `json:"expense"`
	Nights    int64   `json:"nights"`
	Occupancy float64 `json:"occupancy"`
	Previous  int64   `json:"previous"` // tiền thu của ngày tương ứng ở kỳ trước
	rooms     int64
}

type SourceRow struct {
	Source    string `json:"source"`
	Made      int64  `json:"made"`
	Cancelled int64  `json:"cancelled"`
	Revenue   int64  `json:"revenue"`
}

type DayRooms struct {
	Date  day.Day `json:"date"`
	Rooms int64   `json:"rooms"`
}

// Entry là một dòng sổ thu chi. Không có tên khách, để file gửi ra ngoài không lộ thông tin riêng.
type Entry struct {
	ID        int64   `json:"id"`
	Date      day.Day `json:"date"`
	Kind      string  `json:"kind"` // IN, REFUND, FORFEITED, EXPENSE
	Number    string  `json:"number"`
	Text      string  `json:"text"` // nội dung khoản chi
	Type      string  `json:"type"` // khoản thu: SHORT_TERM hoặc LONG_TERM
	Room      string  `json:"room"`
	Method    string  `json:"method"`
	Category  string  `json:"category"`
	Amount    int64   `json:"amount"` // khoản chi và khoản hoàn là số âm
	BookingID int64   `json:"booking_id"`
}

type Analytics struct {
	From     day.Day                  `json:"from"`
	To       day.Day                  `json:"to"`
	PrevFrom day.Day                  `json:"prev_from"`
	PrevTo   day.Day                  `json:"prev_to"`
	Now      Totals                   `json:"now"`
	Before   Totals                   `json:"before"`
	Step     string                   `json:"step"` // day hoặc month
	Series   []Point                  `json:"series"`
	Weekdays [7]float64               `json:"weekdays"` // công suất theo thứ, 0 là Chủ nhật
	Rooms    []RoomRow                `json:"rooms"`
	Sources  []SourceRow              `json:"sources"`
	Origins  []repo.GuestOriginsRow   `json:"origins"`
	Items    []repo.InvoicedByItemRow `json:"items"`
	Expenses map[string]int64         `json:"expenses"`
	Debt     repo.DebtByAgeRow        `json:"debt"`
	Methods  map[string]int64         `json:"methods"` // tiền thực thu theo cách thanh toán
	Days     []DayRooms               `json:"days"`    // số phòng có khách từng đêm, tối đa 371 đêm cuối của khoảng ngày
	Total    int64                    `json:"rooms_total"`
}

const (
	maxAnalyticsDays = 1100
	maxDailyPoints   = 62
	maxHeatDays      = 371 // vừa đủ 53 tuần
)

func round1(v float64) float64 { return math.Round(v*10) / 10 }
func ratio(a, b int64) float64 {
	if b == 0 {
		return 0
	}
	return float64(a) / float64(b)
}

// periodData là dữ liệu thô của một khoảng ngày, đầu cuối nửa mở [from, to).
type periodData struct {
	nights  map[day.Day]int64
	made    []repo.BookingsMadeRow
	origins []repo.GuestOriginsRow
	revenue []repo.RevenueEntriesRow
	expense []repo.ListExpensesRow
	seen    day.Day // hết ngày đã qua, dùng cho số đêm
	Totals
}

func (s *Service) period(ctx context.Context, rooms int64, from, to day.Day) (*periodData, error) {
	d := &periodData{seen: day.Max(from, day.Min(to, day.Today().Add(1)))}
	at, until := from.Start(), to.Start()
	var e [7]error
	var blocked, price int64
	var stays []repo.StayLengthsRow
	list, e0 := s.q.StaysBetween(ctx, repo.StaysBetweenParams{FromDate: from, ToDate: d.seen})
	price, e[0] = s.q.NightPrices(ctx, repo.NightPricesParams{FromDate: from, ToDate: d.seen})
	d.made, e[1] = s.q.BookingsMade(ctx, repo.BookingsMadeParams{FromAt: at, ToAt: until})
	d.origins, e[2] = s.q.GuestOrigins(ctx, repo.GuestOriginsParams{FromDate: from, ToDate: d.seen, FromAt: at, ToAt: until})
	d.revenue, e[3] = s.q.RevenueEntries(ctx, repo.RevenueEntriesParams{FromDate: from, ToDate: to})
	d.expense, e[4] = s.q.ListExpenses(ctx, repo.ListExpensesParams{FromDate: from, ToDate: to, Lim: all})
	blocked, e[5] = s.q.BlockedNights(ctx, repo.BlockedNightsParams{FromDate: from, ToDate: d.seen})
	stays, e[6] = s.q.StayLengths(ctx, repo.StayLengthsParams{FromDate: from, ToDate: to})
	if err := errors.Join(append(e[:], e0)...); err != nil {
		return nil, err
	}
	t := &d.Totals
	d.nights = map[day.Day]int64{}
	for _, x := range list {
		n := int64(day.Between(x.First, x.Last))
		if x.Type == "LONG_TERM" {
			t.LongNights += n
		} else {
			t.ShortNights += n
		}
		for on := x.First; on < x.Last; on = on.Add(1) {
			d.nights[on]++
		}
	}
	for _, r := range d.revenue {
		t.Revenue += r.Amount
	}
	for _, x := range d.expense {
		t.Expense += x.Amount
	}
	lead := int64(0)
	for _, m := range d.made {
		t.Made, t.Cancelled, t.NoShow, lead = t.Made+m.Made, t.Cancelled+m.Cancelled, t.NoShow+m.NoShow, lead+m.LeadDays
	}
	foreign := int64(0)
	for _, g := range d.origins {
		t.Arrivals += g.Arrivals
		if g.Nationality != "VN" {
			foreign += g.Arrivals
		}
	}
	for _, l := range stays {
		if l.Type == "SHORT_TERM" {
			t.StayNights = round1(ratio(l.Nights, l.Stays))
		}
	}
	t.Profit = t.Revenue - t.Expense
	t.Nights = t.ShortNights + t.LongNights
	t.Available = max(rooms*int64(day.Between(from, d.seen))-blocked, 0)
	t.Occupancy = percent(t.Nights, t.Available)
	t.NightPrice = int64(math.Round(ratio(price, t.ShortNights)))
	t.PerAvailable = int64(math.Round(ratio(t.Revenue, t.Available)))
	t.CancelRate = percent(t.Cancelled+t.NoShow, t.Made)
	t.LeadDays = round1(ratio(lead, t.Made))
	t.ForeignPercent = percent(foreign, t.Arrivals)
	return d, nil
}

func (s *Service) Analytics(ctx context.Context, _ *Actor, in Range) (*Analytics, error) {
	if err := in.check(); err != nil {
		return nil, err
	}
	return cache.Get(ctx, s.Cache, fmt.Sprintf("analytics2:%s:%s:%s", day.Today(), in.From, in.To), func() (*Analytics, error) { return s.analytics(ctx, in) })
}

func (s *Service) analytics(ctx context.Context, in Range) (*Analytics, error) {
	if in.From == "" || in.To == "" {
		return nil, apperr.Field("from", "Hãy chọn đủ hai ngày.")
	}
	if err := in.check(); err != nil {
		return nil, err
	}
	from, to := in.From, in.To.Add(1)
	length := day.Between(from, to)
	if length > maxAnalyticsDays {
		return nil, apperr.Field("from", "Chọn tối đa 3 năm.")
	}
	rooms, err := s.q.NightsByRoom(ctx, repo.NightsByRoomParams{FromDate: from, ToDate: day.Max(from, day.Min(to, day.Today().Add(1)))})
	if err != nil {
		return nil, err
	}
	total := int64(len(rooms))
	before := from.Add(-length)
	now, e1 := s.period(ctx, total, from, to)
	prev, e2 := s.period(ctx, total, before, from)
	items, e3 := s.q.InvoicedByItem(ctx, repo.InvoicedByItemParams{FromAt: from.Start(), ToAt: to.Start()})
	debt, e4 := s.q.DebtByAge(ctx, repo.DebtByAgeParams{Today: day.Today(), Days30: day.Today().Add(-30), Days60: day.Today().Add(-60)})
	if err := errors.Join(e1, e2, e3, e4); err != nil {
		return nil, err
	}
	a := &Analytics{From: from, To: in.To, PrevFrom: before, PrevTo: from.Add(-1), Now: now.Totals, Before: prev.Totals, Step: "day", Series: []Point{},
		Rooms: []RoomRow{}, Sources: []SourceRow{}, Origins: now.origins, Items: items, Expenses: map[string]int64{}, Debt: debt, Methods: map[string]int64{}, Days: []DayRooms{}, Total: total}

	key := func(d day.Day) day.Day { return d }
	if length > maxDailyPoints {
		a.Step, key = "month", day.Day.MonthStart
	}
	at, week := map[day.Day]int{}, [7]int64{}
	for d := from; d < to; d = d.Add(1) {
		if _, ok := at[key(d)]; !ok {
			at[key(d)] = len(a.Series)
			a.Series = append(a.Series, Point{Date: key(d)})
		}
		if d < now.seen {
			if day.Between(d, now.seen) <= maxHeatDays {
				a.Days = append(a.Days, DayRooms{d, now.nights[d]})
			}
			a.Series[at[key(d)]].rooms += total
			week[d.Weekday()] += total
		}
	}
	point := func(d day.Day) *Point { return &a.Series[at[key(d)]] }
	busy := [7]int64{}
	for on, n := range now.nights {
		point(on).Nights += n
		busy[on.Weekday()] += n
	}
	byRoom, bySource := map[string]int64{}, map[string]*SourceRow{}
	source := func(code string) *SourceRow {
		if bySource[code] == nil {
			bySource[code] = &SourceRow{Source: code}
		}
		return bySource[code]
	}
	for _, r := range now.revenue {
		p := point(r.Date)
		p.Revenue += r.Amount
		if r.Type == "LONG_TERM" {
			p.Long += r.Amount
		} else {
			p.Short += r.Amount
		}
		byRoom[r.RoomNumber] += r.Amount
		a.Methods[r.Method] += r.Amount
		source(r.Source).Revenue += r.Amount
	}
	for _, r := range prev.revenue {
		point(r.Date.Add(length)).Previous += r.Amount
	}
	for _, x := range now.expense {
		point(x.Date).Expense += x.Amount
		a.Expenses[x.Category] += x.Amount
	}
	for i := range a.Series {
		a.Series[i].Occupancy = percent(a.Series[i].Nights, a.Series[i].rooms)
	}
	for i := range week {
		a.Weekdays[i] = percent(busy[i], week[i])
	}
	for _, m := range now.made {
		row := source(m.Source)
		row.Made, row.Cancelled = m.Made, m.Cancelled+m.NoShow
	}
	for _, r := range bySource {
		a.Sources = append(a.Sources, *r)
	}
	slices.SortFunc(a.Sources, func(x, y SourceRow) int {
		return cmp.Or(cmp.Compare(y.Revenue, x.Revenue), cmp.Compare(y.Made, x.Made), cmp.Compare(x.Source, y.Source))
	})
	days := int64(day.Between(from, now.seen))
	for _, r := range rooms {
		a.Rooms = append(a.Rooms, RoomRow{RoomNumber: r.RoomNumber, RoomType: r.RoomType, Nights: r.Nights, Occupancy: percent(r.Nights, days), Revenue: byRoom[r.RoomNumber]})
	}
	return a, nil
}

type EntryQuery struct {
	Query // Status: IN là tiền vào, OUT là tiền chi
	Range
	Method string `form:"method" binding:"max=20"`
}

type Entries struct {
	List[Entry]
	In  int64 `json:"in"` // tổng của mọi khoản khớp chữ tìm, không chỉ trang đang xem
	Out int64 `json:"out"`
}

// ListEntries là lịch sử thu chi trên màn hình, mới nhất ở trên.
func (s *Service) ListEntries(ctx context.Context, _ *Actor, in EntryQuery) (*Entries, error) {
	if err := in.check(); err != nil {
		return nil, err
	}
	if in.From == "" || in.To == "" {
		return nil, apperr.Field("from", "Hãy chọn đủ hai ngày.")
	}
	limit, offset := in.bounds()
	out, err := s.entries(ctx, in, limit, offset)
	if err != nil {
		return nil, err
	}
	sum, err := s.q.CashTotals(ctx, repo.CashTotalsParams{FromDate: in.From, ToDate: in.To.Add(1), Method: in.Method, Search: in.Search})
	return &Entries{out, sum.MoneyIn, sum.MoneyOut}, err
}

func (s *Service) entries(ctx context.Context, in EntryQuery, limit, offset int32) (out List[Entry], err error) {
	rows, err := s.q.ListCashEntries(ctx, repo.ListCashEntriesParams{FromDate: in.From, ToDate: in.To.Add(1), Flow: in.Status, Method: in.Method, Search: in.Search, Lim: limit, Off: offset})
	out.Items = make([]Entry, len(rows))
	for i, r := range rows {
		out.Total = r.TotalCount
		out.Items[i] = Entry{ID: r.ID, Date: r.Date, Kind: r.Kind, Number: r.Number, Text: r.Description, Type: r.BookingType, Room: r.Room, Method: r.Method, Category: r.Category, Amount: r.Amount, BookingID: r.BookingID}
	}
	return out, err
}

func entryText(e Entry) string {
	what := "lưu trú theo đêm"
	if e.Type == "LONG_TERM" {
		what = "thuê theo tháng"
	}
	switch e.Kind {
	case "EXPENSE":
		return e.Text
	case "REFUND":
		return "Hoàn tiền " + what + ", phòng " + e.Room
	case "FORFEITED":
		return "Giữ lại tiền cọc, phòng " + e.Room
	}
	return "Thu tiền " + what + ", phòng " + e.Room
}

// ───────────── Excel ─────────────

func (s *Service) ExportAnalytics(ctx context.Context, actor *Actor, in Range) ([]byte, error) {
	a, err := s.analytics(ctx, in)
	sources, _, e1 := s.lookupNames(ctx, "SOURCE")
	kinds, _, e2 := s.lookupNames(ctx, "EXPENSE")
	if err = errors.Join(err, e1, e2); err != nil {
		return nil, err
	}
	book, err := s.entries(ctx, EntryQuery{Range: in}, maxExportItems, 0)
	if err != nil {
		return nil, err
	}
	if book.Total > maxExportItems {
		return nil, apperr.Bad("Khoảng ngày này có quá nhiều dòng. Hãy chọn khoảng ngắn hơn.")
	}
	period := in.period()
	note := []string{"Tiền thu là tiền thực thu, theo ngày thu. Tiền cọc đang giữ không phải doanh thu. Số đêm chỉ tính tới hôm nay."}
	n, b := a.Now, a.Before
	sum := sheet{name: "Chỉ số", title: "CÁC CHỈ SỐ KINH DOANH", subtitle: describe(period, "So với "+a.PrevFrom.VN()+" đến "+a.PrevTo.VN()), notes: note,
		cols: []column{{name: "Chỉ số", width: 38}, {name: "Kỳ này", width: 20, fmt: fmtDecimal}, {name: "Kỳ trước", width: 20, fmt: fmtDecimal}, {name: "Thay đổi", width: 14, fmt: fmtPercent}, {name: "Đơn vị", width: 14, center: true}, {name: "Cách tính", width: 56}}}
	add := func(name string, x, y float64, unit, how string) {
		var change any
		if y != 0 {
			change = (x - y) / math.Abs(y)
		}
		sum.rows = append(sum.rows, []any{name, x, y, change, unit, how})
	}
	f := func(v int64) float64 { return float64(v) }
	add("Tiền thực thu", f(n.Revenue), f(b.Revenue), "đồng", "Mọi khoản đã thu trừ khoản đã hoàn, cộng cọc giữ lại")
	add("Tiền chi", f(n.Expense), f(b.Expense), "đồng", "Mọi khoản trong sổ chi")
	add("Lợi nhuận", f(n.Profit), f(b.Profit), "đồng", "Thực thu trừ chi")
	add("Số đêm có khách", f(n.Nights), f(b.Nights), "đêm", "Mỗi phòng có khách một đêm tính là một")
	add("Công suất phòng", n.Occupancy, b.Occupancy, "%", "Số đêm có khách chia số đêm có thể bán, đã trừ đêm khóa phòng")
	add("Giá trung bình một đêm", f(n.NightPrice), f(b.NightPrice), "đồng", "Chỉ khách theo đêm: tổng giá các đêm đã ở chia số đêm")
	add("Thu trên mỗi đêm có thể bán", f(n.PerAvailable), f(b.PerAvailable), "đồng", "Thực thu chia số đêm có thể bán, tính cả đêm trống")
	add("Đặt phòng mới", f(n.Made), f(b.Made), "lượt", "Theo ngày tạo đặt phòng")
	add("Tỷ lệ hủy và không đến", n.CancelRate, b.CancelRate, "%", "Trên số đặt phòng tạo trong kỳ")
	add("Đặt trước", n.LeadDays, b.LeadDays, "ngày", "Trung bình từ ngày tạo tới ngày nhận phòng")
	add("Thời gian ở", n.StayNights, b.StayNights, "đêm", "Trung bình, chỉ khách theo đêm")
	add("Lượt khách đến", f(n.Arrivals), f(b.Arrivals), "lượt", "Theo giờ nhận phòng thực tế")
	add("Khách nước ngoài", n.ForeignPercent, b.ForeignPercent, "%", "Trên số lượt khách đến")

	step, format := "Ngày", fmtDay
	if a.Step == "month" {
		step, format = "Tháng", fmtMonth
	}
	series := sheet{name: "Theo thời gian", title: "THU, CHI VÀ CÔNG SUẤT THEO THỜI GIAN", subtitle: period, notes: note, fixed: map[int]any{6: n.Occupancy / 100},
		cols: []column{{name: step, width: 14, fmt: format}, {name: "Thu theo đêm", width: 17, fmt: fmtMoney, sum: true}, {name: "Thu theo tháng", width: 17, fmt: fmtMoney, sum: true}, {name: "Tổng thu", width: 17, fmt: fmtMoney, sum: true},
			{name: "Chi", width: 17, fmt: fmtMoney, sum: true}, {name: "Đêm có khách", width: 12, sum: true}, {name: "Công suất", width: 12, fmt: fmtPercent}}}
	for _, p := range a.Series {
		series.rows = append(series.rows, []any{p.Date, p.Short, p.Long, p.Revenue, p.Expense, p.Nights, p.Occupancy / 100})
	}
	room := sheet{name: "Theo phòng", title: "HIỆU QUẢ TỪNG PHÒNG", subtitle: period, notes: note, fixed: map[int]any{4: n.Occupancy / 100},
		cols: []column{{name: "Phòng", width: 14, center: true}, {name: "Loại phòng", width: 24}, {name: "Tiền thu", width: 20, fmt: fmtMoney, sum: true}, {name: "Số đêm có khách", width: 18, sum: true}, {name: "Công suất", width: 14, fmt: fmtPercent}}}
	for _, r := range a.Rooms {
		room.rows = append(room.rows, []any{r.RoomNumber, r.RoomType, r.Revenue, r.Nights, r.Occupancy / 100})
	}
	channel := sheet{name: "Theo kênh", title: "HIỆU QUẢ KÊNH ĐẶT PHÒNG", subtitle: period, notes: note,
		cols: []column{{name: "Kênh", width: 28}, {name: "Đặt phòng mới", width: 16, sum: true}, {name: "Hủy, không đến", width: 16, sum: true}, {name: "Tiền thu", width: 22, fmt: fmtMoney, sum: true}}}
	for _, r := range a.Sources {
		channel.rows = append(channel.rows, []any{or(sources[r.Source], r.Source), r.Made, r.Cancelled, r.Revenue})
	}
	origin := sheet{name: "Theo quốc tịch", title: "THỐNG KÊ KHÁCH LƯU TRÚ THEO QUỐC TỊCH", subtitle: period, notes: []string{"Chỉ có số lượng, không có thông tin của từng khách. Ngày khách: một khách ở một đêm tính là một."}, sign: []string{"Người lập", "Chủ cơ sở lưu trú"},
		cols: []column{{name: "Mã quốc tịch", width: 18, center: true}, {name: "Nhóm", width: 22}, {name: "Lượt khách đến", width: 20, sum: true}, {name: "Ngày khách", width: 20, sum: true}}}
	for _, g := range a.Origins {
		group := "Khách quốc tế"
		if g.Nationality == "VN" {
			group = "Khách trong nước"
		}
		origin.rows = append(origin.rows, []any{g.Nationality, group, g.Arrivals, g.Nights})
	}
	history := sheet{name: "Sổ thu chi", title: "SỔ THU CHI THEO NGÀY", subtitle: period, notes: note, sign: []string{"Người lập", "Chủ nhà"},
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Ngày", width: 13}, {name: "Số chứng từ", width: 15, center: true}, {name: "Nội dung", width: 44}, {name: "Phòng", width: 10, center: true}, {name: "Thu", width: 17, fmt: fmtMoney, sum: true}, {name: "Chi", width: 17, fmt: fmtMoney, sum: true}}}
	for i, e := range slices.Backward(book.Items) {
		var in, out any
		what := entryText(e)
		if e.Kind == "EXPENSE" {
			out, what = -e.Amount, describe(kinds[e.Category], e.Text)
		} else {
			in = e.Amount
		}
		history.rows = append(history.rows, []any{len(book.Items) - i, e.Date, e.Number, what, e.Room, in, out})
	}
	return s.exportTables(ctx, actor, sum, series, room, channel, origin, history)
}

// ───────────── Sổ kế toán hộ kinh doanh, Thông tư 152/2025/TT-BTC ─────────────

func (c configMap) rate(key string) float64 {
	v, _ := strconv.ParseFloat(c[key], 64) // SaveConfig đã chặn giá trị sai
	return v
}

// FileSuffix để hai sổ tải cùng ngày không trùng tên. Form đã được kiểm tra khi đọc query.
func (q TaxBookQuery) FileSuffix() string { return "-" + strings.ToLower(q.Form) }

// ExportTaxBook xuất sổ doanh thu S1a-HKD (không phải nộp GTGT, TNCN) hoặc S2a-HKD (nộp theo tỷ lệ % doanh thu).
// Cùng nguồn với tờ khai thuế. Không ghi tên khách vì người chỉ xem báo cáo cũng tải được.
func (s *Service) ExportTaxBook(ctx context.Context, actor *Actor, in TaxBookQuery) ([]byte, error) {
	if err := in.check(); err != nil {
		return nil, err
	}
	if in.From == "" || in.To == "" {
		return nil, apperr.Field("from", "Hãy chọn đủ hai ngày.")
	}
	profile, e1 := s.q.GetTaxProfile(ctx)
	cfg, e2 := s.config(ctx)
	b, e3 := s.newBook(ctx, actor)
	if err := errors.Join(e1, e2, e3); err != nil {
		return nil, err
	}
	rows, err := s.taxRows(ctx, tax.Range{From: in.From, To: in.To.Add(1)}, profile.LongTermAs)
	if err := errors.Join(err, tooMany(rows, maxExportRows)); err != nil {
		return nil, err
	}
	if in.Form == "S1A" {
		b.s1a(rows, in.Range, cfg)
	} else {
		b.s2a(rows, in.Range, cfg)
	}
	return b.bytes()
}

type TaxBookQuery struct {
	Range
	Form string `form:"form" binding:"required,oneof=S1A S2A"`
}

// taxHead vẽ đầu trang đúng bố cục của mẫu; trả về dòng bắt đầu bảng.
func (b *book) taxHead(name, form string, cfg configMap, in Range, widths []float64) int {
	n, mid := len(widths), split(widths, 0.55)
	b.addSheet(name, widths)
	left, right := look{h: "left", wrap: true}, look{size: 10, h: "center", wrap: true, italic: true}
	strong, code := left, right
	strong.bold, code.bold, code.italic, code.size = true, true, false, 11
	b.span(name, 1, mid, 1, "HỘ, CÁ NHÂN KINH DOANH: "+or(cfg["tax.owner_name"], b.name), strong)
	b.span(name, mid+1, n, 1, "Mẫu số "+form, code)
	b.span(name, 1, mid, 2, "Địa chỉ: "+b.address, left)
	b.span(name, mid+1, n, 2, "(Kèm theo Thông tư số 152/2025/TT-BTC ngày 31 tháng 12 năm 2025 của Bộ trưởng Bộ Tài chính)", right)
	b.span(name, 1, mid, 3, "Mã số thuế: "+or(cfg["tax.code"], "...................."), left)
	b.height(name, 1, 34)
	b.height(name, 2, 46)
	b.height(name, 3, 20)
	center := look{h: "center"}
	b.span(name, 1, n, 5, "SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ", look{size: 15, bold: true, h: "center"})
	b.height(name, 5, 28)
	b.span(name, 1, n, 6, "Địa điểm kinh doanh: "+b.address, center)
	b.span(name, 1, n, 7, "Kỳ kê khai: từ "+in.From.VN()+" đến "+in.To.VN(), center)
	b.span(name, 1, n, 8, "Đơn vị tính: đồng Việt Nam", look{italic: true, h: "right"})
	return 9
}

var (
	taxCell  = look{edge: "cell", h: "left", wrap: true}
	taxMid   = look{edge: "cell", h: "center"}
	taxDay   = look{edge: "cell", h: "center", fmt: fmtDay}
	taxMoney = look{edge: "cell", h: "right", fmt: fmtInt}
	taxTh    = look{edge: "cell", h: "center", bold: true, wrap: true, fill: totalFill}
)

func strongLook(l look) look { l.bold = true; return l }

func (b *book) taxSign(name string, widths []float64, row int) {
	b.signatures(name, []string{"Người lập", "Người đại diện hộ kinh doanh"}, widths, row+1)
	b.page(name, false, 9, 10)
}

func (b *book) s1a(rows []TaxRow, in Range, cfg configMap) {
	const name = "S1a-HKD"
	widths := []float64{16, 56, 24}
	row := b.taxHead(name, name, cfg, in, widths)
	for i, h := range []string{"Ngày tháng", "Diễn giải", "Số tiền"} {
		b.put(name, i+1, row, h, taxTh)
		b.put(name, i+1, row+1, []string{"A", "B", "1"}[i], taxMid)
	}
	first, total := row+2, int64(0)
	row = first
	for _, r := range rows {
		b.put(name, 1, row, r.Date.Start(), taxDay)
		b.put(name, 2, row, r.What+", phòng "+r.Room+" ("+r.Ref+")", taxCell)
		b.put(name, 3, row, r.Total, taxMoney)
		total += r.Total
		row++
	}
	b.put(name, 1, row, nil, taxMid)
	b.put(name, 2, row, "Tổng cộng", strongLook(taxCell))
	b.sumRow(name, 3, first, row, total)
	b.taxSign(name, widths, row+1)
}

// sumRow ghi tổng của cột từ dòng first tới dòng ngay trên row.
func (b *book) sumRow(name string, col, first, row int, total int64) {
	if row == first {
		b.put(name, col, row, int64(0), strongLook(taxMoney))
		return
	}
	b.formula(name, col, row, fmt.Sprintf("SUM(%s%d:%s%d)", colName(col), first, colName(col), row-1), total, strongLook(taxMoney))
}

func (b *book) s2a(rows []TaxRow, in Range, cfg configMap) {
	const name = "S2a-HKD"
	widths := []float64{17, 15, 50, 22}
	row := b.taxHead(name, name, cfg, in, widths)
	b.span(name, 1, 2, row, "Chứng từ", taxTh)
	b.put(name, 1, row+1, "Số hiệu", taxTh)
	b.put(name, 2, row+1, "Ngày, tháng", taxTh)
	for i, h := range []string{"Diễn giải", "Số tiền"} {
		b.put(name, i+3, row, h, taxTh)
		b.put(name, i+3, row+1, nil, taxTh)
		b.check(b.f.MergeCell(name, cellName(i+3, row), cellName(i+3, row+1)))
	}
	for i, h := range []string{"A", "B", "C", "1"} {
		b.put(name, i+1, row+2, h, taxMid)
	}
	row += 3
	line := func(label string, l look) {
		b.put(name, 1, row, nil, taxMid)
		b.put(name, 2, row, nil, taxMid)
		b.put(name, 3, row, label, l)
	}
	vatAt, pitAt, vatSum, pitSum := "", "", int64(0), int64(0)
	for i, g := range []struct {
		name, key string
		of        func(tax.Amounts) int64
	}{
		{"Dịch vụ lưu trú", "tax.ledger.short.", func(a tax.Amounts) int64 { return a.Business() - a.Goods }},
		{"Cho thuê phòng theo tháng", "tax.ledger.long.", func(a tax.Amounts) int64 { return a.Rental }},
		{"Bán hàng hóa", "tax.ledger.goods.", func(a tax.Amounts) int64 { return a.Goods }},
	} {
		line(fmt.Sprintf("%d. Ngành nghề: %s", i+1, g.name), strongLook(taxCell))
		b.put(name, 4, row, nil, taxMoney)
		row++
		first, total := row, int64(0)
		for _, r := range rows {
			amount := g.of(r.Amounts)
			if amount == 0 {
				continue
			}
			b.put(name, 1, row, r.Ref, taxMid)
			b.put(name, 2, row, r.Date.Start(), taxDay)
			b.put(name, 3, row, r.What+", phòng "+r.Room, taxCell)
			b.put(name, 4, row, amount, taxMoney)
			total += amount
			row++
		}
		line(fmt.Sprintf("Tổng cộng (%d)", i+1), strongLook(taxCell))
		b.sumRow(name, 4, first, row, total)
		sumAt := row
		row++
		due := func(label string, rate float64) (string, int64) {
			v := int64(math.Round(float64(total) * rate / 100))
			line(fmt.Sprintf("%s (%s%%)", label, strconv.FormatFloat(rate, 'f', -1, 64)), taxCell)
			b.formula(name, 4, row, fmt.Sprintf("ROUND(D%d*%s/100,0)", sumAt, strconv.FormatFloat(rate, 'f', -1, 64)), v, taxMoney)
			row++
			return fmt.Sprintf("+D%d", row-1), v
		}
		at, v := due("Thuế GTGT", cfg.rate(g.key+"vat"))
		vatAt, vatSum = vatAt+at, vatSum+v
		at, v = due("Thuế TNCN", cfg.rate(g.key+"pit"))
		pitAt, pitSum = pitAt+at, pitSum+v
	}
	line("Tổng số thuế GTGT phải nộp", strongLook(taxCell))
	b.formula(name, 4, row, vatAt[1:], vatSum, strongLook(taxMoney))
	row++
	line("Tổng số thuế TNCN phải nộp", strongLook(taxCell))
	b.formula(name, 4, row, pitAt[1:], pitSum, strongLook(taxMoney))
	b.taxSign(name, widths, row+1)
}

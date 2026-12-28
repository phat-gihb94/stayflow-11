package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"

	"github.com/xuri/excelize/v2"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// job là một việc cần làm. Cùng nội dung với mục Cần làm ở màn Tổng quan (todos trong DashboardPage.tsx).
type job struct {
	text   string
	urgent bool
}

func (d *Dashboard) jobs() []job {
	var out []job
	add := func(urgent bool, format string, a ...any) { out = append(out, job{fmt.Sprintf(format, a...), urgent}) }
	if d.Overdue > 0 {
		add(true, "%d phòng có khách ở quá ngày trả", d.Overdue)
	}
	if d.Undeclared > 0 {
		add(true, "%d khách chưa khai báo lưu trú", d.Undeclared)
	}
	if d.NewRequests > 0 {
		add(true, "%d yêu cầu đặt phòng mới từ trang giới thiệu", d.NewRequests)
	}
	if d.Receivables != nil && d.Receivables.Overdue > 0 {
		add(true, "%d hóa đơn quá hạn chưa thu", d.Receivables.Overdue)
	}
	for _, b := range d.Upcoming {
		if b.Status == "CONFIRMED" && b.CheckIn < d.Today {
			add(true, "%s (%s) chưa tới, hẹn ngày %s", b.GuestName, b.RoomNumber, b.CheckIn.VN())
		}
	}
	for _, b := range d.Upcoming {
		if b.Type == "LONG_TERM" && b.Status == "CHECKED_IN" && b.CheckOut >= d.Today && day.Between(d.Today, b.CheckOut) <= 30 {
			add(false, "%s (%s): hợp đồng sắp hết hạn, ngày %s", b.GuestName, b.RoomNumber, b.CheckOut.VN())
		}
	}
	for _, p := range d.Permits {
		add(p.Level == permitLate || p.Level == permitUrgent, "Nhắc %s (%s): hạn tạm trú %s", p.FullName, p.RoomNumber, p.Expiry.VN())
	}
	for _, r := range d.DataAsks {
		what := "báo đã nhận"
		if r.Acked {
			what = "làm xong"
		}
		add(r.Late, "Yêu cầu dữ liệu của %s: %s trước %s", r.PersonName, what, r.StepDue.VN())
	}
	if d.PriceNotice != "" {
		add(true, "%s", d.PriceNotice)
	}
	if d.TaxNotice != "" {
		add(d.Report.Tax.Level == "OVER", "%s", d.TaxNotice)
	}
	if n := d.States["DIRTY"]; n > 0 {
		add(false, "%d phòng chờ dọn", n)
	}
	for _, m := range d.Maintenance {
		place := cmp.Or(m.RoomNumber, "Khu vực chung")
		if m.IssueKind != "" && m.DueDate == nil {
			add(false, "%s: %s, %s", place, m.Equipment, map[string]string{"DAMAGED": "đang hỏng, cần sửa", "LOST": "đang thiếu, cần mua bù"}[m.IssueKind])
		} else if m.DueDate != nil && day.Between(d.Today, *m.DueDate) <= 7 {
			add(*m.DueDate < d.Today, "%s: %s, hẹn %s", place, m.Equipment, m.DueDate.VN())
		}
	}
	for _, p := range d.LowStock {
		add(false, "%s chỉ còn %d %s", p.Name, p.Stock, p.Unit)
	}
	return out
}

// ExportDashboard xuất toàn bộ màn Tổng quan: trang đầu là thẻ số và biểu đồ, các trang sau là số liệu mà biểu đồ trỏ tới.
// Khối nào người xuất không có quyền xem thì không có trong file.
func (s *Service) ExportDashboard(ctx context.Context, actor *Actor) ([]byte, error) {
	d, e1 := s.GetDashboard(ctx, actor)
	_, sources, e2 := s.lookupNames(ctx, "SOURCE")
	_, kinds, e3 := s.lookupNames(ctx, "EXPENSE")
	_, states, e4 := s.lookupNames(ctx, "ROOM_STATUS")
	b, e5 := s.newBook(ctx, actor)
	if err := errors.Join(e1, e2, e3, e4, e5); err != nil {
		return nil, err
	}
	const home = "Dashboard"
	r, today := d.Report, "Số liệu lúc xuất file, ngày "+d.Today.VN()
	b.addSheet(home, cardWidths) // tạo trước để đứng đầu, điền sau khi biết vị trí các bảng

	jobs := d.jobs()
	todo := sheet{name: "Cần làm", title: "VIỆC CẦN LÀM", subtitle: describe(today, count(len(jobs), "việc")), cols: []column{{name: "STT", width: 8, center: true}, {name: "Việc", width: 70}, {name: "Mức độ", width: 16}}}
	for i, j := range jobs {
		level := tag{"Trong tuần", "dirty"}
		if j.urgent {
			level = tag{"Làm ngay", "maintenance"}
		}
		todo.rows = append(todo.rows, []any{i + 1, j.text, level})
	}
	b.table(todo)

	const roomSheet, forecastSheet, months, channels = "Phòng lúc này", "30 ngày tới", "Theo tháng", "Theo kênh"
	charts := []func(row int){}
	const left, right, half, tall = 1, 7, 456, 232
	if len(d.Rooms) > 0 {
		at := b.roomsNow(roomSheet, today, d, states)
		charts = append(charts, func(row int) {
			slice := series(roomSheet, at, 2, green)
			slice.DataLabel.Font = excelize.Font{Size: 11, Bold: true, Color: "FFFFFF"}
			for i, color := range []string{"1D4E89", "6B4FA0", "17805C", "C98A1B", "A3261B"} {
				slice.DataPoint = append(slice.DataPoint, excelize.ChartDataPoint{Index: i, Fill: solid(color)})
			}
			b.chart(home, chart{left, row, half, tall, "Tình trạng phòng lúc này", excelize.Doughnut, "0", "", 0}, slice)
		})
	}
	if actor.Can("bookings:view") {
		moves := sheet{name: "Đến và đi", title: "KHÁCH SẮP ĐẾN VÀ SẮP ĐI", subtitle: today, cols: []column{{name: "Ngày", width: 14}, {name: "Việc", width: 14}, {name: "Phòng", width: 10, center: true}, {name: "Khách", width: 30}, {name: "Mã đặt phòng", width: 18, center: true}, {name: "Loại thuê", width: 14}, {name: "Ngày nhận", width: 14}, {name: "Ngày trả", width: 14}}}
		for _, u := range d.Upcoming {
			on, what := u.CheckIn, tag{"Nhận phòng", "occupied"}
			if u.Status == "CHECKED_IN" {
				on, what = u.CheckOut, tag{"Trả phòng", "neutral"}
			}
			moves.rows = append(moves.rows, []any{on, what, u.RoomNumber, u.GuestName, u.Code, stayTypeVN[u.Type], u.CheckIn, u.CheckOut})
		}
		b.table(moves)
		next := sheet{name: forecastSheet, title: "PHÒNG ĐÃ CÓ NGƯỜI ĐẶT 30 NGÀY TỚI", subtitle: today, cols: []column{{name: "Đêm", width: 16}, {name: "Theo tháng", width: 16}, {name: "Theo đêm", width: 16}, {name: "Tổng phòng có khách", width: 18}, {name: "Còn trống", width: 16}}}
		for _, f := range d.Forecast {
			used := f.Short + f.Long
			next.rows = append(next.rows, []any{f.Date, f.Long, f.Short, used, max(len(d.Rooms)-used, 0)})
		}
		p := b.table(next)
		charts = append(charts, func(row int) {
			b.chart(home, chart{right, row, half, tall, "Số phòng đã đặt 30 ngày tới", excelize.ColStacked, "0", "dd/mm", float64(max(len(d.Rooms), 1))}, series(forecastSheet, p, 2, green), series(forecastSheet, p, 3, amber))
		})
	}
	if actor.Can("invoices:view") {
		if err := s.openInvoices(ctx, b, today, d.Today); err != nil {
			return nil, err
		}
	}
	period := "Từ " + r.From.VN() + " đến " + d.Today.VN()
	p := b.reportTables(r, kinds, sources, period)

	row := b.letterhead(home, "TỔNG QUAN KINH DOANH", today, revenueNote, cardWidths)
	n := len(r.Months)
	now, before := r.Months[n-1], r.Months[n-2]
	last := func(col int) string { return fmt.Sprintf("'%s'!%s%d", months, colName(col), p.months.last) }
	total := func(col int) string { return fmt.Sprintf("'%s'!%s%d", months, colName(col), p.months.total) }
	b.kpis(home, row, []kpi{{"ĐANG CÓ KHÁCH", "", d.States["OCCUPIED"], fmt.Sprintf(`0" / %d phòng"`, len(d.Rooms)), fmt.Sprintf("%d phòng trống đã dọn, %d chờ dọn", d.States["READY"], d.States["DIRTY"])},
		{"THU THÁNG NÀY", last(4), now.Revenue, fmtMoney, "Tháng trước " + vnd(before.Revenue)}, {"LỢI NHUẬN THÁNG NÀY", last(p.cost + 1), now.Profit, fmtMoney, "Tháng trước " + vnd(before.Profit)},
		{"CÔNG SUẤT THÁNG NÀY", last(p.cost + 2), now.Occupancy / 100, fmtPercent, fmt.Sprintf("Tháng trước %s%%", decimal(before.Occupancy))}}, true)
	b.kpis(home, row+4, []kpi{{"THU 12 THÁNG", total(4), r.Total.Revenue, fmtMoney, "Tính cả tháng này"}, {"LỢI NHUẬN 12 THÁNG", total(p.cost + 1), r.Total.Profit, fmtMoney, "Đã chi " + vnd(r.Total.Expense)},
		{"CÒN PHẢI THU", "", r.Receivable, fmtMoney, "Khách chưa trả đến hôm nay"}, {"CỌC ĐANG GIỮ", "", r.DepositHeld, fmtMoney, "Không phải doanh thu"}}, false)
	row = b.jobBoard(home, row+8, jobs)

	const block = 13 // mỗi hàng biểu đồ cao 13 dòng
	end := row + 3*block
	if len(charts) > 0 {
		end += block
	}
	for i := row; i < end; i++ {
		b.height(home, i, 14.5)
	}
	b.chart(home, chart{left, row, half, tall, "Thu và chi 12 tháng (triệu đồng)", excelize.Col, inMillions, fmtMonth, 0}, series(months, p.months, 4, green), series(months, p.months, p.cost, amber))
	b.chart(home, chart{right, row, half, tall, "Tiền thu theo loại khách (triệu đồng)", excelize.ColStacked, inMillions, fmtMonth, 0}, series(months, p.months, 3, green), series(months, p.months, 2, amber))
	row += block
	if len(charts) > 0 {
		for _, draw := range charts {
			draw(row)
		}
		row += block
	}
	b.chart(home, chart{left, row, half, tall, "Công suất phòng", excelize.Col, "0%", fmtMonth, 1}, series(months, p.months, p.cost+2, blue))
	b.chart(home, chart{right, row, half, tall, "Lợi nhuận theo tháng (triệu đồng)", excelize.Col, inMillions, fmtMonth, 0}, series(months, p.months, p.cost+1, green))
	row += block
	b.chart(home, chart{left, row, half, tall, "Tiền thu theo kênh, 12 tháng (triệu đồng)", excelize.Bar, `#,##0.0,,`, "", 0}, series(channels, p.sources, 2, green))
	// Loại chi nằm ngang ở bảng theo tháng: nhãn là dòng tiêu đề, số là dòng tổng.
	costs := func(row int) string {
		return fmt.Sprintf("'%s'!$%s$%d:$%s$%d", months, colName(5), row, colName(p.cost-1), row)
	}
	if p.cost > 5 {
		b.chart(home, chart{right, row, half, tall, "Chi theo loại, 12 tháng (triệu đồng)", excelize.Bar, `#,##0.0,,`, "", 0}, excelize.ChartSeries{Name: "Chi", Categories: costs(p.months.head), Values: costs(p.months.total), Fill: solid(amber)})
	}
	b.page(home, false, 0, 0)
	b.check(b.f.SetDefinedName(&excelize.DefinedName{Name: "_xlnm.Print_Area", RefersTo: fmt.Sprintf("'%s'!$A$1:$K$%d", home, end), Scope: home}))
	return s.loggedExport(ctx, actor, b, "dashboard", "Xuất Excel tổng quan ngày "+d.Today.VN())
}

func decimal(v float64) string { return fmt.Sprintf("%.1f", v) }

// roomsNow vẽ trang các phòng và một bảng đếm nhỏ bên dưới; trả về vị trí bảng đếm cho biểu đồ tròn.
func (b *book) roomsNow(name, subtitle string, d *Dashboard, states []repo.Lookup) placed {
	t := sheet{name: name, title: "TÌNH TRẠNG TỪNG PHÒNG", subtitle: subtitle, cols: []column{{name: "Phòng", width: 20, center: true}, {name: "Tầng", width: 10, center: true}, {name: "Tình trạng", width: 20}, {name: "Khách đang ở", width: 30}, {name: "Loại thuê", width: 14}, {name: "Ngày nhận", width: 14}, {name: "Ngày trả", width: 14}}}
	for _, r := range d.Rooms {
		row := []any{r.RoomNumber, r.Floor, r.tag(states), "", "", nil, nil}
		if r.Stay != nil {
			row = []any{r.RoomNumber, r.Floor, r.tag(states), r.Stay.GuestName, stayTypeVN[r.Stay.Type], r.Stay.CheckIn, r.Stay.CheckOut}
		}
		t.rows = append(t.rows, row)
	}
	head := b.table(t).last + 2
	style := look{size: 10.5, bold: true, color: "FFFFFF", fill: headGreen, h: "center", edge: "head"}
	b.put(name, 1, head, "Tình trạng", style)
	b.put(name, 2, head, "Số phòng", style)
	b.height(name, head, 24)
	// Phòng trống đã có người đặt đếm riêng, nên năm dòng cộng lại đúng bằng số phòng.
	n := map[string]int{}
	for _, r := range d.Rooms {
		if r.Reserved {
			r.State = "RESERVED"
		}
		n[r.State]++
	}
	for i, x := range []struct{ code, label string }{{"OCCUPIED", "Có khách"}, {"RESERVED", "Đã đặt trước"}, {"READY", "Trống, đã dọn"}, {"DIRTY", "Chờ dọn"}, {"MAINTENANCE", "Đang khóa, sửa"}} {
		b.put(name, 1, head+1+i, x.label, look{h: "left", edge: "cell"})
		b.put(name, 2, head+1+i, n[x.code], look{h: "center", edge: "cell", fmt: fmtInt})
		b.height(name, head+1+i, 19)
	}
	return placed{head: head, first: head + 1, last: head + 5}
}

func (s *Service) openInvoices(ctx context.Context, b *book, subtitle string, today day.Day) error {
	rows, err := s.q.ListInvoices(ctx, repo.ListInvoicesParams{Status: "OPEN", Today: today, Lim: maxExportRows + 1})
	if err = errors.Join(err, tooMany(rows, maxExportRows)); err != nil {
		return err
	}
	t := sheet{name: "Còn phải thu", title: "HÓA ĐƠN CÒN PHẢI THU", subtitle: describe(subtitle, count(len(rows), "hóa đơn")), cols: []column{{name: "Số hóa đơn", width: 16, center: true}, {name: "Khách", width: 28}, {name: "Phòng", width: 10, center: true}, {name: "Hạn trả", width: 14}, {name: "Quá hạn (ngày)", width: 12, center: true},
		{name: "Tổng tiền", width: 18, fmt: fmtMoney, sum: true}, {name: "Đã thu", width: 18, fmt: fmtMoney, sum: true}, {name: "Còn phải thu", width: 18, fmt: fmtMoney, sum: true}}}
	for _, r := range rows {
		var late any
		if r.DueDate < today {
			late = day.Between(r.DueDate, today)
		}
		t.rows = append(t.rows, []any{r.Number, r.GuestName, r.RoomNumber, r.DueDate, late, r.Total, r.Paid, r.Total - r.Paid})
	}
	b.table(t)
	return nil
}

// jobBoard liệt kê tối đa sáu việc trên trang đầu, hai việc một hàng; trả về dòng trống kế tiếp.
func (b *book) jobBoard(name string, row int, jobs []job) int {
	b.span(name, 1, 11, row, fmt.Sprintf("CẦN LÀM (%d)", len(jobs)), look{size: 11, bold: true, color: deepGreen, h: "left", edge: "under"})
	b.height(name, row, 21)
	row++
	if len(jobs) == 0 {
		b.span(name, 1, 11, row, "Không có việc gì gấp.", look{size: 10.5, color: mutedColor, h: "left"})
		row++
	}
	for i, j := range jobs[:min(len(jobs), 6)] {
		tone := tones["dirty"]
		if j.urgent {
			tone = tones["maintenance"]
		}
		col := 1 + i%2*6
		b.span(name, col, col+4, row+i/2, j.text, look{size: 10.5, color: tone[0], fill: tone[1], h: "left", wrap: true})
		b.height(name, row+i/2, max(b.rowHeight(name, row+i/2), 14*lines(j.text, 59, 10.5)+5))
	}
	row += (min(len(jobs), 6) + 1) / 2
	if n := len(jobs) - 6; n > 0 {
		b.span(name, 1, 11, row, fmt.Sprintf("Còn %d việc nữa ở trang Cần làm.", n), look{size: 9.5, italic: true, color: mutedColor, h: "left"})
		row++
	}
	b.height(name, row, 9)
	return row + 1
}

func (b *book) rowHeight(name string, row int) float64 {
	h, err := b.f.GetRowHeight(name, row)
	b.check(err)
	return h
}

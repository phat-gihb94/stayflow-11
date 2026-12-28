package legacy

import (
	"crypto/sha256"
	"fmt"
	"maps"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Line là một dòng đối chiếu: số tính thẳng từ dữ liệu cũ, và số đọc lại từ database mới sau khi ghi.
type Line struct {
	Name     string
	Old, New int64
	Money    bool
}

type Report struct {
	Lines []Line
	Notes []string // những thứ không chuyển được hoặc cần người dùng làm tiếp
	OK    bool

	missing int
}

// String là báo cáo cho người đọc: dòng nào lệch thì đánh dấu.
func (r *Report) String() string {
	var b strings.Builder
	show := func(l Line, n int64) string {
		s := strconv.FormatInt(n, 10)
		for i := len(s) - 3; i > 0 && s[i-1] != '-'; i -= 3 {
			s = s[:i] + "." + s[i:]
		}
		if l.Money {
			s += " ₫"
		}
		return s
	}
	fmt.Fprintf(&b, "%-52s %18s %18s\n", "", "Bản cũ", "Bản mới")
	for _, l := range r.Lines {
		mark := ""
		if l.Old != l.New {
			mark = "   LỆCH"
		}
		fmt.Fprintf(&b, "%-52s %18s %18s%s\n", l.Name, show(l, l.Old), show(l, l.New), mark)
	}
	for _, n := range r.Notes {
		fmt.Fprintln(&b, "- "+n)
	}
	return b.String()
}

func (r *Report) mismatch() bool {
	return slices.ContainsFunc(r.Lines, func(l Line) bool { return l.Old != l.New })
}

// counted: các bảng phải đủ số dòng.
var counted = [][3]string{{"Phòng", "Room", "rooms"}, {"Khách", "Guest", "guests"}, {"Đặt phòng", "Booking", "bookings"}, {"Khách trong từng đặt phòng", "BookingGuest", "booking_guests"}, {"Giá từng đêm", "BookingNight", "booking_nights"},
	{"Khoản thêm", "BookingExtra", "booking_charges"}, {"Phụ lục gia hạn", "LeaseRenewal", "booking_renewals"}, {"Người đến thăm", "Visitor", "visitors"}, {"Chi phí", "Expense", "expenses"}, {"Bảo trì", "Maintenance", "maintenances"},
	{"Tài sản trong phòng", "RoomAsset", "room_assets"}, {"Tài sản đã bàn giao", "BookingAsset", "booking_assets"}, {"Đồ hỏng, mất", "AssetIssue", "asset_issues"}, {"Giá theo ngày", "RoomRate", "room_rates"}, {"Dịch vụ", "Service", "services"},
	{"Đồ khách để quên", "LostItem", "lost_items"}, {"Lần dọn phòng", "CleaningLog", "cleaning_logs"}, {"Ghi chú chung", "Note", "shared_notes"}, {"Yêu cầu về dữ liệu", "DataRequest", "data_requests"}, {"Hóa đơn điện nước của tòa nhà", "UtilityBill", "utility_bills"}, {"Tờ khai thuế", "TaxForm", "tax_forms"}}

// compare tính lại mọi con số từ dữ liệu cũ theo cách tính của bản cũ, không dùng kết quả trung gian lúc chuyển, rồi so với những gì database mới đang có.
func (c *converter) compare() error {
	add := func(name string, old, now int64, money bool) {
		c.report.Lines = append(c.report.Lines, Line{name, old, now, money})
	}
	one := func(sql string, args ...any) (n int64) {
		if c.err == nil {
			c.err = c.tx.QueryRow(c.ctx, sql, args...).Scan(&n)
		}
		return
	}
	for _, t := range counted {
		where, args := "", []any(nil)
		if t[1] == "Room" || t[1] == "Service" { // bản mới có sẵn vài phòng và dịch vụ mà bản cũ không có
			where, args = " WHERE id = ANY($1)", []any{slices.Collect(maps.Values(c.ids[t[1]]))}
		}
		add(t[0], int64(len(c.dump.Tables[t[1]])), one("SELECT count(*) FROM "+t[2]+where, args...), false)
	}
	short, all := map[int64]bool{}, c.rows("Booking")
	for _, b := range all {
		short[b.int("id")] = b.str("type") == "SHORT_TERM"
	}
	add("Phiếu của khách thuê tháng", int64(len(c.dump.Tables["Invoice"])), one("SELECT count(*) FROM invoices WHERE kind <> 'STAY'"), false)
	add("Hóa đơn của khách ngắn ngày, mỗi đặt phòng một cái", one("SELECT count(*) FROM bookings WHERE type = 'SHORT_TERM'"), one("SELECT count(*) FROM invoices WHERE kind = 'STAY'"), false)
	add("Lần thu tiền đã hủy", c.countIf("Payment", func(r row) bool { return r.timeOrNil("voidedAt") != nil }), one("SELECT count(*) FROM payments WHERE voided_at IS NOT NULL"), false)
	add("Ảnh và hợp đồng, mở lại giống hệt bản gốc", int64(len(c.files)), c.reopened(), false)

	// Từng đặt phòng: phải trả, đã trả, cọc đang giữ
	type sums struct{ total, paid, held int64 }
	old := map[int64]*sums{}
	for _, b := range all {
		old[b.int("id")] = &sums{}
	}
	cancelled := map[int64]bool{}
	for _, b := range all {
		cancelled[b.int("id")] = b.str("status") == "CANCELLED" || b.str("status") == "NO_SHOW"
	}
	for _, n := range c.rows("BookingNight") {
		if b := n.int("bookingId"); short[b] && !cancelled[b] {
			old[b].total += n.int("price")
		}
	}
	for _, x := range c.rows("BookingExtra") {
		if b := x.int("bookingId"); short[b] && !cancelled[b] {
			if x.str("type") == "DISCOUNT" {
				old[b].total -= x.int("amount")
			} else {
				old[b].total += x.int("amount")
			}
		}
	}
	for _, i := range c.rows("Invoice") {
		if i.str("status") != "VOID" {
			old[i.int("bookingId")].total += i.int("total")
		}
	}
	months := map[string]int64{}
	for _, p := range c.rows("Payment") {
		if p.timeOrNil("voidedAt") == nil {
			amount := p.int("amount")
			if p.str("direction") == "REFUND" {
				amount = -amount
			}
			old[p.int("bookingId")].paid += amount
			months[p.str("paidDate")[:7]] += amount
		}
	}
	for _, d := range c.rows("DepositEntry") {
		if d.timeOrNil("voidedAt") != nil {
			continue
		}
		if amount := d.int("amount"); d.str("type") == "RECEIVED" {
			old[d.int("bookingId")].held += amount
		} else {
			old[d.int("bookingId")].held -= amount
			if d.str("type") == "FORFEITED" {
				months[d.str("date")[:7]] += amount
			}
		}
	}
	var before, after sums
	wrong := 0
	for _, b := range all {
		x := *old[b.int("id")]
		id := c.ref("Booking", b.int("id"))
		y := sums{one("SELECT COALESCE(sum(total), 0)::bigint FROM invoices WHERE booking_id = $1 AND status <> 'VOID'", id),
			one("SELECT COALESCE(sum(CASE direction WHEN 'IN' THEN amount ELSE -amount END), 0)::bigint FROM payments WHERE booking_id = $1 AND voided_at IS NULL", id),
			one("SELECT COALESCE(sum(CASE type WHEN 'RECEIVED' THEN amount ELSE -amount END), 0)::bigint FROM deposit_entries WHERE booking_id = $1 AND voided_at IS NULL", id)}
		before, after = sums{before.total + x.total, before.paid + x.paid, before.held + x.held}, sums{after.total + y.total, after.paid + y.paid, after.held + y.held}
		if x != y {
			wrong++
			for name, v := range map[string][2]int64{"phải trả": {x.total, y.total}, "đã trả": {x.paid, y.paid}, "cọc đang giữ": {x.held, y.held}} {
				if v[0] != v[1] {
					add("Đặt phòng "+b.str("code")+", "+name, v[0], v[1], true)
				}
			}
		}
	}
	add("Đặt phòng có tiền bị lệch", 0, int64(wrong), false)
	add("Tổng tiền khách phải trả", before.total, after.total, true)
	add("Tổng tiền khách đã trả", before.paid, after.paid, true)
	add("Tiền cọc đang giữ", before.held, after.held, true)
	add("Hóa đơn có số đã trả không khớp các lần thu", 0, one(`SELECT count(*) FROM invoices i WHERE i.paid <> (SELECT COALESCE(sum(CASE direction WHEN 'IN' THEN amount ELSE -amount END), 0) FROM payments p WHERE p.invoice_id = i.id AND p.voided_at IS NULL)`), false)

	spent := map[string]int64{}
	for _, e := range c.rows("Expense") {
		spent[e.str("date")[:7]] += e.int("amount")
	}
	for name, x := range map[string]struct {
		old map[string]int64
		sql string
	}{"Doanh thu tháng ": {months, "SELECT to_char(date, 'YYYY-MM'), sum(amount)::bigint FROM cash_entries WHERE kind <> 'EXPENSE' GROUP BY 1"},
		"Tiền chi tháng ": {spent, "SELECT to_char(date, 'YYYY-MM'), -sum(amount)::bigint FROM cash_entries WHERE kind = 'EXPENSE' GROUP BY 1"}} {
		if c.err != nil {
			return c.err
		}
		rows, err := c.tx.Query(c.ctx, x.sql)
		if err != nil {
			return err
		}
		now := map[string]int64{}
		var month string
		var amount int64
		if _, err := pgx.ForEachRow(rows, []any{&month, &amount}, func() error { now[month] = amount; return nil }); err != nil {
			return err
		}
		for m := range now {
			x.old[m] += 0 // tháng chỉ có ở bản mới cũng phải hiện ra
		}
		for _, m := range slices.Sorted(maps.Keys(x.old)) {
			add(name+m[5:]+"/"+m[:4], x.old[m], now[m], true)
		}
	}
	return c.err
}

func (c *converter) countIf(table string, keep func(row) bool) (n int64) {
	for _, r := range c.rows(table) {
		if keep(r) {
			n++
		}
	}
	return
}

// reopened đọc lại từng file từ kho của bản mới, giải mã rồi so với bản gốc.
func (c *converter) reopened() (n int64) {
	for _, f := range c.files {
		data, err := c.vault.Get(c.ctx, f.id)
		if err != nil {
			c.report.Notes = append(c.report.Notes, fmt.Sprintf("Không mở lại được %s: %v", f.path, err))
		} else if sha256.Sum256(data) == f.sum {
			n++
		}
	}
	return
}

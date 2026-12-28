package legacy

import (
	"cmp"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Hóa đơn ─────────────

// invoices: phiếu của khách thuê tháng giữ nguyên số và tiền. Khách ngắn ngày ở bản cũ không có phiếu nào được lưu,
// nên mỗi đặt phòng được lập một hóa đơn nội bộ từ đúng giá từng đêm và các khoản thêm của bản cũ.
func (c *converter) invoices() {
	billedUpTo := map[int64]int64{} // phiếu (mã cũ) → lần đọc đồng hồ mới nhất đã tính tiền
	for _, r := range c.rows("UtilityReading") {
		if i := r.intOrNil("invoiceId"); i != nil && r.intOrNil("bookingId") != nil {
			billedUpTo[*i] = max(billedUpTo[*i], c.ref("UtilityReading", r.int("id")))
		}
	}
	codes := map[int64]string{}
	for _, b := range c.rows("Booking") {
		codes[b.int("id")] = b.str("code")
	}
	goods := map[string]bool{}
	for _, x := range c.rows("BookingExtra") {
		if i := x.intOrNil("invoiceId"); i != nil && c.isGoods(x) {
			goods[fmt.Sprint(*i, x.str("description"))] = true
		}
	}
	finals := map[int64]int{}
	for _, i := range c.rows("Invoice") {
		booking := i.int("bookingId")
		f := fields{"number": i.str("number"), "booking_id": c.ref("Booking", booking), "total": i.int("total"), "due_date": i.day("dueDate"), "notes": i.str("notes"), "created_at": i.time("createdAt"), "tax_mode": "NONE"}
		if month := i.str("month"); month != "" {
			start := day.Day(month + "-01")
			f["kind"], f["title"], f["period_start"], f["period_end"] = "MONTHLY", "Phiếu tháng "+start.VN()[3:], start, start.NextMonth()
		} else {
			f["kind"], f["title"], f["period_start"], f["period_end"] = "FINAL", "Quyết toán trả phòng "+codes[booking], i.day("periodStart"), i.day("periodEnd")
			if finals[booking]++; finals[booking] > 1 && i.str("status") != "VOID" { // bản mới không cho hai phiếu còn hiệu lực trùng ngày bắt đầu
				f["period_start"] = i.day("periodStart").Add(finals[booking] - 1)
			}
		}
		if n := billedUpTo[i.int("id")]; n > 0 {
			f["last_reading_id"] = n
		}
		id := c.add("invoices", i, f)
		if i.str("status") == "VOID" {
			c.void[id] = cmp.Or(i.str("voidReason"), "Đã hủy ở bản cũ")
		}
	}
	for _, x := range c.rows("InvoiceItem") {
		c.add("invoice_items", x, fields{"invoice_id": c.ref("Invoice", x.int("invoiceId")), "type": x.str("type"), "description": line(x), "quantity": x.float("quantity"), "unit_price": x.int("unitPrice"), "amount": x.int("amount"),
			"old_reading": x.floatOrNil("oldReading"), "new_reading": x.floatOrNil("newReading"), "goods": goods[fmt.Sprint(x.int("invoiceId"), x.str("description"))]})
	}

	nights := map[int64][]repo.BookingNight{}
	for _, n := range c.rows("BookingNight") {
		b := n.int("bookingId")
		nights[b] = append(nights[b], repo.BookingNight{Date: n.day("date"), Price: n.int("price")})
	}
	for _, b := range c.rows("Booking") {
		old := b.int("id")
		if !short(b) || c.err != nil {
			continue
		}
		n, err := c.q.NextCounter(c.ctx, "invoice")
		if err != nil {
			c.err = err
			return
		}
		var id int64
		if c.err = c.tx.QueryRow(c.ctx, `INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date, created_at, tax_mode) VALUES ($1, $2, 'STAY', $3, $4, $5, 0, $4, $6, 'NONE') RETURNING id`,
			fmt.Sprintf("HD%06d", n), c.ref("Booking", old), "Tiền phòng "+b.str("code"), b.day("checkInDate"), b.day("checkOutDate"), b.time("createdAt")).Scan(&id); c.err != nil {
			return
		}
		c.stays[old] = id
		slices.SortFunc(nights[old], func(a, b repo.BookingNight) int { return cmp.Compare(a.Date, b.Date) })
		for _, i := range service.StayItems(nights[old]) {
			c.insert("invoice_items", fields{"invoice_id": id, "type": i.Type, "description": i.Description, "quantity": i.Quantity, "unit_price": i.UnitPrice, "amount": i.Amount})
		}
		switch b.str("status") {
		case "CANCELLED":
			c.void[id] = "Hủy đặt phòng: " + cmp.Or(c.reasons[old], "không ghi lý do")
		case "NO_SHOW":
			c.void[id] = "Khách không tới" + map[bool]string{true: ": " + c.reasons[old]}[c.reasons[old] != ""]
		}
	}
}

var (
	partMonth = regexp.MustCompile(`^(Tiền phòng tháng \d{2}/\d{4}) \((\d+) đêm, tính (\d+%)\)$`)
	lessMonth = regexp.MustCompile(`^(Tiền phòng tháng \d{2}/\d{4}) \(điều chỉnh từ (\d+%) thành (\d+%), ở (\d+) đêm\)$`)
	usage     = regexp.MustCompile(`^(Điện|Nước) (\S+), (\d{2}/\d{2}/\d{4}) đến (\d{2}/\d{2}/\d{4})$`)
	damage    = regexp.MustCompile(`^Bồi thường (hỏng|mất): (.+) x(\d+)$`)
	damageEn  = regexp.MustCompile(`: (.+) x\d+$`)
)

// line viết lại tên một dòng tiền theo cách của bản mới, để app hiểu đó là tháng nào, từ ngày nào, và dịch được cho khách nước ngoài.
func line(x row) string {
	text := x.str("description")
	if m := partMonth.FindStringSubmatch(text); m != nil {
		text = fmt.Sprintf("%s (%s đêm, %s)", m[1], m[2], m[3])
	} else if m := lessMonth.FindStringSubmatch(text); m != nil {
		text = fmt.Sprintf("%s (%s đêm, %s), điều chỉnh từ %s", m[1], m[4], m[3], m[2])
	} else if m := usage.FindStringSubmatch(text); m != nil {
		unit := map[string]string{"Điện": "kWh", "Nước": "m³"}[m[1]]
		text = fmt.Sprintf("Tiền %s %s %s – %s (%s)", strings.ToLower(m[1]), m[2], m[3], m[4], unit)
	} else {
		text = named(x)
	}
	if note := x.str("note"); note != "" {
		text += " (" + note + ")"
	}
	return text
}

// named là tên một khoản thêm, kèm tên tiếng Anh nếu bản cũ có.
func named(x row) string {
	text, en := x.str("description"), x.str("descriptionEn")
	if m := damage.FindStringSubmatch(text); m != nil {
		var name string
		var n int32
		if e := damageEn.FindStringSubmatch(en); e != nil {
			name = e[1]
		}
		_, _ = fmt.Sscan(m[3], &n) // biểu thức chỉ nhận chữ số
		return service.DamageText(map[string]string{"hỏng": "DAMAGED", "mất": "LOST"}[m[1]], m[2], name, n)
	}
	if en != "" && (x.str("type") == "EXTRA" || x.str("type") == "SERVICE" || x.str("type") == "DAMAGE") {
		return text + " (" + en + ")"
	}
	return text
}

// ───────────── Khoản thêm ─────────────

func (c *converter) serviceUnit(x row) (name, unit string) {
	id := x.intOrNil("serviceId")
	if id == nil {
		return "", ""
	}
	for _, s := range c.rows("Service") {
		if s.int("id") == *id {
			return s.str("name"), s.str("unit")
		}
	}
	return "", ""
}

// isGoods: đồ uống bán lẻ khai thuế khác với dịch vụ, bản cũ phân biệt bằng đơn vị lon và chai.
func (c *converter) isGoods(x row) bool {
	_, unit := c.serviceUnit(x)
	return unit == "CAN" || unit == "BOTTLE"
}

func (c *converter) charges() {
	status := map[int64]row{}
	for _, b := range c.rows("Booking") {
		status[b.int("id")] = b
	}
	for _, x := range c.rows("BookingExtra") {
		b, ok := status[x.int("bookingId")]
		if !ok {
			x.fail("bookingId", "không có đặt phòng này")
			return
		}
		amount, text := x.int("amount"), named(x)
		if x.str("type") == "DISCOUNT" {
			amount = -amount
		}
		item := fields{"type": x.str("type"), "description": text, "quantity": 1.0, "unit_price": amount, "amount": amount, "goods": c.isGoods(x)}
		charge := fields{"booking_id": c.ref("Booking", x.int("bookingId")), "type": x.str("type"), "description": text, "quantity": 1, "unit_price": amount, "goods": c.isGoods(x), "created_at": x.time("createdAt")}
		// Bán theo số lượng và nhân ra đúng số tiền thì giữ số lượng, đơn giá. Số lượng lẻ như 2,5 kg chỉ dòng hóa đơn ghi được.
		name, unit := c.serviceUnit(x)
		n, price := x.float("quantity"), x.int("unitPrice")
		if name != "" && price > 0 && int64(math.Round(n*float64(price))) == amount {
			label := name + " (" + units[unit] + ")"
			item["description"], item["quantity"], item["unit_price"] = label, n, price
			if n == math.Trunc(n) {
				charge["description"], charge["quantity"], charge["unit_price"] = label, int64(n), price
			}
		}
		if short(b) {
			charge["invoice_id"] = c.stays[b.int("id")]
			item["invoice_id"] = charge["invoice_id"]
			c.insert("invoice_items", item)
		} else {
			charge["invoice_id"] = c.refOrNil("Invoice", x.intOrNil("invoiceId"))
		}
		c.add("booking_charges", x, charge)
	}
}

// ───────────── Tiền thu, tiền cọc ─────────────

func net(p row) int64 {
	if p.str("direction") == "REFUND" {
		return -p.int("amount")
	}
	return p.int("amount")
}

func (c *converter) payments() {
	paid, invoicesOf := map[int64]int64{}, map[int64][]int64{} // theo phiếu, theo đặt phòng (mã cũ)
	for _, i := range c.rows("Invoice") {
		invoicesOf[i.int("bookingId")] = append(invoicesOf[i.int("bookingId")], i.int("id"))
	}
	for _, p := range c.rows("Payment") {
		if i := p.intOrNil("invoiceId"); i != nil && p.timeOrNil("voidedAt") == nil {
			paid[*i] += net(p)
		}
	}
	type part struct{ id, amount int64 }
	settled := map[string][]part{} // lần quyết toán → các khoản trả bằng tiền cọc
	for _, p := range c.rows("Payment") {
		f := fields{"booking_id": c.ref("Booking", p.int("bookingId")), "direction": p.str("direction"), "method": p.str("method"), "paid_date": p.day("paidDate"), "received_by": c.refOrNil("User", p.intOrNil("receivedById")), "notes": p.str("notes"),
			"voided_at": p.timeOrNil("voidedAt"), "void_reason": p.str("voidReason"), "created_at": p.time("createdAt")}
		if p.str("method") == "OFFSET" { // bản mới không có hình thức này
			f["method"], f["notes"] = "DEPOSIT", strings.TrimPrefix(p.str("notes")+". Bù trừ giữa hai phiếu khi quyết toán", ". ")
		}
		parts := []part{{c.stays[p.int("bookingId")], p.int("amount")}}
		if i := p.intOrNil("invoiceId"); i != nil {
			parts[0].id = c.ref("Invoice", *i)
		} else if parts[0].id == 0 { // hoàn tiền khi hủy đặt phòng dài ngày: bản cũ không ghi hoàn vào phiếu nào
			parts = nil
			left, list := p.int("amount"), invoicesOf[p.int("bookingId")]
			for n, i := range list {
				take := min(left, max(paid[i], 0))
				if n == len(list)-1 {
					take = left
				}
				if take > 0 {
					parts = append(parts, part{c.ref("Invoice", i), take})
					paid[i] -= take
					left -= take
				}
			}
			if len(parts) == 0 {
				p.fail("invoiceId", "khoản tiền không thuộc phiếu nào")
				return
			}
		}
		for _, x := range parts {
			f["invoice_id"], f["amount"] = x.id, x.amount
			id := c.add("payments", p, f)
			if s := p.str("settlementId"); s != "" && p.str("method") == "DEPOSIT" && p.timeOrNil("voidedAt") == nil {
				settled[s] = append(settled[s], part{id, x.amount})
			}
		}
	}

	for _, d := range c.rows("DepositEntry") {
		f := fields{"booking_id": c.ref("Booking", d.int("bookingId")), "type": d.str("type"), "amount": d.int("amount"), "date": d.day("date"), "method": d.str("method"), "voided_at": d.timeOrNil("voidedAt"), "notes": d.str("notes"), "created_at": d.time("createdAt")}
		// Tiền cọc trừ vào nhiều phiếu: tách mỗi phiếu một dòng, để hủy một khoản thì cọc trả về đúng số đó.
		parts := settled[d.str("settlementId")]
		total := int64(0)
		for _, x := range parts {
			total += x.amount
		}
		if d.str("type") == "APPLIED" && total == d.int("amount") && d.timeOrNil("voidedAt") == nil {
			for _, x := range parts {
				f["payment_id"], f["amount"] = x.id, x.amount
				c.add("deposit_entries", d, f)
			}
			continue
		}
		c.add("deposit_entries", d, f)
	}

	ids := []int64{}
	if c.err == nil {
		c.err = c.tx.QueryRow(c.ctx, "SELECT COALESCE(array_agg(id ORDER BY id), '{}') FROM invoices").Scan(&ids)
	}
	for _, id := range ids {
		if c.err == nil {
			_, c.err = c.q.RefreshInvoice(c.ctx, id)
		}
	}
	for id, why := range c.void {
		c.update("invoices", id, fields{"status": "VOID", "void_reason": why})
	}
}

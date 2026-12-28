// Package tax là quy tắc thuế của hộ, cá nhân kinh doanh, áp dụng từ kỳ 2026. Chỉ tính toán, không đọc database.
//
//   - Nghị định 68/2026/NĐ-CP, sửa bởi Nghị định 141/2026/NĐ-CP (ngưỡng 1 tỷ đồng/năm).
//   - Luật Thuế GTGT 48/2024/QH15 Điều 12; Luật Thuế TNCN 109/2025/QH15 Điều 7.
//   - Nghị quyết 43/2026/QH16, Nghị định 398/2026/NĐ-CP (giảm 30% thuế TNCN kỳ 2026 và 2027).
//   - Luật 33/2026/QH16 (từ kỳ 2027, mức được chọn cách tính lên 10 tỷ đồng).
package tax

import (
	"cmp"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

const billion = 1_000_000_000

type rate struct{ vat, pit float64 }

var (
	goodsRate   = rate{0.01, 0.005}
	lodgingRate = rate{0.05, 0.02}
	rentalRate  = rate{0.05, 0.05}
)

// revenueMethodMax: doanh thu cao nhất còn được tính thuế TNCN theo tỷ lệ trên doanh thu.
func revenueMethodMax(year int) int64 {
	if year >= 2027 {
		return 10 * billion
	}
	return 3 * billion
}

func pitCut(year int, revenue int64) float64 {
	if (year == 2026 || year == 2027) && revenue <= 10*billion {
		return 0.3
	}
	return 0
}

// ───────────── Kỳ khai ─────────────

const (
	Year       = "Y"
	FirstHalf  = "H1"
	SecondHalf = "H2"
)

type Range struct {
	From day.Day `json:"from"`
	To   day.Day `json:"to"` // không gồm ngày này
}

func (r Range) Has(d day.Day) bool { return d >= r.From && d < r.To }

func on(year int, monthDay string) day.Day { return day.Day(fmt.Sprintf("%04d-%s", year, monthDay)) }

func RangeOf(year int, period string) Range {
	switch period {
	case FirstHalf:
		return Range{on(year, "01-01"), on(year, "07-01")}
	case SecondHalf:
		return Range{on(year, "07-01"), on(year+1, "01-01")}
	}
	return Range{on(year, "01-01"), on(year+1, "01-01")}
}

func Label(year int, period string) string {
	return map[string]string{Year: "năm ", FirstHalf: "6 tháng đầu năm ", SecondHalf: "6 tháng cuối năm "}[period] + strconv.Itoa(year)
}

// Workday: hạn rơi vào thứ Bảy, Chủ nhật thì lùi sang ngày làm việc kế tiếp. Chưa xét ngày lễ.
func Workday(d day.Day) day.Day {
	switch d.Weekday() {
	case 6:
		return d.Add(2)
	case 0:
		return d.Add(1)
	}
	return d
}

func Deadline(year int, period string) day.Day {
	if period == FirstHalf {
		return Workday(on(year, "07-31"))
	}
	return Workday(on(year+1, "01-31"))
}

// Periods: hộ mở trong năm khai theo từng nửa năm; các năm sau khai một lần cho cả năm (Điều 8, Điều 9 NĐ 68/2026).
func Periods(year int, start day.Day) []string {
	switch {
	case start == "" || string(start)[:4] != strconv.Itoa(year):
		return []string{Year}
	case start < on(year, "07-01"):
		return []string{FirstHalf, SecondHalf}
	}
	return []string{SecondHalf}
}

// DefaultPeriod: tháng 1 vẫn đang làm tờ khai của năm trước.
func DefaultPeriod(today, start day.Day) (int, string) {
	year, _ := strconv.Atoi(string(today)[:4])
	if string(today)[5:7] == "01" {
		year--
	}
	fits := Periods(year, start)
	if len(fits) == 2 && today > Deadline(year, FirstHalf) {
		return year, fits[1]
	}
	return year, fits[0]
}

// ───────────── Doanh thu ─────────────

// Tiền cho thuê theo tháng khai ở đâu. Luật chưa nói rõ cho nhà vừa lưu trú vừa cho thuê nên quản lý chọn.
const (
	Separate  = "SEPARATE" // khai riêng ở mẫu 01/BĐS
	InForm    = "IN_FORM"  // khai ở mục II của tờ này
	AsLodging = "LODGING"  // gộp với khách theo đêm
)

// Amounts chia doanh thu theo nơi ghi trên tờ khai.
type Amounts struct {
	Lodging      int64 `json:"lodging"`       // khách trả tại chỗ
	Goods        int64 `json:"goods"`         // hàng bán từ kho
	PlatformSelf int64 `json:"platform_self"` // đặt qua kênh, trả tại chỗ
	PlatformPaid int64 `json:"platform_paid"` // kênh thu hộ
	Rental       int64 `json:"rental"`        // cho thuê theo tháng
}

// Business là doanh thu kinh doanh, không gồm cho thuê bất động sản.
func (a Amounts) Business() int64 { return a.Lodging + a.Goods + a.PlatformSelf + a.PlatformPaid }
func (a Amounts) Total() int64    { return a.Business() + a.Rental }
func (a Amounts) Add(b Amounts) Amounts {
	return Amounts{a.Lodging + b.Lodging, a.Goods + b.Goods, a.PlatformSelf + b.PlatformSelf, a.PlatformPaid + b.PlatformPaid, a.Rental + b.Rental}
}

// Merged cộng tiền cho thuê theo tháng vào dịch vụ lưu trú, dùng cho bản gộp chung. Tổng không đổi.
func (a Amounts) Merged() Amounts {
	a.Lodging, a.Rental = a.Lodging+a.Rental, 0
	return a
}

// Input là phần quản lý nhập tay. nil: dùng số app tính.
type Input struct {
	Lodging      *int64 `json:"lodging" binding:"omitempty,min=0,max=1000000000000"`
	Goods        *int64 `json:"goods" binding:"omitempty,min=0,max=1000000000000"`
	PlatformSelf *int64 `json:"platform_self" binding:"omitempty,min=0,max=1000000000000"`
	PlatformPaid *int64 `json:"platform_paid" binding:"omitempty,min=0,max=1000000000000"`
	Rental       *int64 `json:"rental" binding:"omitempty,min=0,max=1000000000000"`
	WithheldVAT  int64  `json:"withheld_vat" binding:"min=0,max=1000000000000"`
	WithheldPIT  int64  `json:"withheld_pit" binding:"min=0,max=1000000000000"`
	Amend        int32  `json:"amend" binding:"min=0,max=99"` // bổ sung lần thứ mấy, 0 là lần đầu
	Note         string `json:"note" binding:"max=500"`
}

func (in Input) Edited() bool {
	return in.Lodging != nil || in.Goods != nil || in.PlatformSelf != nil || in.PlatformPaid != nil || in.Rental != nil
}

func (in Input) Apply(app Amounts) Amounts {
	pick := func(v *int64, own int64) int64 {
		if v != nil {
			return *v
		}
		return own
	}
	return Amounts{pick(in.Lodging, app.Lodging), pick(in.Goods, app.Goods), pick(in.PlatformSelf, app.PlatformSelf), pick(in.PlatformPaid, app.PlatformPaid), pick(in.Rental, app.Rental)}
}

// ───────────── Tờ khai 01/TKN-CNKD, mục A ─────────────

// Cells là cột (2) đến (16) của mục A.
type Cells [15]int64

// cells: hộ từ ngưỡng trở xuống chỉ thông báo doanh thu (ghi chú cuối mẫu): cột (2), (6), (7) bằng doanh thu, thuế phải nộp bằng 0.
// Thuế kênh đặt phòng đã trừ ghi cột (11), (12); vì không phải nộp nên cũng là số nộp thừa, cột (15), (16).
func cells(revenue, vat, pit int64) Cells {
	return Cells{revenue, 0, 0, 0, revenue, revenue, 0, 0, 0, vat, pit, 0, 0, vat, pit}
}

func (c Cells) plus(b Cells) Cells {
	for i := range c {
		c[i] += b[i]
	}
	return c
}

type Line struct {
	Code  string `json:"code"`
	Group string `json:"group"`
	Name  string `json:"name"`
	Cells Cells  `json:"cells"`
}

type Section struct {
	Fixed []Line `json:"fixed"`
	C08   Cells  `json:"c08"`
	C09   Cells  `json:"c09"`
	C12   Cells  `json:"c12"`
	C13   Cells  `json:"c13"`
	C18   int64  `json:"c18"`
	C19   Cells  `json:"c19"`
}

func SectionA(a Amounts, withheldVAT, withheldPIT int64, withRental bool) Section {
	s := Section{Fixed: []Line{}, C08: cells(a.Goods+a.Lodging, 0, 0), C09: cells(a.PlatformSelf+a.PlatformPaid, withheldVAT, withheldPIT), C18: withheldPIT}
	if a.Goods > 0 {
		s.Fixed = append(s.Fixed, Line{"[08.1]", "01", "Phân phối, cung cấp hàng hóa", cells(a.Goods, 0, 0)})
	}
	if a.Lodging > 0 {
		s.Fixed = append(s.Fixed, Line{"[08.2]", "02", "Dịch vụ, xây dựng không bao thầu nguyên vật liệu", cells(a.Lodging, 0, 0)})
	}
	s.C13 = s.C08.plus(s.C09)
	if withRental {
		s.C19 = cells(a.Rental, 0, 0)
	}
	return s
}

// ───────────── Nhóm và số thuế ước tính ─────────────

type Group struct {
	Key    int      `json:"key"`
	Range  string   `json:"range"`
	Duties []string `json:"duties"`
}

func billions(n int64) string {
	return strconv.FormatFloat(float64(n)/billion, 'f', -1, 64) + " tỷ"
}

func Groups(year int, threshold int64) []Group {
	choose := revenueMethodMax(year)
	const vat = "GTGT tính trên toàn bộ doanh thu"
	return []Group{
		{1, "Từ " + billions(threshold) + " trở xuống", []string{"Không phải nộp thuế GTGT và TNCN", "Thông báo doanh thu mẫu 01/TKN-CNKD", "Ghi sổ doanh thu S1a-HKD"}},
		{2, "Trên " + billions(threshold) + " đến " + billions(choose), []string{vat, "TNCN: chọn tỷ lệ trên phần vượt " + billions(threshold) + ", hoặc tính trên lãi", "Khai theo quý mẫu 01/CNKD, dùng hóa đơn điện tử"}},
		{3, "Trên " + billions(choose) + " đến 50 tỷ", []string{vat, "TNCN bắt buộc tính trên lãi, quyết toán cuối năm", "Khai theo quý mẫu 01/CNKD, dùng hóa đơn điện tử"}},
		{4, "Trên 50 tỷ", []string{vat, "TNCN tính 20% trên lãi, quyết toán cuối năm", "Khai theo tháng mẫu 01/CNKD, dùng hóa đơn điện tử"}},
	}
}

func GroupOf(year int, threshold, revenue int64) int {
	switch {
	case revenue <= threshold:
		return 1
	case revenue <= revenueMethodMax(year):
		return 2
	case revenue <= 50*billion:
		return 3
	}
	return 4
}

type Due struct {
	VAT   int64 `json:"vat"`
	PIT   int64 `json:"pit"`
	Total int64 `json:"total"`
}

type part struct {
	amount int64
	rate
}

func round(v float64) int64 { return int64(math.Round(v)) }

// onRevenue: GTGT trên toàn bộ, TNCN trên phần còn lại sau khi trừ ngưỡng vào phần có thuế suất cao nhất.
func onRevenue(parts []part, threshold int64, cut float64) Due {
	var revenue int64
	var vat, pit float64
	for _, p := range parts {
		revenue += p.amount
		vat += float64(p.amount) * p.vat
	}
	if revenue <= threshold {
		return Due{}
	}
	parts = slices.Clone(parts)
	slices.SortStableFunc(parts, func(a, b part) int { return cmp.Compare(b.pit, a.pit) })
	left := threshold
	for _, p := range parts {
		off := min(left, p.amount)
		left -= off
		pit += float64(p.amount-off) * p.pit
	}
	d := Due{VAT: round(vat), PIT: round(pit * (1 - cut))}
	d.Total = d.VAT + d.PIT
	return d
}

// OnProfit là thuế TNCN của phần kinh doanh nếu tính trên lãi.
type OnProfit struct {
	Rate     float64 `json:"rate"`
	Cost     int64   `json:"cost"`
	PIT      int64   `json:"pit"`
	Required bool    `json:"required"`
}

type Estimate struct {
	Business   int64 `json:"business"`
	Rental     int64 `json:"rental"`
	Total      int64 `json:"total"`
	Group      int   `json:"group"`
	Over       bool  `json:"over"`        // riêng phần kinh doanh đã vượt ngưỡng: không còn dùng tờ 01/TKN-CNKD
	RentalOver bool  `json:"rental_over"` // riêng phần cho thuê đã vượt ngưỡng
	Unclear    bool  `json:"unclear"`     // từng loại chưa vượt nhưng cộng lại thì vượt
	// Chưa có văn bản nói rõ cách nào đúng khi vừa lưu trú vừa cho thuê theo tháng, nên app đưa ra cả hai.
	Separate Due       `json:"separate"` // mỗi loại doanh thu có ngưỡng riêng
	Combined Due       `json:"combined"` // cộng chung rồi mới xét ngưỡng
	Cut      float64   `json:"cut"`
	OnProfit *OnProfit `json:"on_profit"`
}

// EstimateYear ước tính cho cả năm.
func EstimateYear(year int, threshold int64, a Amounts, cost int64) Estimate {
	business, total := a.Business(), a.Total()
	cut := pitCut(year, total)
	parts := []part{{business - a.Goods, lodgingRate}, {a.Goods, goodsRate}}
	rental := []part{{a.Rental, rentalRate}}
	one, two := onRevenue(parts, threshold, cut), onRevenue(rental, threshold, cut)
	e := Estimate{
		Business: business, Rental: a.Rental, Total: total, Group: GroupOf(year, threshold, business), Over: business > threshold, RentalOver: a.Rental > threshold, Cut: cut,
		Unclear:  business <= threshold && a.Rental <= threshold && total > threshold,
		Separate: Due{one.VAT + two.VAT, one.PIT + two.PIT, one.Total + two.Total}, Combined: onRevenue(append(parts, rental...), threshold, cut),
	}
	if e.Over && a.Rental == 0 {
		p := OnProfit{Rate: 0.15, Cost: cost, Required: business > revenueMethodMax(year)}
		switch {
		case business > 50*billion:
			p.Rate = 0.2
		case business > 3*billion:
			p.Rate = 0.17
		}
		p.PIT = round(float64(max(0, business-cost)) * p.Rate * (1 - cut))
		e.OnProfit = &p
	}
	return e
}

type Quarter struct {
	Quarter  int     `json:"quarter"`
	Amount   int64   `json:"amount"`
	Sum      int64   `json:"sum"`
	Deadline day.Day `json:"deadline"`
}

// QuartersDue: các quý phải khai 01/CNKD, từ quý có doanh thu lũy kế vượt ngưỡng (điểm a khoản 1 Điều 8 NĐ 68/2026).
func QuartersDue(year int, threshold int64, amounts [4]int64) []Quarter {
	out, sum := []Quarter{}, int64(0)
	for i, amount := range amounts {
		if sum += amount; sum > threshold {
			due := on(year+1, "01-31")
			if i < 3 {
				due = on(year, []string{"04-30", "07-31", "10-31"}[i])
			}
			out = append(out, Quarter{i + 1, amount, sum, Workday(due)})
		}
	}
	return out
}

var taxCode = regexp.MustCompile(`^(\d{10}(-?\d{3})?|\d{12})$`)

func IsCode(v string) bool { return taxCode.MatchString(v) }

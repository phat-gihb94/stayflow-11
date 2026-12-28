package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/tax"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Doanh thu theo quy định thuế ─────────────

// platforms là các kênh đặt phòng có sẵn. Khoản thu bằng cách "Kênh thu hộ" thì luôn tính là kênh đã thu, dù khách từ nguồn nào.
var platforms = map[string]bool{"AIRBNB": true, "BOOKING": true, "AGODA": true}

type TaxRow struct {
	Date      day.Day     `json:"date"`
	Type      string      `json:"type"` // SHORT_TERM hoặc LONG_TERM
	BookingID int64       `json:"booking_id"`
	Code      string      `json:"code"`
	Room      string      `json:"room"`
	Guest     string      `json:"guest"`
	What      string      `json:"what"`
	Ref       string      `json:"ref"` // số hóa đơn, hoặc mã đặt phòng
	Amounts   tax.Amounts `json:"amounts"`
	Total     int64       `json:"total"`
	Utilities int64       `json:"utilities"` // phần điện nước nằm trong Total
}

// taxRows là doanh thu tính thuế (Điều 5 Nghị định 68/2026/NĐ-CP): ghi khi làm xong dịch vụ, không phụ thuộc đã thu tiền hay chưa.
// Sổ doanh thu, cảnh báo ngưỡng và tờ khai đều lấy từ đây để ba nơi luôn khớp nhau.
//   - Theo đêm: ngày khách trả phòng, gồm tiền phòng, phụ thu, dịch vụ, bồi thường, đã trừ giảm giá.
//   - Theo tháng: tiền của từng tháng theo phiếu đã lập, ghi vào ngày đầu tháng hoặc ngày nhận phòng.
//   - Hủy hoặc khách không tới: tiền giữ lại, ghi vào ngày hủy. Tiền cọc chỉ tính khi giữ lại.
func (s *Service) taxRows(ctx context.Context, in tax.Range, longAs string) ([]TaxRow, error) {
	stays, e1 := s.q.TaxStays(ctx, repo.TaxStaysParams{FromDate: in.From, ToDate: in.To})
	items, e2 := s.q.TaxRentItems(ctx, in.From)
	kept, e3 := s.q.TaxKeptDeposits(ctx, repo.TaxKeptDepositsParams{FromDate: in.From, ToDate: in.To})
	if err := errors.Join(e1, e2, e3); err != nil {
		return nil, err
	}
	out := []TaxRow{}
	add := func(r TaxRow) {
		if r.Total = r.Amounts.Total(); r.Total != 0 && in.Has(r.Date) {
			out = append(out, r)
		}
	}
	rent := func(amount int64) tax.Amounts {
		if longAs == tax.AsLodging {
			return tax.Amounts{Lodging: amount}
		}
		return tax.Amounts{Rental: amount}
	}

	for _, b := range stays {
		r := TaxRow{Date: b.Date, Type: b.Type, BookingID: b.ID, Code: b.Code, Room: b.RoomNumber, Guest: b.GuestName, What: "Tiền phòng và dịch vụ", Ref: b.Code}
		total, goods := b.Total, min(b.Goods, b.Total)
		if b.Status != "CHECKED_OUT" {
			r.What, total, goods = "Tiền giữ lại khi hủy phòng", b.Paid, 0
			if b.Type == "LONG_TERM" {
				r.Amounts = rent(total)
				add(r)
				continue
			}
		}
		// Chia tiền phòng: phần kênh thu hộ, phần khách của kênh trả tại chỗ, còn lại là khách đặt thẳng.
		base := total - goods
		paid := max(0, min(base, b.PaidOta))
		r.Amounts = tax.Amounts{Goods: goods, PlatformPaid: paid}
		if platforms[b.Source] {
			r.Amounts.PlatformSelf = base - paid
		} else {
			r.Amounts.Lodging = base - paid
		}
		add(r)
	}

	type key struct {
		invoice int64
		month   day.Day
	}
	months := map[key]*TaxRow{}
	for _, i := range items {
		month := i.PeriodEnd.Add(-1).MonthStart()
		if m := billedMonth.FindStringSubmatch(i.Description); m != nil && i.ItemType == "ROOM" {
			month = day.Day(m[2] + "-" + m[1] + "-01")
		}
		k := key{i.InvoiceID, month}
		r := months[k]
		if r == nil {
			r = &TaxRow{Date: day.Max(month, i.CheckIn), Type: i.Type, BookingID: i.BookingID, Code: i.Code, Room: i.RoomNumber, Guest: i.GuestName, What: "Tiền thuê tháng " + month.VN()[3:], Ref: i.Number}
			if i.CheckIn.MonthStart() != month {
				r.Date = month
			}
			months[k] = r
		}
		switch {
		case i.Goods:
			r.Amounts.Goods += i.Amount
		case i.ItemType == "SERVICE": // dịch vụ gọi thêm không phải tiền cho thuê nhà
			r.Amounts.Lodging += i.Amount
		default:
			r.Amounts = r.Amounts.Add(rent(i.Amount))
		}
		if i.ItemType == "ELECTRIC" || i.ItemType == "WATER" {
			r.Utilities += i.Amount
		}
	}
	for _, r := range months {
		add(*r)
	}
	for _, d := range kept {
		add(TaxRow{Date: d.Date, Type: d.Type, BookingID: d.BookingID, Code: d.Code, Room: d.RoomNumber, Guest: d.GuestName, What: "Tiền cọc giữ lại", Ref: d.Code, Amounts: rent(d.Amount)})
	}
	slices.SortFunc(out, func(a, b TaxRow) int {
		return cmp.Or(cmp.Compare(a.Date, b.Date), cmp.Compare(a.BookingID, b.BookingID), cmp.Compare(a.Ref, b.Ref))
	})
	return out, nil
}

func sumRows(rows []TaxRow, in tax.Range) (a tax.Amounts, utilities int64) {
	for _, r := range rows {
		if in.Has(r.Date) {
			a, utilities = a.Add(r.Amounts), utilities+r.Utilities
		}
	}
	return
}

type TaxMissing struct {
	BookingID int64  `json:"booking_id"`
	Text      string `json:"text"`
}

// taxMissing là các khoản có thể còn thiếu trong kỳ: khách chưa làm thủ tục trả phòng, tháng thuê chưa lập phiếu.
func (s *Service) taxMissing(ctx context.Context, actor *Actor, in tax.Range, today day.Day) ([]TaxMissing, error) {
	end := day.Min(in.To, today.Add(1))
	late, e1 := s.q.TaxLateStays(ctx, repo.TaxLateStaysParams{FromDate: in.From, ToDate: end})
	long, e2 := s.q.TaxLongStays(ctx, repo.TaxLongStaysParams{FromDate: in.From, ToDate: end})
	if err := errors.Join(e1, e2); err != nil {
		return nil, err
	}
	who := func(room, guest string) string {
		if actor.SeesNames() {
			return room + ", " + guest
		}
		return room
	}
	out := []TaxMissing{}
	for _, b := range late {
		out = append(out, TaxMissing{b.ID, who(b.RoomNumber, b.GuestName) + ": đã tới ngày trả phòng nhưng chưa bấm Trả phòng"})
	}
	for _, b := range long {
		billed, err := s.q.BilledRent(ctx, b.ID)
		if err != nil {
			return nil, err
		}
		done := map[string]bool{}
		for _, r := range billed {
			if m := billedMonth.FindStringSubmatch(r.Description); m != nil {
				done[m[1]+"/"+m[2]] = true
			}
		}
		var gaps []string
		for m := day.Max(b.CheckIn, in.From).MonthStart(); m < day.Min(end, b.LeaveOn); m = m.NextMonth() {
			if name := m.VN()[3:]; !done[name] {
				gaps = append(gaps, name)
			}
		}
		if len(gaps) > 0 {
			out = append(out, TaxMissing{b.ID, who(b.RoomNumber, b.GuestName) + ": chưa lập phiếu tháng " + strings.Join(gaps, ", ")})
		}
	}
	return out, nil
}

// ───────────── Màn tờ khai ─────────────

type TaxFormQuery struct {
	Year   int    `form:"year" binding:"omitempty,min=2026,max=2099"`
	Period string `form:"period" binding:"omitempty,oneof=Y H1 H2"`
	Kind   string `form:"kind" binding:"omitempty,oneof=MERGED SPLIT"` // trống: bản đang chọn để nộp
}

func (q TaxFormQuery) FileSuffix() string {
	return fmt.Sprintf("-%d-%s", q.Year, q.Period) + map[string]string{taxMerged: "-gop-chung", taxSplit: "-khai-rieng"}[q.Kind]
}

// Hai bản tờ khai lập từ cùng một bộ số liệu, để so sánh và chọn bản nộp.
const (
	taxMerged = "MERGED" // tiền thuê theo tháng cộng vào dịch vụ lưu trú, mục I
	taxSplit  = "SPLIT"  // khách theo đêm ở mục I, thuê theo tháng ở mục II hoặc mẫu 01/BĐS
)

func taxKind(longAs string) string {
	if longAs == tax.AsLodging {
		return taxMerged
	}
	return taxSplit
}

// TaxVersion là phần khác nhau giữa hai bản.
type TaxVersion struct {
	Kind     string       `json:"kind"`
	Chosen   bool         `json:"chosen"` // bản đang chọn để nộp
	Figures  tax.Amounts  `json:"figures"`
	Outside  int64        `json:"outside"` // tiền thuê không nằm trong tờ này, phải khai ở mẫu 01/BĐS
	Estimate tax.Estimate `json:"estimate"`
	// Các quý phải khai mẫu 01/CNKD khi đã vượt ngưỡng.
	Quarters   []tax.Quarter `json:"quarters"`
	Section    tax.Section   `json:"section"`
	Blocked    string        `json:"blocked"`
	XMLBlocked string        `json:"xml_blocked"`
}

type TaxProfile struct {
	TaxCode string `json:"tax_code" binding:"max=20"`
	Name    string `json:"name" binding:"max=120"`
	repo.TaxProfile
}

type TaxFormView struct {
	Year       int          `json:"year"`
	Period     string       `json:"period"`
	Fits       []string     `json:"fits"` // các tờ phải làm trong năm
	Range      tax.Range    `json:"range"`
	Label      string       `json:"label"`
	Deadline   day.Day      `json:"deadline"`
	Ended      bool         `json:"ended"`
	Today      day.Day      `json:"today"`
	Threshold  int64        `json:"threshold"`
	Profile    TaxProfile   `json:"profile"` // đúng như đã lưu, để sửa
	Shown      TaxProfile   `json:"shown"`   // ô trống đã lấy từ Cấu hình, để in
	App        tax.Amounts  `json:"app"`
	Input      tax.Input    `json:"input"`
	Version    int32        `json:"version"` // 0 là chưa sửa gì
	Amounts    tax.Amounts  `json:"amounts"`
	Rest       *tax.Amounts `json:"rest"` // nửa năm còn lại, cộng vào khi xét ngưỡng
	Utilities  int64        `json:"utilities"`
	Rows       []TaxRow     `json:"rows"`
	Missing    []TaxMissing `json:"missing"`
	Groups     []tax.Group  `json:"groups"`
	Absent     []string     `json:"absent"` // ô còn thiếu trong thông tin khai thuế
	TaxVersion              // bản đang mở
	Versions   []TaxVersion `json:"versions"`
}

func inputOf(f repo.TaxForm) tax.Input {
	return tax.Input{Lodging: f.Lodging, Goods: f.Goods, PlatformSelf: f.PlatformSelf, PlatformPaid: f.PlatformPaid, Rental: f.Rental, WithheldVAT: f.WithheldVat, WithheldPIT: f.WithheldPit, Amend: f.Amend, Note: f.Note}
}

func (s *Service) TaxForm(ctx context.Context, actor *Actor, in TaxFormQuery) (*TaxFormView, error) {
	today := day.Today()
	cfg, e1 := s.config(ctx)
	profile, e2 := s.q.GetTaxProfile(ctx)
	settings, e3 := s.q.GetSettings(ctx)
	owner, e4 := s.q.GetContractSettings(ctx)
	if err := errors.Join(e1, e2, e3, e4); err != nil {
		return nil, err
	}
	var start day.Day
	if profile.StartDate != nil {
		start = *profile.StartDate
	}
	year, period := tax.DefaultPeriod(today, start)
	year = max(year, 2026) // mẫu này chỉ dùng từ kỳ 2026
	if in.Year != 0 && in.Year != year {
		year = in.Year
		period = ""
	}
	fits := tax.Periods(year, start)
	period = cmp.Or(in.Period, period, fits[len(fits)-1])

	v := &TaxFormView{Year: year, Period: period, Fits: fits, Range: tax.RangeOf(year, period), Label: tax.Label(year, period), Deadline: tax.Deadline(year, period), Today: today, Threshold: int64(cfg.days("tax.year_threshold"))}
	v.Ended = today >= v.Range.To
	whole := tax.RangeOf(year, tax.Year)
	rows, e1 := s.taxRows(ctx, whole, tax.InForm) // luôn tách hai loại; bản gộp chỉ cộng lại ở bước cuối
	forms, e2 := s.q.ListTaxForms(ctx, int32(year))
	missing, e3 := s.taxMissing(ctx, actor, v.Range, today)
	cost, e4 := s.q.TaxCosts(ctx, repo.TaxCostsParams{FromDate: whole.From, ToDate: whole.To})
	if err := errors.Join(e1, e2, e3, e4); err != nil {
		return nil, err
	}
	saved := map[string]repo.TaxForm{}
	for _, f := range forms {
		saved[f.Period] = f
	}
	v.Missing, v.Rows = missing, []TaxRow{}
	var quarters [4]tax.Amounts
	for _, r := range rows {
		quarters[(int(r.Date[5]-'0')*10+int(r.Date[6]-'0')-1)/3] = quarters[(int(r.Date[5]-'0')*10+int(r.Date[6]-'0')-1)/3].Add(r.Amounts)
		if v.Range.Has(r.Date) {
			if !actor.SeesNames() {
				r.Guest = ""
			}
			v.Rows = append(v.Rows, r)
		}
	}
	v.App, v.Utilities = sumRows(rows, v.Range)
	v.Input, v.Version = inputOf(saved[period]), saved[period].Version
	v.Amounts = v.Input.Apply(v.App)
	// Cả năm bằng tờ này cộng nửa năm còn lại, có tính các số đã sửa tay ở tờ kia.
	all := v.Amounts
	if other := map[string]string{tax.FirstHalf: tax.SecondHalf, tax.SecondHalf: tax.FirstHalf}[period]; other != "" {
		own, _ := sumRows(rows, tax.RangeOf(year, other))
		if own = inputOf(saved[other]).Apply(own); own.Total() != 0 {
			v.Rest, all = &own, all.Add(own)
		}
	}
	v.Groups = tax.Groups(year, v.Threshold)

	v.Profile = TaxProfile{TaxCode: cfg["tax.code"], Name: cfg["tax.owner_name"], TaxProfile: profile}
	v.Shown = v.Profile
	v.Shown.Name = or(v.Shown.Name, owner.OwnerName)
	v.Shown.Address = or(v.Shown.Address, settings.PropertyAddress)
	v.Shown.PlaceName = or(v.Shown.PlaceName, settings.PropertyName)
	v.Absent = v.Shown.absent()
	chosen := taxKind(profile.LongTermAs)
	for _, kind := range []string{taxMerged, taxSplit} {
		t := v.version(kind, profile.LongTermAs, all, quarters, cost)
		if t.Chosen = kind == chosen; kind == cmp.Or(in.Kind, chosen) {
			v.TaxVersion = t
		}
		v.Versions = append(v.Versions, t)
	}
	return v, nil
}

// version lập một bản từ số liệu chung. all là doanh thu cả năm, dùng để xét ngưỡng.
func (v *TaxFormView) version(kind, longAs string, all tax.Amounts, quarters [4]tax.Amounts, cost int64) TaxVersion {
	t := TaxVersion{Kind: kind, Figures: v.Amounts}
	if kind == taxMerged {
		t.Figures, all = t.Figures.Merged(), all.Merged()
		for i := range quarters {
			quarters[i] = quarters[i].Merged()
		}
	}
	inForm := longAs != tax.Separate
	if !inForm {
		t.Outside = t.Figures.Rental
	}
	var sums [4]int64
	for i, q := range quarters {
		sums[i] = q.Business()
	}
	t.Estimate = tax.EstimateYear(v.Year, v.Threshold, all, cost)
	t.Quarters = tax.QuartersDue(v.Year, v.Threshold, sums)
	t.Section = tax.SectionA(t.Figures, v.Input.WithheldVAT, v.Input.WithheldPIT, inForm)
	switch {
	case t.Estimate.Over:
		t.Blocked = "Doanh thu kinh doanh cả năm đã vượt ngưỡng nên không dùng mẫu này nữa."
	case t.Estimate.RentalOver && inForm:
		t.Blocked = "Tiền cho thuê theo tháng cả năm đã vượt ngưỡng nên phải tính thuế, app chưa lập được. Hãy nhờ cơ quan thuế hoặc đại lý thuế hướng dẫn."
	}
	switch {
	case t.Blocked != "":
		t.XMLBlocked = t.Blocked
	case len(v.Absent) > 0:
		t.XMLBlocked = "Còn thiếu " + strings.Join(v.Absent, ", ") + "."
	case inForm && t.Figures.Rental > 0:
		t.XMLBlocked = "File XML chưa ghi được mục II, cho thuê bất động sản. Hãy nhập tay tờ này trên cổng thuế, dùng bản in để chép số."
	}
	return t
}

func (p TaxProfile) absent() []string {
	out := []string{}
	if !tax.IsCode(p.TaxCode) {
		out = append(out, "mã số thuế")
	}
	for _, f := range [][2]string{{p.Name, "tên người nộp thuế"}, {p.Address, "địa chỉ"}, {p.WardName, "tên phường, xã"}, {p.WardCode, "mã phường, xã"}, {p.ProvinceName, "tên tỉnh, thành phố"}, {p.ProvinceCode, "mã tỉnh, thành phố"},
		{p.OfficeName, "tên cơ quan thuế"}, {p.OfficeCode, "mã cơ quan thuế"}, {p.PlaceCode, "mã địa điểm kinh doanh"}} {
		if f[0] == "" {
			out = append(out, f[1])
		}
	}
	return out
}

// ExportTaxForm trả file XML để nộp trên cổng thuế.
func (s *Service) ExportTaxForm(ctx context.Context, actor *Actor, in TaxFormQuery) ([]byte, error) {
	if in.Year == 0 || in.Period == "" {
		return nil, apperr.Bad("Hãy chọn năm và kỳ khai.")
	}
	v, err := s.TaxForm(ctx, actor, in)
	if err != nil {
		return nil, err
	}
	if v.XMLBlocked != "" {
		return nil, apperr.Bad(v.XMLBlocked)
	}
	p := v.Shown
	file := tax.XML(tax.XMLData{Year: v.Year, Period: v.Period, Amend: v.Input.Amend, Day: v.Today, Section: v.Section, Payer: tax.Payer{TaxCode: p.TaxCode, Name: p.Name, Address: p.Address, WardCode: p.WardCode, WardName: p.WardName,
		ProvinceCode: p.ProvinceCode, ProvinceName: p.ProvinceName, OfficeCode: p.OfficeCode, OfficeName: p.OfficeName, PlaceCode: p.PlaceCode, PlaceName: p.PlaceName}})
	return file, s.write(ctx, actor, func(*repo.Queries) (Log, error) {
		return Log{Action: "EXPORT", Entity: "tax_forms", Summary: "Tải tờ khai thuế 01/TKN-CNKD " + v.Label + map[string]string{taxMerged: ", bản gộp chung", taxSplit: ", bản khai riêng"}[v.Kind] + ": doanh thu " + vnd(v.Figures.Total()-v.Outside)}, nil
	})
}

type TaxFormInput struct {
	Year    int    `json:"year" binding:"required,min=2026,max=2099"`
	Period  string `json:"period" binding:"required,oneof=Y H1 H2"`
	Version int32  `json:"version"`
	tax.Input
}

func (s *Service) SaveTaxForm(ctx context.Context, actor *Actor, in TaxFormInput) error {
	if in.Note = strings.TrimSpace(in.Note); in.Edited() && in.Note == "" {
		return apperr.Field("note", "Đã sửa số app tính thì cần ghi lý do để sau này đối chiếu.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		log := Log{Action: "UPDATE", Entity: "tax_forms", Summary: "Sửa số liệu tờ khai thuế " + tax.Label(in.Year, in.Period)}
		for _, f := range []struct {
			name  string
			value *int64
		}{{"khách trả tại chỗ", in.Lodging}, {"hàng hóa", in.Goods}, {"khách của kênh trả tại chỗ", in.PlatformSelf}, {"kênh thu hộ", in.PlatformPaid}, {"cho thuê theo tháng", in.Rental}} {
			if f.value != nil {
				log.Summary += ", " + f.name + " " + vnd(*f.value)
			}
		}
		if in.Note != "" {
			log.Summary += ". Lý do: " + in.Note
		}
		if in.Version == 0 {
			return log, stale(q.InsertTaxForm(ctx, repo.InsertTaxFormParams{Year: int32(in.Year), Period: in.Period, Lodging: in.Lodging, Goods: in.Goods, PlatformSelf: in.PlatformSelf, PlatformPaid: in.PlatformPaid, Rental: in.Rental,
				WithheldVat: in.WithheldVAT, WithheldPit: in.WithheldPIT, Amend: in.Amend, Note: in.Note}))
		}
		return log, stale(q.UpdateTaxForm(ctx, repo.UpdateTaxFormParams{Year: int32(in.Year), Period: in.Period, Version: in.Version, Lodging: in.Lodging, Goods: in.Goods, PlatformSelf: in.PlatformSelf, PlatformPaid: in.PlatformPaid, Rental: in.Rental,
			WithheldVat: in.WithheldVAT, WithheldPit: in.WithheldPIT, Amend: in.Amend, Note: in.Note}))
	})
}

type TaxProfileInput struct {
	TaxCode      string   `json:"tax_code" binding:"max=20"`
	Name         string   `json:"name" binding:"max=120"`
	Address      string   `json:"address" binding:"max=300"`
	WardCode     string   `json:"ward_code" binding:"max=20"`
	WardName     string   `json:"ward_name" binding:"max=100"`
	ProvinceCode string   `json:"province_code" binding:"max=20"`
	ProvinceName string   `json:"province_name" binding:"max=100"`
	OfficeCode   string   `json:"office_code" binding:"max=20"`
	OfficeName   string   `json:"office_name" binding:"max=150"`
	PlaceCode    string   `json:"place_code" binding:"max=20"`
	PlaceName    string   `json:"place_name" binding:"max=150"`
	StartDate    *day.Day `json:"start_date"`
	LongTermAs   string   `json:"long_term_as" binding:"required,oneof=SEPARATE IN_FORM LODGING"`
	Version      int32    `json:"version" binding:"required"`
}

var taxCodes = map[string]*regexp.Regexp{"ward_code": regexp.MustCompile(`^\d{5,10}$`), "province_code": regexp.MustCompile(`^\d{2,4}$`), "office_code": regexp.MustCompile(`^\d{5}$`), "place_code": regexp.MustCompile(`^\d{5}$`)}

func (s *Service) SaveTaxProfile(ctx context.Context, actor *Actor, in TaxProfileInput) error {
	in.TaxCode = strings.Join(strings.Fields(in.TaxCode), "")
	for _, v := range []*string{&in.Name, &in.Address, &in.WardCode, &in.WardName, &in.ProvinceCode, &in.ProvinceName, &in.OfficeCode, &in.OfficeName, &in.PlaceCode, &in.PlaceName} {
		*v = strings.TrimSpace(*v)
	}
	if in.TaxCode != "" && !tax.IsCode(in.TaxCode) {
		return apperr.Field("tax_code", "Gồm 10, 12 hoặc 13 chữ số.")
	}
	for name, v := range map[string]string{"ward_code": in.WardCode, "province_code": in.ProvinceCode, "office_code": in.OfficeCode, "place_code": in.PlaceCode} {
		if v != "" && !taxCodes[name].MatchString(v) {
			return apperr.Field(name, map[string]string{"ward_code": "Gồm 5 đến 10 chữ số.", "province_code": "Gồm 2 đến 4 chữ số.", "office_code": "Gồm 5 chữ số.", "place_code": "Gồm 5 chữ số, ví dụ 00001."}[name])
		}
	}
	if in.StartDate != nil && *in.StartDate == "" {
		in.StartDate = nil
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPDATE", Entity: "tax_profile", EntityID: 1, Summary: "Sửa thông tin khai thuế"}, errors.Join(
			stale(q.SaveTaxProfile(ctx, repo.SaveTaxProfileParams{Address: in.Address, WardCode: in.WardCode, WardName: in.WardName, ProvinceCode: in.ProvinceCode, ProvinceName: in.ProvinceName, OfficeCode: in.OfficeCode, OfficeName: in.OfficeName,
				PlaceCode: in.PlaceCode, PlaceName: in.PlaceName, StartDate: in.StartDate, LongTermAs: in.LongTermAs, Version: in.Version})),
			q.SetConfig(ctx, repo.SetConfigParams{Key: "tax.code", Value: in.TaxCode}), q.SetConfig(ctx, repo.SetConfigParams{Key: "tax.owner_name", Value: in.Name}))
	})
}

// ───────────── So với ngưỡng ─────────────

// TaxState so doanh thu tính thuế cả năm với ngưỡng, nên có thể khác tổng tiền thực thu.
type TaxState struct {
	Year      int    `json:"year"`
	ShortTerm int64  `json:"short_term"`
	LongTerm  int64  `json:"long_term"`
	Total     int64  `json:"total"`
	Threshold int64  `json:"threshold"`
	Level     string `json:"level"` // OK, NEAR (từ 80%), OVER
}

func (s *Service) taxState(ctx context.Context, cfg configMap) (TaxState, error) {
	today := day.Today()
	year := today.Year()
	v := TaxState{Year: year, Threshold: int64(cfg.days("tax.year_threshold")), Level: "OK"}
	profile, err := s.q.GetTaxProfile(ctx)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return v, err
	}
	rows, err := s.taxRows(ctx, tax.RangeOf(year, tax.Year), profile.LongTermAs)
	for _, r := range rows {
		if r.Type == "LONG_TERM" {
			v.LongTerm += r.Total
		} else {
			v.ShortTerm += r.Total
		}
	}
	v.Total = v.ShortTerm + v.LongTerm
	switch {
	case v.Total > v.Threshold:
		v.Level = "OVER"
	case v.Total*5 >= v.Threshold*4:
		v.Level = "NEAR"
	}
	return v, err
}

// notice là câu nhắc trên Tổng quan; rỗng khi còn xa ngưỡng.
func (t TaxState) notice() string {
	switch t.Level {
	case "OVER":
		return fmt.Sprintf("Doanh thu năm %d là %s, đã vượt ngưỡng %s. Hãy hỏi cơ quan thuế về việc kê khai và hóa đơn điện tử", t.Year, vnd(t.Total), vnd(t.Threshold))
	case "NEAR":
		return fmt.Sprintf("Doanh thu năm %d là %s, đã gần tới ngưỡng %s. Nên hỏi cơ quan thuế trước khi vượt", t.Year, vnd(t.Total), vnd(t.Threshold))
	}
	return ""
}

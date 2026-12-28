package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"strings"

	"golang.org/x/text/language"
	"golang.org/x/text/language/display"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/papers"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Bên cho thuê trên hợp đồng ─────────────

const ownerContext = "contract-owner-id"

type ContractSettings struct {
	repo.ContractSetting
	OwnerIDNumber string `json:"owner_id_number"`
}

func (s *Service) ContractSettings(ctx context.Context, _ *Actor) (*ContractSettings, error) {
	row, err := s.q.GetContractSettings(ctx)
	if err != nil {
		return nil, err
	}
	number, err := s.unseal(row.OwnerIDEnc, ownerContext)
	return &ContractSettings{row, number}, err
}

type ContractSettingsInput struct {
	OwnerName       string   `json:"owner_name" binding:"max=100"`
	OwnerIDNumber   string   `json:"owner_id_number" binding:"max=30"`
	OwnerIDIssuedOn *day.Day `json:"owner_id_issued_on"`
	OwnerIDIssuedBy string   `json:"owner_id_issued_by" binding:"max=120"`
	OwnerAddress    string   `json:"owner_address" binding:"max=300"`
	TermsVi         string   `json:"terms_vi" binding:"max=4000"`
	TermsEn         string   `json:"terms_en" binding:"max=4000"`
	Version         int32    `json:"version"`
}

func (s *Service) SaveContractSettings(ctx context.Context, actor *Actor, in ContractSettingsInput) error {
	if in.OwnerIDIssuedOn != nil && *in.OwnerIDIssuedOn > day.Today() {
		return apperr.Field("owner_id_issued_on", "Ngày cấp không được ở tương lai.")
	}
	var sealed []byte
	if number := normalizeID(in.OwnerIDNumber); number != "" {
		sealed = s.pii.Seal([]byte(number), ownerContext)
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPDATE", Entity: "contract_settings", EntityID: 1, Summary: "Sửa thông tin bên cho thuê và thỏa thuận riêng trên hợp đồng"}, stale(q.SaveContractSettings(ctx, repo.SaveContractSettingsParams{
			OwnerName: strings.TrimSpace(in.OwnerName), OwnerIDEnc: sealed, OwnerIDIssuedOn: in.OwnerIDIssuedOn, OwnerIDIssuedBy: strings.TrimSpace(in.OwnerIDIssuedBy), OwnerAddress: strings.TrimSpace(in.OwnerAddress), TermsVi: in.TermsVi, TermsEn: in.TermsEn, Version: in.Version}))
	})
}

// ───────────── Soạn hợp đồng và phụ lục ─────────────

// PaperQuery: ID là mã đặt phòng khi in hợp đồng, là mã phụ lục khi in phụ lục.
type PaperQuery struct {
	ID   int64   `form:"id" binding:"required"`
	Sign day.Day `form:"sign"` // ngày ký, trống là hôm nay. Phụ lục giữ ngày ký đã ghi lúc lập.
	Name string  `form:"name" binding:"omitempty,alphanum,max=30"`
}

// FileSuffix để tên file ghi rõ là của đặt phòng nào.
func (q PaperQuery) FileSuffix() string {
	if q.Name == "" {
		return ""
	}
	return "-" + q.Name
}

type MissingPart struct {
	Text string `json:"text"`
	Href string `json:"href"` // trang để điền
}

type PaperView struct {
	papers.Paper
	BookingID int64         `json:"booking_id"`
	Code      string        `json:"code"`
	Sign      day.Day       `json:"sign"`
	Cancelled bool          `json:"cancelled"`
	Missing   []MissingPart `json:"missing"`
}

var (
	regionsEn = display.Regions(language.English)
	idLabels  = map[string]papers.Bi{"CCCD": {Vi: "Số CCCD", En: "ID card number"}, "PASSPORT": {Vi: "Số hộ chiếu", En: "Passport number"}, "OTHER": {Vi: "Số giấy tờ", En: "Document number"}}
)

func nation(code string) papers.Bi {
	r, err := language.ParseRegion(code)
	if err != nil {
		return papers.Bi{Vi: code, En: code}
	}
	return papers.Bi{Vi: cmp.Or(regions.Name(r), code), En: cmp.Or(regionsEn.Name(r), code)}
}

// paperParts là phần chung của hợp đồng và phụ lục: hai bên, cấu hình và những chỗ còn thiếu.
type paperParts struct {
	b       repo.GetBookingRow
	c       *SettingsView
	cfg     configMap
	own     *ContractSettings
	owner   papers.Owner
	people  []papers.Person // người đứng tên đứng đầu
	missing []MissingPart
}

func (s *Service) paperParts(ctx context.Context, bookingID int64, everyone bool) (*paperParts, error) {
	x := &paperParts{missing: []MissingPart{}}
	var errs [5]error
	x.b, errs[0] = s.q.GetBooking(ctx, bookingID)
	x.c, errs[1] = s.Settings(ctx)
	x.cfg, errs[2] = s.config(ctx)
	x.own, errs[3] = s.ContractSettings(ctx, nil)
	guests, e := s.q.ListBookingGuests(ctx, bookingID)
	errs[4] = e
	if err := errors.Join(errs[:]...); err != nil {
		return nil, err
	}
	switch {
	case x.b.Type != "LONG_TERM":
		return nil, apperr.Bad("Chỉ soạn hợp đồng cho khách thuê theo tháng.")
	case x.b.Status == "CANCELLED" || x.b.Status == "NO_SHOW":
		return nil, apperr.Bad("Đặt phòng đã hủy nên không soạn hợp đồng.")
	}
	x.owner = papers.Owner{Name: x.own.OwnerName, IDNumber: x.own.OwnerIDNumber, IssuedOn: x.own.OwnerIDIssuedOn, IssuedBy: x.own.OwnerIDIssuedBy, Address: x.own.OwnerAddress, Phone: x.c.ContactPhone, Property: x.c.PropertyName, Place: x.c.PropertyAddress}

	lack := func(href, who string, fields ...any) {
		var names []string
		for i := 0; i < len(fields); i += 2 {
			if fields[i].(bool) {
				names = append(names, fields[i+1].(string))
			}
		}
		if len(names) > 0 {
			x.missing = append(x.missing, MissingPart{who + " chưa có " + strings.Join(names, ", "), href})
		}
	}
	lack("/manage/settings?tab=contract", "Bên cho thuê", x.owner.Name == "", "họ tên", x.owner.IDNumber == "", "số CCCD", x.owner.IssuedOn == nil, "ngày cấp", x.owner.IssuedBy == "", "nơi cấp", x.owner.Address == "", "địa chỉ")
	lack("/manage/settings", "Cấu hình", x.owner.Phone == "", "số điện thoại", x.owner.Place == "", "địa chỉ tòa nhà", everyone && x.c.ElectricUnitPrice == nil, "giá điện", everyone && x.c.WaterUnitPrice == nil, "giá nước")

	ids := []int64{x.b.PrimaryGuestID}
	for _, g := range guests {
		if everyone && g.GuestID != x.b.PrimaryGuestID && g.LeftAt == nil {
			ids = append(ids, g.GuestID)
		}
	}
	for i, id := range ids {
		g, err := s.q.GetGuest(ctx, id)
		if err != nil {
			return nil, err
		}
		number, err := s.unseal(g.IDNumberEnc, idContext)
		if err != nil {
			return nil, err
		}
		x.people = append(x.people, papers.Person{Name: g.FullName, Born: g.DateOfBirth, Nation: nation(g.Nationality), IDLabel: idLabels[g.IDType], IDNumber: number, IssuedOn: g.IDIssuedOn, IssuedBy: g.IDIssuedBy, Expiry: g.IDExpiry, Address: g.PermanentAddress, Phone: g.Phone, Mail: g.Email})
		main := i == 0 // người ở cùng chỉ in tên, quốc tịch và số giấy tờ
		lack(fmt.Sprintf("/manage/guests/%d", id), g.FullName, number == "", "số giấy tờ", main && g.DateOfBirth == nil, "ngày sinh", main && g.IDIssuedOn == nil, "ngày cấp", main && g.IDIssuedBy == "", "nơi cấp", main && g.PermanentAddress == "", "địa chỉ thường trú")
	}
	return x, nil
}

func (s *Service) Contract(ctx context.Context, _ *Actor, in PaperQuery) (*PaperView, error) {
	x, err := s.paperParts(ctx, in.ID, true)
	if err != nil {
		return nil, err
	}
	b, sign := x.b, cmp.Or(in.Sign, day.Today())
	room, e1 := s.q.GetRoom(ctx, b.RoomID)
	fees, e2 := s.q.ListFees(ctx, b.ID)
	readings, e3 := s.q.ListReadings(ctx, b.ID)
	renewals, e4 := s.q.ListRenewals(ctx, b.ID)
	site, e5 := s.q.GetSite(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5); err != nil {
		return nil, err
	}
	c := papers.Contract{Code: b.Code, Sign: sign, NoticeDays: x.cfg.days("contract.notice_days"), RefundDays: x.cfg.days("contract.refund_days"), DueDay: x.cfg.days("contract.due_day"), Owner: x.owner, Tenant: x.people[0], Others: x.people[1:],
		Room: room.RoomNumber, RoomType: room.RoomType, Floor: room.Floor, AreaM2: room.AreaM2, MaxGuests: room.MaxGuests, From: b.CheckIn, To: b.CheckOut, CheckInTime: x.c.CheckInTime, CheckOutTime: x.c.CheckOutTime,
		Price: *b.MonthlyPrice, Deposit: b.DepositRequired, Electric: x.c.ElectricUnitPrice, Water: x.c.WaterUnitPrice, RulesVi: site.HouseRulesVi, RulesEn: site.HouseRulesEn, TermsVi: x.own.TermsVi, TermsEn: x.own.TermsEn}
	// Đã gia hạn thì hợp đồng gốc vẫn in theo thỏa thuận ban đầu; phần thay đổi nằm trong phụ lục.
	for _, r := range renewals {
		if r.CancelledAt == nil {
			c.To, c.Price, c.Deposit = r.OldCheckOut, r.OldPrice, r.OldDeposit
		}
	}
	for _, t := range x.c.OddMonthTiers {
		c.Tiers = append(c.Tiers, papers.Tier{MaxNights: t.MaxNights, Percent: t.Percent})
	}
	for _, f := range fees {
		c.Fees = append(c.Fees, papers.Fee{Name: f.Name, Amount: f.Amount, Quantity: int64(f.Quantity)})
	}
	if x.c.BankBin != "" {
		c.Bank = &papers.Bank{Name: x.c.Banks[x.c.BankBin], Account: x.c.BankAccountNo, Holder: x.c.BankAccountName}
	}
	for _, r := range readings {
		if r.Kind == "MOVE_IN" && c.StartElectric == nil {
			c.StartElectric, c.StartWater = &r.Electric, &r.Water
		}
	}
	return &PaperView{Paper: c.Paper(), BookingID: b.ID, Code: b.Code, Sign: sign, Missing: x.missing}, nil
}

func (s *Service) Addendum(ctx context.Context, _ *Actor, in PaperQuery) (*PaperView, error) {
	r, err := s.q.GetRenewal(ctx, in.ID)
	if err != nil {
		return nil, err
	}
	x, err := s.paperParts(ctx, r.BookingID, false)
	if err != nil {
		return nil, err
	}
	// Luôn dựng lại từ số liệu chốt lúc lập, nên đổi giá sau này không làm đổi bản in cũ.
	a := papers.Addendum{Code: x.b.Code, Number: r.Number, Sign: r.SignDate, Owner: x.owner, Tenant: x.people[0], Room: r.RoomNumber, CheckOutTime: x.c.CheckOutTime, From: x.b.CheckIn, OldTo: r.OldCheckOut, NewTo: r.NewCheckOut,
		OldPrice: r.OldPrice, NewPrice: r.NewPrice, PriceFrom: r.PriceFrom, OldDeposit: r.OldDeposit, NewDeposit: r.NewDeposit}
	return &PaperView{Paper: a.Paper(), BookingID: x.b.ID, Code: x.b.Code, Sign: r.SignDate, Cancelled: r.CancelledAt != nil, Missing: x.missing}, nil
}

func (s *Service) ExportContract(ctx context.Context, actor *Actor, in PaperQuery) ([]byte, error) {
	return s.exportPaper(ctx, actor, in, s.Contract, "hợp đồng")
}

func (s *Service) ExportAddendum(ctx context.Context, actor *Actor, in PaperQuery) ([]byte, error) {
	return s.exportPaper(ctx, actor, in, s.Addendum, "phụ lục")
}

func (s *Service) exportPaper(ctx context.Context, actor *Actor, in PaperQuery, draft func(context.Context, *Actor, PaperQuery) (*PaperView, error), name string) ([]byte, error) {
	p, err := draft(ctx, actor, in)
	if err != nil {
		return nil, err
	}
	data, err := p.Docx()
	if err != nil {
		return nil, err
	}
	return data, s.write(ctx, actor, func(*repo.Queries) (Log, error) {
		return Log{Action: "EXPORT", Entity: "bookings", EntityID: p.BookingID, Summary: "Tải file Word " + name + " " + p.Number}, nil
	})
}

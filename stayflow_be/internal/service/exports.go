package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/xuri/excelize/v2"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Quá số dòng này thì báo lỗi thay vì cắt bớt: file thiếu dòng mà tổng tiền vẫn trông hợp lý là nguy hiểm nhất.
const (
	maxExportRows  = 20_000
	maxExportItems = 60_000
)

func tooMany[T any](rows []T, limit int) error {
	if len(rows) > limit {
		return apperr.Bad("Có hơn " + strings.TrimSuffix(vnd(int64(limit)), " ₫") + " dòng, quá lớn cho một file. Hãy lọc bớt hoặc chọn khoảng ngày ngắn hơn rồi xuất lại.")
	}
	return nil
}

var (
	genderVN    = map[string]string{"MALE": "Nam", "FEMALE": "Nữ", "OTHER": "Khác"}
	idTypeVN    = map[string]string{"CCCD": "Căn cước / CCCD", "PASSPORT": "Hộ chiếu", "OTHER": "Giấy tờ khác"}
	stayTypeVN  = map[string]string{"SHORT_TERM": "Theo đêm", "LONG_TERM": "Theo tháng"}
	itemTypeVN  = map[string]string{"ROOM": "Tiền phòng", "ELECTRIC": "Điện", "WATER": "Nước", "SERVICE": "Dịch vụ", "EXTRA": "Phát sinh", "DAMAGE": "Hư hỏng", "DISCOUNT": "Giảm giá"}
	bookingTags = map[string]tag{"CONFIRMED": {"Chờ nhận phòng", "dirty"}, "CHECKED_IN": {"Đang ở", "occupied"}, "CHECKED_OUT": {"Đã trả phòng", "neutral"}, "CANCELLED": {"Đã hủy", "maintenance"}, "NO_SHOW": {"Không tới", "maintenance"}}
	invoiceTags = map[string]tag{"UNPAID": {"Chưa thu", "maintenance"}, "PARTIAL": {"Thu một phần", "dirty"}, "PAID": {"Đã thu đủ", "ready"}, "VOID": {"Đã hủy", "neutral"}}
	stockTags   = map[string]tag{"IN": {"Nhập kho", "ready"}, "OUT": {"Xuất dùng", "dirty"}, "SALE": {"Bán cho khách", "occupied"}, "ADJUST": {"Kiểm kho", "neutral"}}
)

// colorTone nối màu trong danh mục với bảng màu của file Excel.
var colorTone = map[string]string{"green": "ready", "teal": "ready", "blue": "occupied", "violet": "occupied", "amber": "dirty", "red": "maintenance"}

// tag là tình trạng hiện ra cho người đọc: phòng trống thì ưu tiên tình trạng nhân viên đặt.
func (r RoomView) tag(states []repo.Lookup) tag {
	code := r.State
	if r.Reserved {
		code = "RESERVED"
	}
	for _, l := range states {
		if l.Code == code && l.IsSystem {
			if r.Reserved { // giữ cả tình trạng dọn dẹp, vì còn phải dọn trước khi khách tới
				r.Reserved = false
				if r.State == "DIRTY" || r.Status != nil {
					l.NameVi += ", " + r.tag(states).text
				}
			} else if r.Status != nil && r.empty() {
				l = *r.Status
			}
			tone := colorTone[l.Color]
			if tone == "" {
				tone = "neutral"
			}
			return tag{l.NameVi, tone}
		}
	}
	if r.Reserved { // danh mục khôi phục từ bản sao lưu cũ chưa có mục này
		r.Reserved = false
		return tag{"Đã đặt trước, " + r.tag(states).text, "occupied"}
	}
	return tag{r.State, "neutral"}
}

// bookingTabs là tên các tab ở màn Đặt phòng gộp từ nhiều trạng thái.
var bookingTabs = map[string]string{"ARRIVING": "Chờ nhận phòng tới hôm nay", "UPCOMING": "Sắp đến", "ENDED": "Lịch sử"}

// describe ghép điều kiện lọc thành dòng phụ đề, để người nhận file biết file gồm những gì.
func describe(parts ...string) string {
	return strings.Join(slices.DeleteFunc(parts, func(s string) bool { return s == "" }), "  •  ")
}

func searched(text string) string {
	if text = strings.TrimSpace(text); text != "" {
		return "Tìm: “" + text + "”"
	}
	return ""
}

func count(n int, what string) string {
	return strings.TrimSuffix(vnd(int64(n)), " ₫") + " " + what
}

func text(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// ───────────── Khách lưu trú ─────────────

// ExportDeclarations xuất danh sách khách chưa khai báo (from rỗng) hoặc sổ khách lưu trú theo ngày.
func (s *Service) ExportDeclarations(ctx context.Context, actor *Actor, from, to day.Day) ([]byte, error) {
	what := "Danh sách khách CHƯA khai báo"
	var rows []repo.ListDeclarationsRow
	var err error
	if from == "" {
		first, last, _ := Range{}.times()
		rows, err = s.q.ListDeclarations(ctx, repo.ListDeclarationsParams{FromAt: first, ToAt: last, State: "PENDING", Lim: maxExportRows + 1})
	} else {
		what = "Sổ khách lưu trú, từ " + from.VN() + " đến " + to.VN()
		rows, err = s.guestRegister(ctx, Range{from, to})
	}
	if err != nil {
		return nil, err
	}
	if err := tooMany(rows, maxExportRows); err != nil {
		return nil, err
	}
	notes := func(form string) []string {
		return []string{"Người thông báo: " + actor.FullName + ". Các cột theo " + form + ". File này để đối chiếu và lưu. Muốn tải lên tbltkbtt.bocongan.gov.vn thì dùng nút File cho cổng ở màn Khai báo lưu trú."}
	}
	sign := []string{"Người thông báo", "Chủ cơ sở lưu trú"}
	vn := sheet{name: "Khách Việt Nam", title: "THÔNG BÁO LƯU TRÚ – CÔNG DÂN VIỆT NAM", notes: notes("mẫu CT14, Thông tư 116/2026/TT-BCA"), sign: sign, cols: []column{{name: "STT", width: 6, center: true}, {name: "Họ và tên", width: 25}, {name: "Ngày sinh", width: 12}, {name: "Giới tính", width: 9, center: true},
		{name: "Loại giấy tờ", width: 16}, {name: "Số định danh / số giấy tờ", width: 16, center: true}, {name: "Số điện thoại", width: 14, center: true}, {name: "Số phòng", width: 9, center: true}, {name: "Thời gian đến", width: 17}, {name: "Dự kiến đi", width: 12}, {name: "Lý do lưu trú", width: 14},
		{name: "Khai báo", width: 15}, {name: "Đã khai báo lúc", width: 17}, {name: "Ghi chú", width: 24}}}
	const permit, entry = "THỊ THỰC, MIỄN THỊ THỰC HOẶC THẺ TẠM TRÚ", "NHẬP CẢNH GẦN NHẤT"
	foreign := sheet{name: "Khách nước ngoài", title: "KHAI BÁO TẠM TRÚ – NGƯỜI NƯỚC NGOÀI", notes: notes("mẫu NA17, Thông tư 70/2026/TT-BCA"), sign: sign, cols: []column{{name: "STT", width: 6, center: true}, {name: "Họ và tên", width: 25}, {name: "Giới tính", width: 9, center: true}, {name: "Ngày sinh", width: 12}, {name: "Quốc tịch", width: 10, center: true},
		{name: "Loại giấy tờ", width: 14}, {name: "Số hộ chiếu / giấy tờ đi lại quốc tế", width: 19, center: true}, {name: "Loại", width: 16, group: permit}, {name: "Số", width: 14, center: true, group: permit}, {name: "Ngày cấp", width: 12, group: permit}, {name: "Cơ quan cấp", width: 18, group: permit}, {name: "Thời hạn", width: 12, group: permit},
		{name: "Ngày", width: 12, group: entry}, {name: "Cửa khẩu", width: 16, group: entry}, {name: "Mục đích nhập cảnh", width: 14}, {name: "Số phòng", width: 9, center: true}, {name: "Tạm trú từ", width: 17}, {name: "Đến ngày", width: 12},
		{name: "Khai báo", width: 15}, {name: "Đã khai báo lúc", width: 17}, {name: "Ghi chú", width: 24}}}
	for _, r := range rows {
		g := r.Guest
		number, e1 := s.unseal(g.IDNumberEnc, idContext)
		visa, e2 := s.unseal(g.VisaNumberEnc, visaContext)
		if err := errors.Join(e1, e2); err != nil {
			return nil, err
		}
		var note any = ""
		if missing := missingFields(g); len(missing) > 0 {
			note = tag{"THIẾU: " + strings.Join(missing, ", "), "maintenance"}
		} else if r.DeclarationRef != "" {
			note = "Mã xác nhận: " + r.DeclarationRef
		}
		state := tag{"Chưa khai báo", "dirty"}
		if r.DeclaredAt != nil {
			state = tag{"Đã khai báo", "ready"}
		}
		if g.Nationality == "VN" {
			vn.rows = append(vn.rows, []any{len(vn.rows) + 1, g.FullName, g.DateOfBirth, genderVN[g.Gender], idTypeVN[g.IDType], number, g.Phone,
				r.RoomNumber, r.ArrivedAt, r.CheckOut, r.StayPurpose, state, r.DeclaredAt, note})
		} else {
			foreign.rows = append(foreign.rows, []any{len(foreign.rows) + 1, g.FullName, genderVN[g.Gender], g.DateOfBirth, g.Nationality, idTypeVN[g.IDType], number,
				g.ResidencePermitType, visa, g.VisaIssuedOn, g.VisaIssuedBy, g.ResidencePermitExpiry, g.EntryDate, g.EntryGate, r.StayPurpose, r.RoomNumber, r.ArrivedAt, r.CheckOut, state, r.DeclaredAt, note})
		}
	}
	vn.subtitle = describe(what, count(len(vn.rows), "khách"))
	foreign.subtitle = describe(what, count(len(foreign.rows), "khách"))
	b, err := s.newBook(ctx, actor)
	if err != nil {
		return nil, err
	}
	b.table(vn)
	b.table(foreign)
	return s.loggedExport(ctx, actor, b, "booking_guests", fmt.Sprintf("Xuất Excel %d khách: %s", len(rows), what))
}

// loggedExport: file chứa số giấy tờ của nhiều người nên mỗi lần xuất đều để lại dấu vết.
func (s *Service) loggedExport(ctx context.Context, actor *Actor, b *book, entity, summary string) ([]byte, error) {
	data, err := b.bytes()
	if err != nil {
		return nil, err
	}
	return data, s.write(ctx, actor, func(*repo.Queries) (Log, error) { return Log{Action: "EXPORT", Entity: entity, Summary: summary}, nil })
}

type SearchFilter struct {
	Search string `form:"search" binding:"max=60"`
}

// ExportGuests có đủ giấy tờ và SĐT. Kiểm tra quyền ở đây nữa để không nơi nào gọi nhầm được.
func (s *Service) ExportGuests(ctx context.Context, actor *Actor, f SearchFilter) ([]byte, error) {
	if !actor.Can("guests:sensitive") || !actor.Can("guests:declare") {
		return nil, apperr.Forbidden
	}
	rows, err := s.q.SearchGuests(ctx, repo.SearchGuestsParams{Search: strings.TrimSpace(f.Search), Sensitive: true, IDHash: s.pii.Index(normalizeID(f.Search)), Lim: maxExportRows + 1})
	if err = errors.Join(err, tooMany(rows, maxExportRows)); err != nil {
		return nil, err
	}
	t := sheet{name: "Hồ sơ khách", title: "DANH SÁCH KHÁCH LƯU TRÚ", subtitle: describe(count(len(rows), "khách"), searched(f.Search)),
		notes: []string{"File có thông tin cá nhân. Chỉ gửi cho người có trách nhiệm và xóa khi dùng xong."},
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Họ và tên", width: 25}, {name: "Giới tính", width: 9, center: true}, {name: "Ngày sinh", width: 12}, {name: "Quốc tịch", width: 10, center: true},
			{name: "Loại giấy tờ", width: 16}, {name: "Số giấy tờ", width: 16, center: true}, {name: "Ngày cấp", width: 12}, {name: "Nơi cấp", width: 22}, {name: "Giấy tờ hết hạn", width: 12}, {name: "Địa chỉ thường trú", width: 30}, {name: "Loại thị thực / thẻ tạm trú", width: 16}, {name: "Hạn tạm trú", width: 12}, {name: "Số điện thoại", width: 14, center: true},
			{name: "Email", width: 25}, {name: "Biển số xe", width: 13, center: true}, {name: "Số lần ở", width: 9, center: true}, {name: "Ghi chú", width: 26}}}
	for i, g := range rows {
		number, err := s.unseal(g.IDNumberEnc, idContext)
		if err != nil {
			return nil, err
		}
		t.rows = append(t.rows, []any{i + 1, g.FullName, genderVN[g.Gender], g.DateOfBirth, g.Nationality, idTypeVN[g.IDType], number, g.IDIssuedOn, g.IDIssuedBy, g.IDExpiry, g.PermanentAddress, g.ResidencePermitType, g.ResidencePermitExpiry, g.Phone,
			g.Email, g.LicensePlate, g.StayCount, g.Notes})
	}
	b, err := s.newBook(ctx, actor)
	if err != nil {
		return nil, err
	}
	b.table(t)
	// Không ghi chữ đã tìm vào nhật ký vì có thể là số giấy tờ hoặc SĐT.
	return s.loggedExport(ctx, actor, b, "guests", fmt.Sprintf("Xuất Excel hồ sơ %d khách", len(rows)))
}

// ───────────── Đặt phòng và phòng ─────────────

func (s *Service) ExportBookings(ctx context.Context, actor *Actor, f BookingFilter) ([]byte, error) {
	sources, _, err := s.lookupNames(ctx, "SOURCE")
	if err != nil {
		return nil, err
	}
	p, err := f.params(actor)
	if err != nil {
		return nil, err
	}
	p.Lim = maxExportRows + 1
	rows, err := s.q.ListBookings(ctx, p)
	if err = errors.Join(err, tooMany(rows, maxExportRows)); err != nil {
		return nil, err
	}
	money, private := actor.Can("invoices:view"), actor.Can("guests:sensitive")
	t := sheet{name: "Đặt phòng", title: "DANH SÁCH ĐẶT PHÒNG", subtitle: describe(count(len(rows), "đặt phòng"), cmp.Or(bookingTabs[f.Status], bookingTags[f.Status].text), stayTypeVN[f.Type], f.period(), searched(f.Search)),
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Mã", width: 12, center: true}, {name: "Khách chính", width: 25}, {name: "Quốc tịch", width: 10, center: true}, {name: "Phòng", width: 9, center: true},
			{name: "Loại", width: 12, center: true}, {name: "Kênh", width: 13, center: true}, {name: "Nhận phòng", width: 12}, {name: "Trả phòng", width: 12}, {name: "Số đêm", width: 9, center: true},
			{name: "Trạng thái", width: 17}, {name: "Giá thuê tháng", width: 15, fmt: fmtMoney}, {name: "Mục đích", width: 13}, {name: "Mã đoàn", width: 12, center: true}}}
	if money {
		t.cols = append(t.cols, column{name: "Tổng tiền", width: 15, fmt: fmtMoney, sum: true}, column{name: "Đã trả", width: 15, fmt: fmtMoney, sum: true}, column{name: "Còn nợ", width: 15, fmt: fmtMoney, sum: true})
	}
	if private { // ghi chú tự do hay có SĐT của khách
		t.cols = append(t.cols, column{name: "Mã trên kênh", width: 18}, column{name: "Ghi chú", width: 26})
	}
	for i, r := range rows {
		var monthly any
		if r.MonthlyPrice != nil {
			monthly = *r.MonthlyPrice
		}
		row := []any{i + 1, r.Code, r.GuestName, r.Nationality, r.RoomNumber, stayTypeVN[r.Type], sources[r.Source], r.CheckIn, r.CheckOut, day.Between(r.CheckIn, r.CheckOut), bookingTags[r.Status], monthly, r.StayPurpose, r.GroupCode}
		if money {
			row = append(row, r.Billed, r.Paid, r.Debt)
		}
		if private {
			row = append(row, r.ExternalID, r.Notes)
		}
		t.rows = append(t.rows, row)
	}
	return s.exportTables(ctx, actor, t)
}

func (s *Service) exportTables(ctx context.Context, actor *Actor, sheets ...sheet) ([]byte, error) {
	b, err := s.newBook(ctx, actor)
	if err != nil {
		return nil, err
	}
	for _, t := range sheets {
		b.table(t)
	}
	return b.bytes()
}

func (s *Service) ExportRooms(ctx context.Context, actor *Actor) ([]byte, error) {
	today := day.Today()
	rooms, e1 := s.ListRooms(ctx, actor)
	rates, e2 := s.q.ListRates(ctx, repo.ListRatesParams{FromDate: today, ToDate: today.AddMonths(12)})
	_, states, e3 := s.lookupNames(ctx, "ROOM_STATUS")
	if err := errors.Join(e1, e2, e3); err != nil {
		return nil, err
	}
	t := sheet{name: "Phòng và giá", title: "DANH SÁCH PHÒNG VÀ BẢNG GIÁ", subtitle: describe(count(len(rooms), "phòng"), "Trạng thái lúc xuất file"), cols: []column{{name: "Phòng", width: 10, center: true}, {name: "Tầng", width: 8, center: true}, {name: "Loại phòng", width: 18},
		{name: "Diện tích (m²)", width: 11, center: true}, {name: "Số khách tối đa", width: 11, center: true}, {name: "Trạng thái", width: 16},
		{name: "Ngày thường", width: 15, fmt: fmtMoney, group: "GIÁ MỖI ĐÊM"}, {name: "Cuối tuần", width: 15, fmt: fmtMoney, group: "GIÁ MỖI ĐÊM"}, {name: "Giá mỗi tháng", width: 16, fmt: fmtMoney}, {name: "Ghi chú", width: 28}}}
	names := map[int64]string{}
	for _, r := range rooms {
		names[r.ID] = r.RoomNumber
		t.rows = append(t.rows, []any{r.RoomNumber, r.Floor, r.RoomType, r.AreaM2, r.MaxGuests, r.tag(states), r.DailyPrice, r.WeekendPrice, r.MonthlyPrice, r.Notes})
	}
	special := sheet{name: "Giá ngày lễ", title: "GIÁ RIÊNG THEO NGÀY", subtitle: "Từ " + today.VN() + " đến " + today.AddMonths(12).Add(-1).VN(),
		cols: []column{{name: "Đêm", width: 16}, {name: "Phòng", width: 12, center: true}, {name: "Dịp", width: 30}, {name: "Giá mỗi đêm", width: 18, fmt: fmtMoney}}}
	for _, r := range rates {
		special.rows = append(special.rows, []any{r.Date, names[r.RoomID], r.Label, r.Price})
	}
	return s.exportTables(ctx, actor, t, special)
}

// ───────────── Hóa đơn, điện nước ─────────────

func (s *Service) ExportInvoices(ctx context.Context, actor *Actor, f InvoiceFilter) ([]byte, error) {
	today := day.Today()
	from, to, err := f.times()
	if err != nil {
		return nil, err
	}
	rows, err := s.q.ListInvoices(ctx, repo.ListInvoicesParams{Status: f.Status, Search: f.Search, Today: today, FromAt: from, ToAt: to, Lim: maxExportRows + 1})
	if err = errors.Join(err, tooMany(rows, maxExportRows)); err != nil {
		return nil, err
	}
	ids, byID := make([]int64, len(rows)), map[int64]repo.ListInvoicesRow{}
	for i, r := range rows {
		ids[i], byID[r.ID] = r.ID, r
	}
	items, err := s.q.ExportInvoiceItems(ctx, repo.ExportInvoiceItemsParams{InvoiceIds: ids, Lim: maxExportItems + 1})
	if err = errors.Join(err, tooMany(items, maxExportItems)); err != nil {
		return nil, err
	}
	state := invoiceTags[f.Status].text
	switch f.Status {
	case "OPEN":
		state = "Còn phải thu"
	case "OVERDUE":
		state = "Quá hạn"
	}
	subtitle := describe(f.period(), count(len(rows), "hóa đơn"), state, searched(f.Search))
	void := invoiceTags["VOID"].text
	notes := []string{"Dòng tổng không tính hóa đơn đã hủy."}
	list := sheet{name: "Hóa đơn", title: "DANH SÁCH HÓA ĐƠN", subtitle: subtitle, notes: notes, skipCol: 9, skipText: void, cols: []column{{name: "STT", width: 6, center: true}, {name: "Số hóa đơn", width: 13, center: true}, {name: "Nội dung", width: 30}, {name: "Khách", width: 24}, {name: "Phòng", width: 9, center: true},
		{name: "Từ ngày", width: 12}, {name: "Đến ngày", width: 12}, {name: "Hạn trả", width: 12}, {name: "Quá hạn (ngày)", width: 10, center: true}, {name: "Trạng thái", width: 15},
		{name: "Tổng tiền", width: 16, fmt: fmtMoney, sum: true}, {name: "Trong đó thuế", width: 15, fmt: fmtMoney, sum: true}, {name: "Đã thu", width: 16, fmt: fmtMoney, sum: true}, {name: "Còn phải thu", width: 16, fmt: fmtMoney, sum: true}, {name: "Lý do hủy", width: 20}}}
	for i, r := range rows {
		var late any
		left := int64(0)
		if r.Status == "UNPAID" || r.Status == "PARTIAL" {
			left = r.Total - r.Paid
			if r.DueDate < today {
				late = day.Between(r.DueDate, today)
			}
		}
		list.rows = append(list.rows, []any{i + 1, r.Number, r.Title, r.GuestName, r.RoomNumber, r.PeriodStart, r.PeriodEnd, r.DueDate, late, invoiceTags[r.Status], r.Total, r.TaxTotal, r.Paid, left, r.VoidReason})
	}
	detail := sheet{name: "Chi tiết", title: "CHI TIẾT CÁC KHOẢN TRONG HÓA ĐƠN", subtitle: subtitle, notes: notes, skipCol: 3, skipText: void, cols: []column{{name: "Số hóa đơn", width: 13, center: true}, {name: "Phòng", width: 9, center: true}, {name: "Khách", width: 24}, {name: "Trạng thái", width: 15},
		{name: "Loại khoản", width: 13}, {name: "Diễn giải", width: 42}, {name: "Số cũ", width: 11, fmt: fmtDecimal, group: "CHỈ SỐ"}, {name: "Số mới", width: 11, fmt: fmtDecimal, group: "CHỈ SỐ"}, {name: "Số lượng", width: 11, fmt: fmtDecimal},
		{name: "Đơn giá", width: 15, fmt: fmtMoney}, {name: "Thành tiền", width: 16, fmt: fmtMoney, sum: true}, {name: "Thuế suất (%)", width: 11, fmt: fmtDecimal}}}
	for _, it := range items {
		r := byID[it.InvoiceID]
		detail.rows = append(detail.rows, []any{r.Number, r.RoomNumber, r.GuestName, invoiceTags[r.Status], itemTypeVN[it.Type], it.Description, number(it.OldReading), number(it.NewReading), it.Quantity, it.UnitPrice, it.Amount, it.TaxRate})
	}
	return s.exportTables(ctx, actor, list, detail)
}

func number(p *float64) any {
	if p == nil {
		return nil
	}
	return *p
}

// meterUse là phần điện hoặc nước của một phiếu. Thay đồng hồ giữa kỳ sinh nhiều dòng: lấy số đầu, số cuối và cộng lượng dùng.
type meterUse struct {
	from, to, price any
	used            float64
	amount          int64
	count           int
}

func (m *meterUse) add(r repo.MonthlyUtilitiesRow) {
	if m.count == 0 {
		m.from = number(r.OldReading)
	}
	m.count++
	m.to = number(r.NewReading)
	if r.OldReading != nil { // dòng không có chỉ số thì số lượng không phải kWh hay m³
		m.price, m.used = *r.UnitPrice, m.used+*r.Quantity
	}
	m.amount += *r.Amount
}

func (m meterUse) cells() []any {
	if m.count == 0 {
		return []any{m.from, nil, nil, nil, nil}
	}
	if m.price == nil {
		return []any{nil, nil, nil, nil, m.amount}
	}
	return []any{m.from, m.to, m.used, m.price, m.amount}
}

func (s *Service) ExportMonthly(ctx context.Context, actor *Actor, month day.Day) ([]byte, error) {
	month = month.MonthStart()
	lines, e1 := s.q.MonthlyUtilities(ctx, month)
	open, e2 := s.monthlyRows(ctx, s.q, month)
	if err := errors.Join(e1, e2); err != nil {
		return nil, err
	}
	type line struct {
		repo.MonthlyUtilitiesRow
		electric, water meterUse
		state           tag
	}
	var rows []line
	for _, l := range lines {
		if n := len(rows); n == 0 || rows[n-1].ID != l.ID {
			rows = append(rows, line{MonthlyUtilitiesRow: l, state: invoiceTags[l.Status]})
		}
		last := &rows[len(rows)-1]
		switch text(l.Type) {
		case "ELECTRIC":
			last.electric.add(l)
		case "WATER":
			last.water.add(l)
		}
	}
	for _, m := range open {
		if m.Billed {
			continue
		}
		row := line{MonthlyUtilitiesRow: repo.MonthlyUtilitiesRow{RoomNumber: m.RoomNumber, GuestName: m.GuestName}, state: tag{"Chưa lập phiếu", "neutral"}}
		if m.LastDate != "" {
			row.electric.from, row.water.from = m.LastElectric, m.LastWater
		}
		rows = append(rows, row)
	}
	slices.SortStableFunc(rows, func(a, b line) int { return strings.Compare(a.RoomNumber, b.RoomNumber) })
	const electric, water = "ĐIỆN (kWh)", "NƯỚC (m³)"
	meter := func(group string) []column {
		return []column{{name: "Số cũ", width: 11, fmt: fmtDecimal, group: group}, {name: "Số mới", width: 11, fmt: fmtDecimal, group: group}, {name: "Đã dùng", width: 10, fmt: fmtDecimal, group: group, sum: true},
			{name: "Đơn giá", width: 12, fmt: fmtMoney, group: group}, {name: "Thành tiền", width: 15, fmt: fmtMoney, group: group, sum: true}}
	}
	t := sheet{name: "Điện nước", title: "BẢNG CHỐT ĐIỆN NƯỚC THÁNG " + month.VN()[3:], subtitle: count(len(rows), "phòng thuê theo tháng"), sign: []string{"Người ghi số", "Người kiểm tra"},
		notes: []string{"Tổng phiếu gồm cả tiền phòng và các khoản khác. Phòng chưa lập phiếu chỉ có số cũ, để trống chỗ ghi số mới khi đi đọc đồng hồ."},
		cols:  []column{{name: "Phòng", width: 9, center: true}, {name: "Khách", width: 24}, {name: "Số phiếu", width: 12, center: true}}}
	t.cols = append(append(t.cols, meter(electric)...), meter(water)...)
	t.cols = append(t.cols, column{name: "Tổng phiếu", width: 16, fmt: fmtMoney, sum: true}, column{name: "Trạng thái", width: 16})
	for _, r := range rows {
		row := append([]any{r.RoomNumber, r.GuestName, r.Number}, r.electric.cells()...)
		row = append(row, r.water.cells()...)
		if r.Number == "" {
			row = append(row, nil)
		} else {
			row = append(row, r.Total)
		}
		t.rows = append(t.rows, append(row, r.state))
	}
	return s.exportTables(ctx, actor, t)
}

// ───────────── Chi phí, kho ─────────────

func (s *Service) ExportExpenses(ctx context.Context, actor *Actor, from, to day.Day, category, search string) ([]byte, error) {
	if to < from {
		return nil, apperr.Field("to", "Ngày cuối phải từ ngày đầu trở đi.")
	}
	rows, err := s.q.ListExpenses(ctx, repo.ListExpensesParams{FromDate: from, ToDate: to.Add(1), Category: category, Search: search, Lim: maxExportRows + 1})
	if err = errors.Join(err, tooMany(rows, maxExportRows)); err != nil {
		return nil, err
	}
	names, kinds, err := s.lookupNames(ctx, "EXPENSE")
	if err != nil {
		return nil, err
	}
	sums, counts, total := map[string]int64{}, map[string]int{}, int64(0)
	period := "Từ " + from.VN() + " đến " + to.VN()
	book := sheet{name: "Sổ chi", title: "SỔ CHI PHÍ", subtitle: describe(period, names[category], count(len(rows), "khoản")), sign: []string{"Người lập", "Người duyệt"},
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Ngày", width: 13}, {name: "Loại chi", width: 20}, {name: "Phòng", width: 14, center: true}, {name: "Nội dung", width: 44}, {name: "Số tiền", width: 18, fmt: fmtMoney, sum: true}}}
	for i, e := range slices.Backward(rows) { // sổ ghi theo thứ tự thời gian
		room := "Cả tòa nhà"
		if e.RoomNumber != nil {
			room = *e.RoomNumber
		}
		book.rows = append(book.rows, []any{len(rows) - i, e.Date, names[e.Category], room, e.Description, e.Amount})
		sums[e.Category] += e.Amount
		counts[e.Category]++
		total += e.Amount
	}
	group := sheet{name: "Theo loại", title: "CHI PHÍ THEO LOẠI", subtitle: period,
		cols: []column{{name: "Loại chi", width: 30}, {name: "Số khoản", width: 14, center: true, sum: true}, {name: "Số tiền", width: 22, fmt: fmtMoney, sum: true}, {name: "Tỷ trọng", width: 14, fmt: fmtPercent, sum: true}}}
	slices.SortStableFunc(kinds, func(a, b repo.Lookup) int { return int(max(min(sums[b.Code]-sums[a.Code], 1), -1)) })
	for _, e := range kinds {
		if counts[e.Code] > 0 {
			group.rows = append(group.rows, []any{e.NameVi, counts[e.Code], sums[e.Code], float64(sums[e.Code]) / float64(total)})
		}
	}
	return s.exportTables(ctx, actor, book, group)
}

func (s *Service) ExportInventory(ctx context.Context, actor *Actor, in StockQuery) ([]byte, error) {
	products, e1 := s.q.ListProducts(ctx)
	past, e2 := s.stockBook(ctx, in)
	if err := errors.Join(e1, e2); err != nil {
		return nil, err
	}
	stock := sheet{name: "Tồn kho", title: "BÁO CÁO TỒN KHO", subtitle: describe("Đến ngày "+day.Today().VN(), count(len(products), "sản phẩm")), sign: []string{"Người kiểm kho", "Người duyệt"},
		notes: []string{"Giá trị tính theo giá bán. Hàng không bán có giá trị bằng 0."},
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Sản phẩm", width: 32}, {name: "Đơn vị", width: 11, center: true}, {name: "Tồn kho", width: 12}, {name: "Nhắc khi còn", width: 12}, {name: "Tình trạng", width: 15},
			{name: "Giá bán", width: 16, fmt: fmtMoney}, {name: "Giá trị tồn", width: 18, fmt: fmtMoney, sum: true}}}
	for i, p := range products {
		state := tag{"Đủ hàng", "ready"}
		switch {
		case !p.IsActive:
			state = tag{"Ngừng dùng", "neutral"}
		case p.Stock <= 0:
			state = tag{"Hết hàng", "maintenance"}
		case p.Stock <= int64(p.MinStock):
			state = tag{"Sắp hết", "dirty"}
		}
		stock.rows = append(stock.rows, []any{i + 1, p.Name, p.Unit, p.Stock, p.MinStock, state, p.SalePrice, p.Stock * p.SalePrice})
	}
	period := "Từ trước đến nay"
	if in.From != "" && in.To != "" {
		period = "Từ " + in.From.VN() + " đến " + in.To.VN()
	}
	sums := sheet{name: "Xuất nhập tồn", title: "BẢNG XUẤT NHẬP TỒN", subtitle: period, sign: []string{"Người kiểm kho", "Người duyệt"},
		cols: []column{{name: "STT", width: 6, center: true}, {name: "Sản phẩm", width: 30}, {name: "Đơn vị", width: 11, center: true}, {name: "Tồn đầu kỳ", width: 13}, {name: "Nhập", width: 11}, {name: "Bán", width: 11}, {name: "Xuất dùng", width: 12},
			{name: "Kiểm kho lệch", width: 15, fmt: fmtSigned}, {name: "Tồn cuối kỳ", width: 13}, {name: "Tiền nhập", width: 17, fmt: fmtMoney, sum: true}}}
	for i, p := range past.Summary {
		sums.rows = append(sums.rows, []any{i + 1, p.Name, p.Unit, p.Opening, p.StockIn, p.Sold, p.Used, p.Adjusted, p.Closing, p.Cost})
	}
	history := sheet{name: "Nhập xuất", title: "LỊCH SỬ NHẬP XUẤT KHO", subtitle: describe(period, count(len(past.Rows), "lần nhập xuất, mới nhất ở trên")),
		cols: []column{{name: "Thời điểm", width: 17}, {name: "Sản phẩm", width: 28}, {name: "Loại", width: 16}, {name: "Số lượng", width: 11, fmt: fmtSigned}, {name: "Tồn sau đó", width: 12}, {name: "Đơn vị", width: 10, center: true},
			{name: "Giá nhập", width: 15, fmt: fmtMoney}, {name: "Tiền nhập", width: 17, fmt: fmtMoney, sum: true}, {name: "Đặt phòng", width: 13, center: true}, {name: "Người làm", width: 20}, {name: "Ghi chú", width: 28}}}
	for _, m := range past.Rows {
		var cost, paid any
		if m.Type == "IN" {
			cost, paid = m.UnitCost, m.UnitCost*int64(m.Quantity)
		}
		history.rows = append(history.rows, []any{m.CreatedAt, m.ProductName, stockTags[m.Type], m.Quantity, m.Balance, m.Unit, cost, paid, text(m.BookingCode), m.UserName, m.Notes})
	}
	return s.exportTables(ctx, actor, stock, sums, history)
}

// ───────────── Báo cáo ─────────────

// Bề ngang trang tổng quan: bốn thẻ, mỗi thẻ hai cột, cách nhau một cột hẹp.
var cardWidths = []float64{14.5, 14.5, 1.5, 14.5, 14.5, 1.5, 14.5, 14.5, 1.5, 14.5, 14.5}

var revenueNote = []string{"Doanh thu tính theo tiền thực thu, theo ngày thu. Tiền cọc đang giữ không phải doanh thu."}

const (
	green, amber, blue = "17805C", "D9822B", "3F74C4" // đã kiểm tra phân biệt được với người mù màu
	inMillions         = `#,##0,,`
)

// reportPlaces cho biết các bảng số liệu nằm ở đâu, để thẻ số và biểu đồ trỏ tới. cost là cột "Tổng chi".
type reportPlaces struct {
	months, sources placed
	cost            int
}

// reportTables vẽ ba trang số liệu: theo tháng, theo phòng, theo kênh.
func (b *book) reportTables(r *Report, kinds, sourceList []repo.Lookup, period string) reportPlaces {
	notes := revenueNote
	// Loại chi đã tắt chỉ hiện khi kỳ này còn số liệu.
	kinds = slices.DeleteFunc(slices.Clone(kinds), func(l repo.Lookup) bool { return !l.IsActive && r.Total.Expenses[l.Code] == 0 })
	const income, spending = "THU", "CHI"
	months := sheet{name: "Theo tháng", title: "THU CHI THEO THÁNG", subtitle: period, notes: notes, sign: []string{"Người lập", "Chủ nhà"}, cols: []column{{name: "Tháng", width: 14, fmt: fmtMonth},
		{name: "Theo đêm", width: 15, fmt: fmtMoney, group: income, sum: true}, {name: "Theo tháng", width: 15, fmt: fmtMoney, group: income, sum: true}, {name: "Tổng thu", width: 16, fmt: fmtMoney, group: income, sum: true}}}
	for _, e := range kinds {
		months.cols = append(months.cols, column{name: e.NameVi, width: 14, fmt: fmtMoney, group: spending, sum: true})
	}
	months.cols = append(months.cols, column{name: "Tổng chi", width: 16, fmt: fmtMoney, group: spending, sum: true}, column{name: "Lợi nhuận", width: 16, fmt: fmtMoney, sum: true}, column{name: "Công suất", width: 11, fmt: fmtPercent})
	costCol := 4 + len(kinds)
	months.fixed = map[int]any{costCol + 2: r.Total.Occupancy / 100}
	for _, m := range r.Months {
		row := []any{m.Month, m.ShortTerm, m.LongTerm, m.Revenue}
		for _, e := range kinds {
			row = append(row, m.Expenses[e.Code])
		}
		months.rows = append(months.rows, append(row, m.Expense, m.Profit, m.Occupancy/100))
	}
	mp := b.table(months)

	rooms := sheet{name: "Theo phòng", title: "DOANH THU THEO PHÒNG", subtitle: period, notes: notes, fixed: map[int]any{4: r.Total.Occupancy / 100},
		cols: []column{{name: "Phòng", width: 14, center: true}, {name: "Loại phòng", width: 24}, {name: "Doanh thu", width: 20, fmt: fmtMoney, sum: true}, {name: "Số đêm có khách", width: 18, sum: true}, {name: "Công suất", width: 14, fmt: fmtPercent}}}
	for _, v := range r.Rooms {
		rooms.rows = append(rooms.rows, []any{v.RoomNumber, v.RoomType, v.Revenue, v.Nights, v.Occupancy / 100})
	}
	b.table(rooms)
	sources := sheet{name: "Theo kênh", title: "DOANH THU THEO KÊNH ĐẶT PHÒNG", subtitle: period, notes: notes,
		cols: []column{{name: "Kênh", width: 30}, {name: "Doanh thu", width: 26, fmt: fmtMoney, sum: true}, {name: "Tỷ trọng", width: 18, fmt: fmtPercent, sum: true}}}
	for _, l := range sourceList {
		code := l.Code
		if !l.IsActive && r.Sources[code] == 0 {
			continue
		}
		share := 0.0
		if r.Total.Revenue > 0 {
			share = float64(r.Sources[code]) / float64(r.Total.Revenue)
		}
		sources.rows = append(sources.rows, []any{l.NameVi, r.Sources[code], share})
	}
	slices.SortStableFunc(sources.rows, func(x, y []any) int { return cmp.Compare(y[1].(int64), x[1].(int64)) })
	return reportPlaces{mp, b.table(sources), costCol + 1}
}

// series trỏ tới một cột của bảng; nhãn lấy ở cột đầu.
func series(sheet string, p placed, col int, color string) excelize.ChartSeries {
	at := func(c int) string {
		return fmt.Sprintf("'%s'!$%s$%d:$%s$%d", sheet, colName(c), p.first, colName(c), p.last)
	}
	return excelize.ChartSeries{Name: fmt.Sprintf("'%s'!$%s$%d", sheet, colName(col), p.head), Categories: at(1), Values: at(col), Fill: solid(color)}
}

func solid(color string) excelize.Fill {
	return excelize.Fill{Type: "pattern", Pattern: 1, Color: []string{color}}
}

func (s *Service) ExportReport(ctx context.Context, actor *Actor, from, to day.Day) ([]byte, error) {
	r, err := s.Report(ctx, from, to)
	_, sourceList, e1 := s.lookupNames(ctx, "SOURCE")
	_, kinds, e2 := s.lookupNames(ctx, "EXPENSE")
	if err = errors.Join(err, e1, e2); err != nil {
		return nil, err
	}
	b, err := s.newBook(ctx, actor)
	if err != nil {
		return nil, err
	}
	period := "Từ " + r.From.VN() + " đến " + r.To.VN()
	const overview = "Tổng quan"
	b.addSheet(overview, cardWidths) // tạo trước để đứng đầu, điền số sau khi biết vị trí các bảng

	p := b.reportTables(r, kinds, sourceList, period)
	mp, costCol := p.months, p.cost-1

	row := b.letterhead(overview, "BÁO CÁO KINH DOANH", period, revenueNote, cardWidths)
	from1 := func(col int) string { return fmt.Sprintf("'Theo tháng'!%s%d", colName(col), mp.total) }
	b.kpis(overview, row, []kpi{{"TỔNG THU", from1(4), r.Total.Revenue, fmtMoney, "Tiền thực thu trong kỳ"}, {"TỔNG CHI", from1(costCol + 1), r.Total.Expense, fmtMoney, "Mọi khoản đã ghi sổ chi"},
		{"LỢI NHUẬN", from1(costCol + 2), r.Total.Profit, fmtMoney, "Tổng thu trừ tổng chi"}, {"CÔNG SUẤT", from1(costCol + 3), r.Total.Occupancy / 100, fmtPercent, "Đêm có khách / đêm bán được"}}, true)
	b.kpis(overview, row+4, []kpi{{fmt.Sprintf("TÍNH THUẾ %d, THEO ĐÊM", r.Tax.Year), "", r.Tax.ShortTerm, fmtMoney, "Tính khi khách trả phòng"}, {fmt.Sprintf("TÍNH THUẾ %d, THEO THÁNG", r.Tax.Year), "", r.Tax.LongTerm, fmtMoney, "Tính theo phiếu tháng đã lập"},
		{"CỌC ĐANG GIỮ", "", r.DepositHeld, fmtMoney, "Không phải doanh thu"}, {"CÒN PHẢI THU", "", r.Receivable, fmtMoney, "Khách chưa trả đến hôm nay"}}, false)
	for i := row + 8; i < row+44; i++ {
		b.height(overview, i, 15)
	}
	const months = "Theo tháng"
	b.chart(overview, chart{1, row + 8, 950, 305, "Thu và chi theo tháng (triệu đồng)", excelize.Col, inMillions, fmtMonth, 0}, series(months, mp, 4, green), series(months, mp, p.cost, amber))
	b.chart(overview, chart{1, row + 26, 456, 290, "Doanh thu theo loại thuê (triệu đồng)", excelize.ColStacked, inMillions, fmtMonth, 0}, series(months, mp, 2, green), series(months, mp, 3, blue))
	b.chart(overview, chart{7, row + 26, 456, 290, "Công suất phòng", excelize.Col, "0%", fmtMonth, 1}, series(months, mp, p.cost+2, green))
	b.page(overview, false, 0, 0)
	b.check(b.f.SetDefinedName(&excelize.DefinedName{Name: "_xlnm.Print_Area", RefersTo: fmt.Sprintf("'%s'!$A$1:$K$%d", overview, row+43), Scope: overview}))
	return b.bytes()
}

type kpi struct {
	label, ref string
	value      any
	fmt, hint  string
}

// kpis vẽ bốn thẻ số liệu trên một hàng, mỗi thẻ hai cột, cách nhau một cột hẹp.
func (b *book) kpis(name string, row int, cards []kpi, strong bool) {
	fill, labelColor, valueColor := "EDF4F0", mutedColor, deepGreen
	if strong {
		fill, labelColor, valueColor = headGreen, "CFE3DA", "FFFFFF"
	}
	for i, k := range cards {
		from := i*3 + 1
		b.span(name, from, from+1, row, k.label, look{size: 9, bold: true, color: labelColor, fill: fill, h: "left", v: "bottom"})
		b.span(name, from, from+1, row+1, k.value, look{size: 17, bold: true, color: valueColor, fill: fill, fmt: k.fmt, h: "left"})
		if k.ref != "" {
			b.check(b.f.SetCellFormula(name, cellName(from, row+1), k.ref))
		}
		b.span(name, from, from+1, row+2, k.hint, look{size: 8.5, color: labelColor, fill: fill, h: "left", v: "top"})
	}
	b.height(name, row, 19)
	b.height(name, row+1, 27)
	b.height(name, row+2, 17)
	b.height(name, row+3, 9)
}

type chart struct {
	col, row      int
	width, height uint
	title         string
	kind          excelize.ChartType
	value, label  string  // định dạng số của trục giá trị và của nhãn
	top           float64 // mức cao nhất của trục giá trị; 0 là để Excel tự chọn
}

func (b *book) chart(name string, c chart, series ...excelize.ChartSeries) {
	small := excelize.Font{Size: 9, Color: mutedColor}
	x, y := excelize.ChartAxis{Font: small, NumFmt: excelize.ChartNumFmt{CustomNumFmt: c.label}}, excelize.ChartAxis{Font: small, MajorGridLines: true, NumFmt: excelize.ChartNumFmt{CustomNumFmt: c.value}}
	out := &excelize.Chart{Type: c.kind, Series: series, Dimension: excelize.ChartDimension{Width: c.width, Height: c.height},
		Title:  excelize.ChartTitle{Paragraph: []excelize.RichTextRun{{Text: c.title, Font: &excelize.Font{Size: 12, Bold: true, Color: deepGreen, Family: "Calibri"}}}},
		Legend: excelize.ChartLegend{Position: "bottom", Font: &small}, GapWidth: ptr(uint(70)), Overlap: ptr(0),
		Border: excelize.LineOptions{Type: excelize.LineSolid, Width: 0.75, Fill: solid(borderLine)}}
	if len(series) == 1 {
		out.Legend.Position = "none"
	}
	if c.top > 0 {
		y.Minimum, y.Maximum = ptr(0.0), ptr(c.top)
	}
	switch c.kind {
	case excelize.ColStacked:
		out.Overlap = ptr(100)
	case excelize.Bar: // thanh ngang: số ghi ngay cạnh thanh nên bỏ trục giá trị, dòng đầu của bảng nằm trên cùng
		x.ReverseOrder, y.None, y.MajorGridLines = true, true, false
		out.PlotArea = excelize.ChartPlotArea{ShowVal: true, NumFmt: excelize.ChartNumFmt{CustomNumFmt: c.value}}
	case excelize.Doughnut:
		out.Legend.Position, out.HoleSize = "right", 60
		out.PlotArea = excelize.ChartPlotArea{ShowVal: true}
	}
	out.XAxis, out.YAxis = x, y
	b.check(b.f.AddChart(name, cellName(c.col, c.row), out))
}

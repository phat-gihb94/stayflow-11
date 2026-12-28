package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	netmail "net/mail"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Thông tin gửi cho khách ─────────────

type GuestInfoInput struct {
	WifiName     string `json:"wifi_name" binding:"max=100"`
	WifiPassword string `json:"wifi_password" binding:"max=100"`
	MapUrl       string `json:"map_url" binding:"max=500"`
	Emergency    string `json:"emergency" binding:"max=300"`
	GuideVi      string `json:"guide_vi" binding:"max=5000"`
	GuideEn      string `json:"guide_en" binding:"max=5000"`
}

func (s *Service) GuestInfo(ctx context.Context, _ *Actor) (repo.GuestInfo, error) {
	return s.q.GetGuestInfo(ctx)
}

func (s *Service) SaveGuestInfo(ctx context.Context, actor *Actor, in GuestInfoInput) error {
	// Link này hiện thành nút bấm cho khách, nên chỉ nhận https để không ai chèn được javascript:.
	if in.MapUrl != "" && !strings.HasPrefix(in.MapUrl, "https://") {
		return apperr.Field("map_url", "Link bản đồ phải bắt đầu bằng https://")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPDATE", Entity: "guest_info", EntityID: 1, Summary: "Sửa thông tin gửi khách"}, q.SaveGuestInfo(ctx, repo.SaveGuestInfoParams(in))
	})
}

// ───────────── Tin nhắn mẫu ─────────────

// Placeholders là các chỗ điền tự động. Cố ý không có mã cửa và số giấy tờ, vì tin nhắn đi ra ngoài hệ thống.
var Placeholders = []string{"ten_khach", "ma", "phong", "ngay_nhan", "ngay_tra", "gio_nhan", "gio_tra", "con_no", "hoa_don", "chuyen_khoan", "con_lai", "dia_chi", "ban_do", "link", "co_so", "dien_thoai"}

var placeholder = regexp.MustCompile(`\{([^{}]*)\}`)

type TemplateInput struct {
	Name    string `json:"name" binding:"required,max=100"`
	BodyVi  string `json:"body_vi" binding:"required,max=2000"`
	BodyEn  string `json:"body_en" binding:"max=2000"`
	UsedFor string `json:"used_for" binding:"omitempty,oneof=ANY ARRIVAL PAYMENT CHECKOUT RENEWAL LEFT"`
}

type Templates struct {
	Items        []repo.MessageTemplate `json:"items"`
	Placeholders []string               `json:"placeholders"`
}

func (s *Service) ListTemplates(ctx context.Context, _ *Actor) (*Templates, error) {
	rows, err := s.q.ListTemplates(ctx)
	return &Templates{rows, Placeholders}, err
}

func (s *Service) SaveTemplate(ctx context.Context, actor *Actor, id int64, in TemplateInput) error {
	for name, body := range map[string]string{"body_vi": in.BodyVi, "body_en": in.BodyEn} {
		if err := checkPlaceholders(body, name, Placeholders); err != nil {
			return err
		}
	}
	in.UsedFor = cmp.Or(in.UsedFor, "ANY")
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		var err error
		action := "UPDATE"
		if id == 0 {
			action = "CREATE"
			id, err = q.CreateTemplate(ctx, repo.CreateTemplateParams(in))
		} else {
			_, err = q.UpdateTemplate(ctx, repo.UpdateTemplateParams{ID: id, Name: in.Name, BodyVi: in.BodyVi, BodyEn: in.BodyEn, UsedFor: in.UsedFor})
		}
		return Log{Action: action, Entity: "message_templates", EntityID: id, Summary: "Lưu tin nhắn mẫu " + in.Name}, err
	})
}

func (s *Service) DeleteTemplate(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		name, err := q.DeleteTemplate(ctx, id)
		return Log{Action: "DELETE", Entity: "message_templates", EntityID: id, Summary: "Xóa tin nhắn mẫu " + name}, err
	})
}

type Message struct {
	ID      int64    `json:"id"`
	Name    string   `json:"name"`
	Vi      string   `json:"vi"`
	En      string   `json:"en"`
	Missing []string `json:"missing"` // chỗ điền chưa có dữ liệu, còn nguyên trong nội dung
	UsedFor string   `json:"used_for"`
	Needed  bool     `json:"needed"` // đúng lúc cần gửi cho đặt phòng này
}

type Messages struct {
	Items []Message `json:"items"`
	// LinkToken để FE ghép thành địa chỉ đầy đủ; {link} được giữ nguyên trong nội dung.
	LinkToken string `json:"link_token"`
}

// messageNeeds là các tình huống đang đúng với đặt phòng này, việc gấp hơn đứng trước.
func messageNeeds(b *BookingDetail, today day.Day, askDays int) (out []string) {
	left := day.Between(today, b.CheckOut)
	staying := b.Status == "CHECKED_IN"
	add := func(on bool, name string) {
		if on {
			out = append(out, name)
		}
	}
	add(b.Status == "CONFIRMED", "ARRIVAL")
	add(b.Money != nil && b.Money.Debt > 0, "PAYMENT")
	add(staying && left <= 1, "CHECKOUT")
	add(staying && b.Type == "LONG_TERM" && left <= askDays, "RENEWAL")
	add(b.Status == "CHECKED_OUT", "LEFT")
	return
}

// billWords ghi phiếu nào còn nợ, hạn trả, và cách chuyển khoản.
func billWords(b *BookingDetail, c *SettingsView, lang string) (bills, transfer string) {
	if b.Money == nil {
		return
	}
	var parts, numbers []string
	for _, i := range b.Money.Invoices {
		if (i.Status != "UNPAID" && i.Status != "PARTIAL") || i.Total <= i.Paid {
			continue
		}
		late, vi := i.DueDate < day.Today(), lang == "vi"
		when := "due on "
		switch {
		case vi && late:
			when = "quá hạn từ "
		case vi:
			when = "hạn trả "
		case late:
			when = "overdue since "
		}
		parts, numbers = append(parts, i.Number+", "+when+messageDate(lang, i.DueDate)), append(numbers, i.Number)
	}
	bills = strings.Join(parts, "; ")
	if c.BankBin != "" && len(numbers) > 0 {
		form := "Bank transfer: %s, account %s, %s. Transfer note: %s."
		if lang == "vi" {
			form = "Chuyển khoản: %s, số tài khoản %s, %s. Nội dung: %s."
		}
		transfer = fmt.Sprintf(form, c.Banks[c.BankBin], c.BankAccountNo, c.BankAccountName, strings.Join(numbers, " "))
	}
	return
}

func messageDate(lang string, d day.Day) string {
	if lang == "vi" {
		return d.VN()
	}
	return longDate(d)
}

// BookingMessages điền sẵn mọi mẫu cho một booking, mẫu đang cần đứng trước. Không gửi đi đâu, người dùng tự sao chép.
func (s *Service) BookingMessages(ctx context.Context, actor *Actor, id int64) (*Messages, error) {
	b, e1 := s.GetBooking(ctx, actor, id)
	c, e2 := s.Settings(ctx)
	info, e3 := s.q.GetGuestInfo(ctx)
	rows, e4 := s.q.ListTemplates(ctx)
	token, e5 := s.GuestLink(ctx, actor, id)
	cfg, e6 := s.config(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6); err != nil {
		return nil, err
	}
	values := map[string]string{"ten_khach": b.GuestName, "ma": b.Code, "phong": b.RoomNumber, "gio_nhan": c.CheckInTime, "gio_tra": c.CheckOutTime,
		"dia_chi": c.PropertyAddress, "ban_do": info.MapUrl, "co_so": c.PropertyName, "dien_thoai": c.ContactPhone, "con_lai": strconv.Itoa(max(day.Between(day.Today(), b.CheckOut), 0))}
	needs := messageNeeds(b, day.Today(), cfg.days("notice.long_days"))
	out := &Messages{Items: []Message{}, LinkToken: token.Token}
	for _, t := range rows {
		m := Message{ID: t.ID, Name: t.Name, Missing: []string{}, UsedFor: t.UsedFor, Needed: slices.Contains(needs, t.UsedFor)}
		fill := func(body, lang string) string {
			values["ngay_nhan"], values["ngay_tra"] = messageDate(lang, b.CheckIn), messageDate(lang, b.CheckOut)
			values["hoa_don"], values["chuyen_khoan"] = billWords(b, c, lang)
			if b.Money != nil && b.Money.Debt > 0 {
				values["con_no"] = mailMoney(lang, b.Money.Debt)
			}
			return placeholder.ReplaceAllStringFunc(body, func(p string) string {
				key := p[1 : len(p)-1]
				if values[key] != "" {
					return values[key]
				}
				if (key != "link" || token.Token == "") && !slices.Contains(m.Missing, key) {
					m.Missing = append(m.Missing, key)
				}
				return p
			})
		}
		m.Vi, m.En = fill(t.BodyVi, "vi"), fill(t.BodyEn, "en")
		out.Items = append(out.Items, m)
	}
	rank := func(m Message) int {
		if i := slices.Index(needs, m.UsedFor); i >= 0 {
			return i
		}
		return len(needs)
	}
	slices.SortStableFunc(out.Items, func(a, b Message) int { return rank(a) - rank(b) })
	return out, nil
}

// ───────────── Link thông tin cho khách ─────────────

type GuestLink struct {
	Token string `json:"token"` // rỗng nghĩa là chưa tạo
}

func linkContext(bookingID int64) string { return "guest-link:" + strconv.FormatInt(bookingID, 10) }

func (s *Service) GuestLink(ctx context.Context, _ *Actor, bookingID int64) (*GuestLink, error) {
	l, err := s.q.GetGuestLink(ctx, bookingID)
	if errors.Is(err, pgx.ErrNoRows) {
		return &GuestLink{}, nil
	}
	if err != nil {
		return nil, err
	}
	token, err := s.pii.Open(l.TokenEnc, linkContext(bookingID))
	return &GuestLink{string(token)}, err
}

// CreateGuestLink tạo link mới; link cũ (nếu có) hết tác dụng ngay.
func (s *Service) CreateGuestLink(ctx context.Context, actor *Actor, bookingID int64) (*GuestLink, error) {
	token := cryptox.Token()
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := activeBooking(ctx, q, bookingID)
		if err != nil {
			return Log{}, err
		}
		return Log{Action: "CREATE", Entity: "guest_links", EntityID: bookingID, Summary: "Tạo link thông tin khách cho " + b.Code},
			q.SaveGuestLink(ctx, repo.SaveGuestLinkParams{BookingID: bookingID, TokenHash: cryptox.HashToken(token), TokenEnc: s.pii.Seal([]byte(token), linkContext(bookingID))})
	})
	if err != nil {
		return nil, err
	}
	return &GuestLink{token}, nil
}

func (s *Service) DeleteGuestLink(ctx context.Context, actor *Actor, bookingID int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		_, err := q.DeleteGuestLink(ctx, bookingID)
		return Log{Action: "DELETE", Entity: "guest_links", EntityID: bookingID, Summary: "Thu hồi link thông tin khách"}, err
	})
}

type PublicService struct {
	NameVi string `json:"name_vi"`
	NameEn string `json:"name_en"`
	Unit   string `json:"unit"`
	Price  int64  `json:"price"`
}

// GuestPage chỉ gồm đúng những gì người cầm link được xem: không họ tên đầy đủ, không tiền nợ, không mã cửa.
type GuestPage struct {
	Property     string          `json:"property"`
	Address      string          `json:"address"`
	Phone        string          `json:"phone"`
	Zalo         string          `json:"zalo"`
	GuestName    string          `json:"guest_name"`
	Room         string          `json:"room"`
	CheckIn      day.Day         `json:"check_in"`
	CheckOut     day.Day         `json:"check_out"`
	CheckInTime  string          `json:"check_in_time"`
	CheckOutTime string          `json:"check_out_time"`
	MapURL       string          `json:"map_url"`
	Emergency    string          `json:"emergency"`
	GuideVi      string          `json:"guide_vi"`
	GuideEn      string          `json:"guide_en"`
	WifiName     string          `json:"wifi_name,omitempty"`
	WifiPassword string          `json:"wifi_password,omitempty"`
	WifiLater    bool            `json:"wifi_later"`
	Services     []PublicService `json:"services"`
}

func (s *Service) OpenGuestPage(ctx context.Context, token, ip string) (*GuestPage, error) {
	if err := s.hit(ctx, "stay:"+ip, 60); err != nil {
		return nil, err
	}
	b, err := s.q.BookingByGuestLink(ctx, repo.BookingByGuestLinkParams{TokenHash: cryptox.HashToken(token), Today: day.Today()})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.NotFound
	}
	c, e1 := s.q.GetSettings(ctx)
	info, e2 := s.q.GetGuestInfo(ctx)
	services, e3 := s.q.ListServices(ctx)
	if err := errors.Join(err, e1, e2, e3); err != nil {
		return nil, err
	}
	p := &GuestPage{Property: c.PropertyName, Address: c.PropertyAddress, Phone: c.ContactPhone, Zalo: c.ContactZalo, GuestName: shortName(b.GuestName), Room: b.RoomNumber,
		CheckIn: b.CheckIn, CheckOut: b.CheckOut, CheckInTime: c.CheckInTime, CheckOutTime: c.CheckOutTime, MapURL: info.MapUrl, Emergency: info.Emergency,
		GuideVi: info.GuideVi, GuideEn: info.GuideEn, Services: []PublicService{}}
	if b.Status == "CHECKED_IN" {
		p.WifiName, p.WifiPassword = info.WifiName, info.WifiPassword
	} else {
		p.WifiLater = info.WifiName != "" && b.Status == "CONFIRMED"
	}
	for _, v := range services {
		if v.IsActive && v.IsPublic && (len(v.RoomIds) == 0 || slices.Contains(v.RoomIds, b.RoomID)) {
			p.Services = append(p.Services, PublicService{v.NameVi, v.NameEn, v.Unit, v.Price})
		}
	}
	return p, nil
}

// shortName che bớt họ tên, để lộ link thì cũng không biết đầy đủ ai đang ở phòng nào.
func shortName(full string) string {
	parts := strings.Fields(full)
	if len(parts) < 2 {
		return full
	}
	return parts[0] + " " + string([]rune(parts[len(parts)-1])[:1]) + "."
}

// ───────────── Danh mục dịch vụ ─────────────

type ServiceInput struct {
	NameVi   string  `json:"name_vi" binding:"required,max=100"`
	NameEn   string  `json:"name_en" binding:"max=100"`
	Unit     string  `json:"unit" binding:"required,max=30"`
	Price    int64   `json:"price" binding:"min=0,max=1000000000"`
	Provider string  `json:"provider" binding:"max=200"`
	IsActive bool    `json:"is_active"`
	IsPublic bool    `json:"is_public"`
	Billing  string  `json:"billing" binding:"omitempty,oneof=USE MONTHLY"`
	CountBy  string  `json:"count_by" binding:"omitempty,oneof=ROOM PERSON ITEM"`
	AutoAdd  bool    `json:"auto_add"`                   // tự điền khi tạo hợp đồng tháng
	RoomIds  []int64 `json:"room_ids" binding:"max=200"` // rỗng: mọi phòng
	Icon     string  `json:"icon" binding:"max=40"`
}

func (s *Service) ListServices(ctx context.Context, _ *Actor) ([]repo.Service, error) {
	return s.q.ListServices(ctx)
}

func (s *Service) SaveService(ctx context.Context, actor *Actor, id int64, in ServiceInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		var err error
		action := "UPDATE"
		in.Billing, in.CountBy = cmp.Or(in.Billing, "USE"), cmp.Or(in.CountBy, "ITEM")
		in.AutoAdd = in.AutoAdd && in.Billing == "MONTHLY"
		if in.RoomIds == nil {
			in.RoomIds = []int64{}
		}
		if in.IsActive && in.Price == 0 && in.Billing == "MONTHLY" && in.AutoAdd {
			return Log{}, apperr.Field("price", "Hãy điền giá trước khi bật và tự thêm vào hợp đồng.")
		}
		if id == 0 {
			action = "CREATE"
			id, err = q.CreateService(ctx, repo.CreateServiceParams(in))
		} else {
			_, err = q.UpdateService(ctx, repo.UpdateServiceParams{ID: id, NameVi: in.NameVi, NameEn: in.NameEn, Unit: in.Unit, Price: in.Price, Provider: in.Provider, IsActive: in.IsActive, IsPublic: in.IsPublic, Billing: in.Billing, CountBy: in.CountBy, AutoAdd: in.AutoAdd, RoomIds: in.RoomIds, Icon: in.Icon})
		}
		return Log{Action: action, Entity: "services", EntityID: id, Summary: "Lưu dịch vụ " + in.NameVi + ", giá " + vnd(in.Price)}, err
	})
}

// ───────────── Yêu cầu đặt phòng từ trang giới thiệu ─────────────

type BookingRequestInput struct {
	FullName string  `json:"full_name" binding:"required,max=100"`
	Via      string  `json:"contact_via" binding:"required,max=30"` // mã kênh trong danh mục CONTACT
	Contact  string  `json:"contact" binding:"required,max=120"`
	Type     string  `json:"type" binding:"required,oneof=SHORT_TERM LONG_TERM"`
	CheckIn  day.Day `json:"check_in" binding:"required"`
	CheckOut day.Day `json:"check_out" binding:"required"`
	Guests   int32   `json:"guests" binding:"min=1,max=30"`
	Note     string  `json:"note" binding:"max=1000"`
	Consent  bool    `json:"consent"`
	Lang     string  `json:"lang" binding:"omitempty,alpha,max=5"`
	Website  string  `json:"website" binding:"max=200"` // ô bẫy: người thật không thấy, máy gửi tự động thường điền
}

var phoneChars = regexp.MustCompile(`^\+?[\d\s().-]+$`)

// checkContact kiểm tra khách điền đúng loại mà kênh cần, để người quản lý liên hệ lại được.
func checkContact(ctx context.Context, q *repo.Queries, via, contact string) error {
	l, err := q.GetLookupByCode(ctx, repo.GetLookupByCodeParams{Kind: "CONTACT", Code: via})
	if err != nil || !l.IsActive {
		return apperr.Field("contact_via", "Hãy chọn lại cách liên hệ.")
	}
	switch l.Input {
	case "PHONE":
		digits := 0
		for _, r := range contact {
			if r >= '0' && r <= '9' {
				digits++
			}
		}
		if !phoneChars.MatchString(contact) || digits < 8 || digits > 15 {
			return apperr.Field("contact", "Số điện thoại chưa đúng.")
		}
	case "EMAIL":
		if a, err := netmail.ParseAddress(contact); err != nil || a.Address != contact {
			return apperr.Field("contact", "Địa chỉ email chưa đúng.")
		}
	default:
		if utf8.RuneCountInString(contact) < 2 {
			return apperr.Field("contact", "Tên tài khoản chưa đúng.")
		}
	}
	return nil
}

// CreateBookingRequest là API công khai: không giữ phòng, không báo phòng nào trống.
func (s *Service) CreateBookingRequest(ctx context.Context, in BookingRequestInput, ip string) error {
	if in.Website != "" {
		return nil // giả vờ thành công để máy gửi rác không biết mà đổi cách
	}
	in.Contact = strings.TrimSpace(in.Contact)
	today := day.Today()
	switch {
	case !in.Consent:
		return apperr.Field("consent", "Cần đồng ý để chúng tôi lưu thông tin và liên hệ lại.")
	case in.CheckIn < today:
		return apperr.Field("check_in", "Ngày đến không được ở quá khứ.")
	case in.CheckOut <= in.CheckIn:
		return apperr.Field("check_out", "Ngày đi phải sau ngày đến.")
	case in.CheckIn > today.Add(730) || day.Between(in.CheckIn, in.CheckOut) > 1100:
		return apperr.Field("check_out", "Khoảng ngày quá xa. Hãy liên hệ trực tiếp.")
	}
	if err := checkContact(ctx, s.q, in.Via, in.Contact); err != nil {
		return err
	}
	// Giới hạn chung chặn trường hợp gửi rác từ nhiều IP.
	if err := s.hit(ctx, "request:"+ip, 5); err != nil {
		return err
	}
	if err := s.hit(ctx, "request-all", 60); err != nil {
		return err
	}
	defer func() {
		select {
		case s.newRequest <- struct{}{}:
		default:
		}
	}()
	return s.write(ctx, nil, func(q *repo.Queries) (Log, error) {
		log := Log{Action: "CREATE", Entity: "booking_requests", Summary: "Có yêu cầu đặt phòng từ trang giới thiệu, " + in.CheckIn.VN() + " tới " + in.CheckOut.VN()}
		same, err := q.SameBookingRequest(ctx, repo.SameBookingRequestParams{Contact: in.Contact, CheckIn: in.CheckIn, CheckOut: in.CheckOut})
		if err != nil {
			return log, err
		}
		if same > 0 {
			log.Summary = "Khách gửi lại yêu cầu đặt phòng đã có"
			return log, nil
		}
		log.EntityID, err = q.CreateBookingRequest(ctx, repo.CreateBookingRequestParams{FullName: in.FullName, Contact: in.Contact, Type: in.Type, CheckIn: in.CheckIn, CheckOut: in.CheckOut, Guests: in.Guests, Note: in.Note, Lang: cmp.Or(in.Lang, "vi"), ContactVia: in.Via})
		return log, err
	})
}

type RequestQuery struct {
	Query       // Status: OPEN là đang chờ, hoặc một trạng thái
	ID    int64 `form:"id"`
}

func (s *Service) ListBookingRequests(ctx context.Context, actor *Actor, in RequestQuery) (List[repo.ListBookingRequestsRow], error) {
	max, offset := in.bounds()
	rows, e1 := s.q.ListBookingRequests(ctx, repo.ListBookingRequestsParams{ID: in.ID, Status: in.Status, Search: in.Search, Sensitive: actor.Can("guests:sensitive"), Lim: max, Off: offset})
	cfg, e2 := s.config(ctx)
	if err := errors.Join(e1, e2); err != nil {
		return List[repo.ListBookingRequestsRow]{}, err
	}
	limit := time.Now().AddDate(0, 0, -cfg.days("request.keep_days"))
	for i := range rows {
		// Yêu cầu quá hạn giữ bị xóa khi máy chủ chạy; nếu máy vừa bật lại, chưa kịp xóa, thì ẩn liên hệ.
		if !actor.Can("guests:sensitive") || (rows[i].Status != "CONVERTED" && rows[i].CreatedAt.Before(limit)) {
			rows[i].Contact, rows[i].Note = "", ""
		}
	}
	return listOf(rows, nil, func(r repo.ListBookingRequestsRow) int64 { return r.TotalCount })
}

type RequestStatusInput struct {
	Status    string `json:"status" binding:"required,oneof=NEW CONTACTED CONVERTED REJECTED"`
	BookingID *int64 `json:"booking_id"`
}

func (s *Service) SetRequestStatus(ctx context.Context, actor *Actor, id int64, in RequestStatusInput) error {
	if (in.Status == "CONVERTED") != (in.BookingID != nil) {
		return apperr.Bad("Chỉ đánh dấu đã đặt phòng khi có đặt phòng đi kèm.")
	}
	label := map[string]string{"NEW": "chưa liên hệ", "CONTACTED": "đã liên hệ", "CONVERTED": "đã tạo đặt phòng", "REJECTED": "bỏ qua"}[in.Status]
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		name, err := q.SetRequestStatus(ctx, repo.SetRequestStatusParams{ID: id, Status: in.Status, BookingID: in.BookingID})
		return Log{Action: "UPDATE", Entity: "booking_requests", EntityID: id, Summary: "Yêu cầu của " + name + ": " + label}, err
	})
}

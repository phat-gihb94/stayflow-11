package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"

	"github.com/google/uuid"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/storage"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// GuestView: các trường trong Private chỉ có khi người xem có quyền guests:sensitive.
type GuestView struct {
	ID          int64         `json:"id"`
	FullName    string        `json:"full_name"`
	Gender      string        `json:"gender"`
	Nationality string        `json:"nationality"`
	IDType      string        `json:"id_type"`
	Version     int32         `json:"version"`
	StayCount   int64         `json:"stay_count"`
	Private     *GuestPrivate `json:"private,omitempty"`
}

type GuestPrivate struct {
	DateOfBirth           *day.Day `json:"date_of_birth"`
	IDNumber              string   `json:"id_number"`
	ResidencePermitType   string   `json:"residence_permit_type"`
	ResidencePermitExpiry *day.Day `json:"residence_permit_expiry"`
	Phone                 string   `json:"phone"`
	Email                 string   `json:"email"`
	LicensePlate          string   `json:"license_plate"`
	VisaNumber            string   `json:"visa_number"`
	VisaIssuedOn          *day.Day `json:"visa_issued_on"`
	VisaIssuedBy          string   `json:"visa_issued_by"`
	EntryDate             *day.Day `json:"entry_date"`
	EntryGate             string   `json:"entry_gate"`
	IDIssuedOn            *day.Day `json:"id_issued_on"`
	IDIssuedBy            string   `json:"id_issued_by"`
	IDExpiry              *day.Day `json:"id_expiry"`
	PermanentAddress      string   `json:"permanent_address"`
	Notes                 string   `json:"notes"`
}

const idContext, visaContext = "guest-id-number", "guest-visa-number"

func (s *Service) unseal(enc []byte, context string) (string, error) {
	if len(enc) == 0 {
		return "", nil
	}
	plain, err := s.pii.Open(enc, context)
	return string(plain), err
}

func (s *Service) sealVisa(number string) []byte {
	if number = normalizeID(number); number == "" {
		return nil
	}
	return s.pii.Seal([]byte(number), visaContext)
}

func (s *Service) guestView(actor *Actor, g repo.Guest) (GuestView, error) {
	v := GuestView{ID: g.ID, FullName: g.FullName, Gender: g.Gender, Nationality: g.Nationality, IDType: g.IDType, Version: g.Version}
	if !actor.Can("guests:sensitive") {
		return v, nil
	}
	p := &GuestPrivate{DateOfBirth: g.DateOfBirth, ResidencePermitType: g.ResidencePermitType, ResidencePermitExpiry: g.ResidencePermitExpiry,
		Phone: g.Phone, Email: g.Email, LicensePlate: g.LicensePlate, Notes: g.Notes,
		VisaIssuedOn: g.VisaIssuedOn, VisaIssuedBy: g.VisaIssuedBy, EntryDate: g.EntryDate, EntryGate: g.EntryGate,
		IDIssuedOn: g.IDIssuedOn, IDIssuedBy: g.IDIssuedBy, IDExpiry: g.IDExpiry, PermanentAddress: g.PermanentAddress}
	var e1, e2 error
	p.IDNumber, e1 = s.unseal(g.IDNumberEnc, idContext)
	p.VisaNumber, e2 = s.unseal(g.VisaNumberEnc, visaContext)
	v.Private = p
	return v, errors.Join(e1, e2)
}

func normalizeID(v string) string { return strings.ToUpper(strings.Join(strings.Fields(v), "")) }

func (s *Service) ListGuests(ctx context.Context, actor *Actor, search string, page Page) (*List[GuestView], error) {
	limit, offset := page.bounds()
	rows, err := s.q.SearchGuests(ctx, repo.SearchGuestsParams{Search: strings.TrimSpace(search), Sensitive: actor.Can("guests:sensitive"),
		IDHash: s.pii.Index(normalizeID(search)), Lim: limit, Off: offset})
	if err != nil {
		return nil, err
	}
	out := &List[GuestView]{Items: make([]GuestView, len(rows))}
	for i, r := range rows {
		out.Total = r.TotalCount
		if out.Items[i], err = s.guestView(actor, repo.Guest{ID: r.ID, FullName: r.FullName, Gender: r.Gender, DateOfBirth: r.DateOfBirth, Nationality: r.Nationality,
			IDType: r.IDType, IDNumberEnc: r.IDNumberEnc, ResidencePermitType: r.ResidencePermitType, ResidencePermitExpiry: r.ResidencePermitExpiry,
			Phone: r.Phone, Email: r.Email, LicensePlate: r.LicensePlate, Notes: r.Notes, VisaNumberEnc: r.VisaNumberEnc, VisaIssuedOn: r.VisaIssuedOn, VisaIssuedBy: r.VisaIssuedBy,
			EntryDate: r.EntryDate, EntryGate: r.EntryGate, IDIssuedOn: r.IDIssuedOn, IDIssuedBy: r.IDIssuedBy, IDExpiry: r.IDExpiry, PermanentAddress: r.PermanentAddress, Version: r.Version}); err != nil {
			return nil, err
		}
		out.Items[i].StayCount = r.StayCount
	}
	return out, nil
}

type GuestDetail struct {
	GuestView
	Stays []repo.GuestStaysRow `json:"stays"`
	Files []repo.File          `json:"files"`
}

func (s *Service) GetGuest(ctx context.Context, actor *Actor, id int64) (*GuestDetail, error) {
	g, err := s.q.GetGuest(ctx, id)
	if err != nil {
		return nil, err
	}
	d := &GuestDetail{Files: []repo.File{}}
	var e1, e2, e3 error
	d.GuestView, e1 = s.guestView(actor, g)
	d.Stays, e2 = s.q.GuestStays(ctx, id)
	if actor.Can("guests:sensitive") {
		d.Files, e3 = s.q.ListFiles(ctx, repo.ListFilesParams{GuestID: &id})
	}
	return d, errors.Join(e1, e2, e3)
}

type GuestInput struct {
	FullName              string   `json:"full_name" binding:"required,max=100"`
	Gender                string   `json:"gender" binding:"omitempty,oneof=MALE FEMALE OTHER"`
	DateOfBirth           *day.Day `json:"date_of_birth"`
	Nationality           string   `json:"nationality" binding:"required,len=2,uppercase"`
	IDType                string   `json:"id_type" binding:"required,oneof=CCCD PASSPORT OTHER"`
	IDNumber              string   `json:"id_number" binding:"max=30"`
	ResidencePermitType   string   `json:"residence_permit_type" binding:"max=60"`
	ResidencePermitExpiry *day.Day `json:"residence_permit_expiry"`
	Phone                 string   `json:"phone" binding:"max=20"`
	Email                 string   `json:"email" binding:"omitempty,email,max=100"`
	LicensePlate          string   `json:"license_plate" binding:"max=20"`
	VisaNumber            string   `json:"visa_number" binding:"max=30"`
	VisaIssuedOn          *day.Day `json:"visa_issued_on"`
	VisaIssuedBy          string   `json:"visa_issued_by" binding:"max=100"`
	EntryDate             *day.Day `json:"entry_date"`
	EntryGate             string   `json:"entry_gate" binding:"max=100"`
	IDIssuedOn            *day.Day `json:"id_issued_on"`
	IDIssuedBy            string   `json:"id_issued_by" binding:"max=120"`
	IDExpiry              *day.Day `json:"id_expiry"`
	PermanentAddress      string   `json:"permanent_address" binding:"max=300"`
	Notes                 string   `json:"notes" binding:"max=1000"`
	Version               int32    `json:"version"`
}

func (s *Service) sealID(in *GuestInput) (enc []byte, hash string, err error) {
	number := normalizeID(in.IDNumber)
	if number == "" {
		return nil, "", nil
	}
	if in.IDType == "CCCD" && (len(number) != 12 || strings.Trim(number, "0123456789") != "") {
		return nil, "", apperr.Field("id_number", "Số CCCD phải đủ 12 chữ số.")
	}
	return s.pii.Seal([]byte(number), idContext), s.pii.Index(number), nil
}

func (s *Service) insertGuest(ctx context.Context, q *repo.Queries, in GuestInput) (int64, error) {
	enc, hash, err := s.sealID(&in)
	if err != nil {
		return 0, err
	}
	return q.CreateGuest(ctx, repo.CreateGuestParams{FullName: strings.TrimSpace(in.FullName), Gender: in.Gender, DateOfBirth: in.DateOfBirth, Nationality: in.Nationality,
		IDType: in.IDType, IDNumberEnc: enc, IDNumberHash: hash, ResidencePermitType: in.ResidencePermitType, ResidencePermitExpiry: in.ResidencePermitExpiry,
		Phone: in.Phone, Email: in.Email, LicensePlate: in.LicensePlate, Notes: in.Notes,
		VisaNumberEnc: s.sealVisa(in.VisaNumber), VisaIssuedOn: in.VisaIssuedOn, VisaIssuedBy: in.VisaIssuedBy, EntryDate: in.EntryDate, EntryGate: in.EntryGate,
		IDIssuedOn: in.IDIssuedOn, IDIssuedBy: strings.TrimSpace(in.IDIssuedBy), IDExpiry: in.IDExpiry, PermanentAddress: strings.TrimSpace(in.PermanentAddress)})
}

func (s *Service) CreateGuest(ctx context.Context, actor *Actor, in GuestInput) (id int64, err error) {
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		id, err = s.insertGuest(ctx, q, in)
		return Log{Action: "CREATE", Entity: "guests", EntityID: id, Summary: "Thêm khách " + in.FullName}, err
	})
	return
}

func (s *Service) UpdateGuest(ctx context.Context, actor *Actor, id int64, in GuestInput) error {
	// Người không thấy giấy tờ mà lưu cả hồ sơ sẽ xóa trắng các ô đó, nên bắt buộc có cả hai quyền.
	if !actor.Can("guests:sensitive") {
		return apperr.Forbidden
	}
	enc, hash, err := s.sealID(&in)
	if err != nil {
		return err
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPDATE", Entity: "guests", EntityID: id, Summary: "Sửa hồ sơ khách " + in.FullName}, stale(q.UpdateGuest(ctx, repo.UpdateGuestParams{
			ID: id, Version: in.Version, FullName: strings.TrimSpace(in.FullName), Gender: in.Gender, DateOfBirth: in.DateOfBirth, Nationality: in.Nationality, IDType: in.IDType,
			IDNumberEnc: enc, IDNumberHash: hash, ResidencePermitType: in.ResidencePermitType, ResidencePermitExpiry: in.ResidencePermitExpiry,
			Phone: in.Phone, Email: in.Email, LicensePlate: in.LicensePlate, Notes: in.Notes,
			VisaNumberEnc: s.sealVisa(in.VisaNumber), VisaIssuedOn: in.VisaIssuedOn, VisaIssuedBy: in.VisaIssuedBy, EntryDate: in.EntryDate, EntryGate: in.EntryGate,
			IDIssuedOn: in.IDIssuedOn, IDIssuedBy: strings.TrimSpace(in.IDIssuedBy), IDExpiry: in.IDExpiry, PermanentAddress: strings.TrimSpace(in.PermanentAddress)}))
	})
}

// ───────────── Khai báo lưu trú ─────────────

type Declaration struct {
	repo.ListDeclarationsRow
	Guest GuestView `json:"guest"`
	// Missing: các ô bắt buộc theo quy định mà hồ sơ khách còn thiếu.
	Missing []string `json:"missing"`
}

type DeclarationQuery struct {
	Query        // Status: DECLARED hoặc PENDING
	Who   string `form:"who" binding:"omitempty,oneof=VN FOREIGN"`
}

type Declarations struct {
	List[Declaration]
	// Số khách khớp chữ tìm và trạng thái, chưa lọc theo loại khách.
	All        int64 `json:"all"`
	Foreigners int64 `json:"foreigners"`
}

func (s *Service) ListDeclarations(ctx context.Context, actor *Actor, in DeclarationQuery) (*Declarations, error) {
	limit, offset := in.bounds()
	state := cmp.Or(in.Status, "PENDING")
	from, to, _ := Range{}.times()
	rows, e1 := s.q.ListDeclarations(ctx, repo.ListDeclarationsParams{FromAt: from, ToAt: to, State: state, Who: in.Who, Search: in.Search, Lim: limit, Off: offset})
	counts, e2 := s.q.CountDeclarations(ctx, repo.CountDeclarationsParams{State: state, Search: in.Search})
	items, e3 := s.declarations(actor, rows)
	out := &Declarations{List: List[Declaration]{Items: items}, All: counts.Total, Foreigners: counts.Foreigners}
	if len(rows) > 0 {
		out.Total = rows[0].TotalCount
	}
	return out, errors.Join(e1, e2, e3)
}

// GuestRegister là sổ khách lưu trú để in: mọi khách đã đến trong khoảng ngày, theo thứ tự đến.
func (s *Service) GuestRegister(ctx context.Context, actor *Actor, in Range) ([]Declaration, error) {
	rows, err := s.guestRegister(ctx, in)
	if err != nil {
		return nil, err
	}
	return s.declarations(actor, rows)
}

func (s *Service) guestRegister(ctx context.Context, in Range) ([]repo.ListDeclarationsRow, error) {
	from, to, err := in.times()
	if err != nil {
		return nil, err
	}
	if n := day.Between(in.From, in.To); in.From == "" || in.To == "" || n > 366 {
		return nil, apperr.Bad("Khoảng ngày không hợp lệ (tối đa 1 năm).")
	}
	rows, err := s.q.ListDeclarations(ctx, repo.ListDeclarationsParams{FromAt: from, ToAt: to, Lim: maxExportRows + 1})
	slices.Reverse(rows)
	return rows, errors.Join(err, tooMany(rows, maxExportRows))
}

func (s *Service) declarations(actor *Actor, rows []repo.ListDeclarationsRow) ([]Declaration, error) {
	out := make([]Declaration, len(rows))
	for i, r := range rows {
		g, err := s.guestView(actor, r.Guest)
		if err != nil {
			return nil, err
		}
		out[i] = Declaration{ListDeclarationsRow: r, Guest: g, Missing: missingFields(r.Guest)}
	}
	return out, nil
}

// missingFields theo Điều 7 Thông tư 87/2026/TT-BCA (khách nước ngoài) và nội dung thông báo lưu trú (khách Việt).
func missingFields(g repo.Guest) []string {
	out := []string{}
	add := func(missing bool, name string) {
		if missing {
			out = append(out, name)
		}
	}
	add(len(g.IDNumberEnc) == 0, "số giấy tờ")
	add(g.DateOfBirth == nil, "ngày sinh")
	add(g.Gender == "", "giới tính")
	add(g.Nationality != "VN" && g.ResidencePermitExpiry == nil, "thời hạn tạm trú")
	return out
}

// guestWarnings nêu khách nào còn thiếu thông tin để khai báo lưu trú. Chỉ nêu tên ô, không nêu giá trị.
func guestWarnings(ctx context.Context, q *repo.Queries, b repo.Booking) ([]string, error) {
	rows, err := q.ListBookingGuests(ctx, b.ID)
	if err != nil {
		return nil, err
	}
	var out []string
	for _, r := range rows {
		g, err := q.GetGuest(ctx, r.GuestID)
		if err != nil {
			return nil, err
		}
		if m := missingFields(g); len(m) > 0 {
			out = append(out, g.FullName+" còn thiếu "+strings.Join(m, ", ")+" để khai báo lưu trú.")
		}
		if msg := permitConflict(g.ResidencePermitExpiry, b.CheckIn, b.CheckOut); msg != "" && g.Nationality != "VN" {
			out = append(out, g.FullName+": "+msg)
		}
	}
	return out, nil
}

func (s *Service) Declare(ctx context.Context, actor *Actor, id int64, ref string) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		guestID, err := q.MarkDeclared(ctx, repo.MarkDeclaredParams{ID: id, DeclaredBy: &actor.ID, DeclarationRef: ref})
		if err != nil {
			return Log{}, err
		}
		g, err := q.GetGuest(ctx, guestID)
		return Log{Action: "DECLARE", Entity: "booking_guests", EntityID: id, Summary: "Đã khai báo lưu trú cho " + g.FullName}, err
	})
}

// ───────────── File giấy tờ, hợp đồng ─────────────

// FileOwner: file thuộc về đúng một nơi.
type FileOwner struct{ GuestID, BookingID, VisitorID *int64 }

func (s *Service) readUpload(body io.Reader) (data []byte, mime string, isImage bool, err error) {
	limit := s.cfg.Storage.MaxUploadMB << 20
	if data, err = io.ReadAll(io.LimitReader(body, limit+1)); err != nil {
		return
	}
	if int64(len(data)) > limit {
		return nil, "", false, apperr.Bad(fmt.Sprintf("File quá lớn, tối đa %d MB.", s.cfg.Storage.MaxUploadMB))
	}
	// Xem nội dung thật, không tin phần mở rộng hay Content-Type trình duyệt gửi lên.
	mime = http.DetectContentType(data)
	return data, mime, mime == "image/jpeg" || mime == "image/png" || mime == "image/webp", nil
}

func (s *Service) Upload(ctx context.Context, actor *Actor, of FileOwner, kind string, body io.Reader) error {
	data, mime, isImage, err := s.readUpload(body)
	if err != nil {
		return err
	}
	switch {
	case of.BookingID == nil && (kind != "ID_FRONT" && kind != "ID_BACK" || !isImage):
		return apperr.Bad("Ảnh giấy tờ phải là JPG, PNG hoặc WebP.")
	case of.BookingID != nil && (kind != "CONTRACT" || !isImage && mime != "application/pdf"):
		return apperr.Bad("Hợp đồng phải là PDF hoặc ảnh.")
	}
	id := uuid.NewString()
	if err := s.store.Put(ctx, id, s.files.Seal(data, id)); err != nil {
		return err
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPLOAD", Entity: "files", Summary: "Tải lên " + map[string]string{"ID_FRONT": "ảnh giấy tờ mặt trước", "ID_BACK": "ảnh giấy tờ mặt sau", "CONTRACT": "hợp đồng"}[kind]},
			q.InsertFile(ctx, repo.InsertFileParams{ID: id, GuestID: of.GuestID, BookingID: of.BookingID, VisitorID: of.VisitorID, Kind: kind, Mime: mime, Size: int64(len(data))})
	})
	if err != nil {
		_ = s.store.Delete(context.WithoutCancel(ctx), id)
	}
	return err
}

func (s *Service) OpenFile(ctx context.Context, id string) ([]byte, string, error) {
	if uuid.Validate(id) != nil {
		return nil, "", apperr.NotFound
	}
	f, err := s.q.GetFile(ctx, id)
	if err != nil {
		return nil, "", err
	}
	sealed, err := s.store.Get(ctx, f.ID)
	if errors.Is(err, storage.ErrNotExist) {
		return nil, "", apperr.NotFound
	}
	if err != nil {
		return nil, "", err
	}
	data, err := s.files.Open(sealed, f.ID)
	return data, f.Mime, err
}

func (s *Service) DeleteFile(ctx context.Context, actor *Actor, id string) error {
	if uuid.Validate(id) != nil {
		return apperr.NotFound
	}
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if _, err := q.GetFile(ctx, id); err != nil {
			return Log{}, err
		}
		return Log{Action: "DELETE", Entity: "files", Summary: "Xóa một file giấy tờ hoặc hợp đồng"}, q.DeleteFile(ctx, id)
	})
	if err == nil {
		err = s.store.Delete(ctx, id)
	}
	return err
}

func (s *Service) expiredFiles(ctx context.Context) ([]string, error) {
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return nil, err
	}
	return s.q.ExpiredGuestFiles(ctx, day.Today().AddMonths(-int(c.IDPhotoRetentionMonths)))
}

// PurgeExpiredFiles xóa ảnh giấy tờ của khách đã trả phòng quá thời hạn giữ trong Cấu hình.
func (s *Service) PurgeExpiredFiles(ctx context.Context, actor *Actor) (int, error) {
	ids, err := s.expiredFiles(ctx)
	if err != nil {
		return 0, err
	}
	for i, id := range ids {
		if err := s.DeleteFile(ctx, actor, id); err != nil {
			return i, err
		}
	}
	return len(ids), nil
}

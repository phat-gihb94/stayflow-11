package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	_ "image/png"
	"io"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/google/uuid"
	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/storage"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

type RoomDetail struct {
	RoomView
	Amenities    []int64                    `json:"amenities"`
	Specs        []repo.RoomSpec            `json:"specs"`
	Photos       []repo.RoomPhoto           `json:"photos"`
	Bookings     []repo.RoomUpcomingRow     `json:"bookings,omitempty"`
	Maintenances []repo.RoomMaintenancesRow `json:"maintenances,omitempty"`
}

func (s *Service) GetRoomDetail(ctx context.Context, actor *Actor, id int64) (*RoomDetail, error) {
	rooms, err := s.ListRooms(ctx, actor)
	if err != nil {
		return nil, err
	}
	i := slices.IndexFunc(rooms, func(r RoomView) bool { return r.ID == id })
	if i < 0 {
		return nil, apperr.NotFound
	}
	d := &RoomDetail{RoomView: rooms[i], Amenities: []int64{}}
	list, e1 := s.q.ListRoomAmenities(ctx)
	for _, a := range list {
		if a.RoomID == id {
			d.Amenities = append(d.Amenities, a.LookupID)
		}
	}
	var e2, e3, e4, e5 error
	d.Specs, e2 = s.q.ListRoomSpecs(ctx, id)
	d.Photos, e3 = s.q.ListRoomPhotos(ctx, id)
	if actor.Can("bookings:view") {
		d.Bookings, e4 = s.q.RoomUpcoming(ctx, id)
	}
	if actor.Can("maintenance:view") {
		d.Maintenances, e5 = s.q.RoomMaintenances(ctx, &id)
	}
	return d, errors.Join(e1, e2, e3, e4, e5)
}

type RoomDetailInput struct {
	DescriptionVi    string  `json:"description_vi" binding:"max=4000"`
	DescriptionEn    string  `json:"description_en" binding:"max=4000"`
	SeoTitleVi       string  `json:"seo_title_vi" binding:"max=120"`
	SeoTitleEn       string  `json:"seo_title_en" binding:"max=120"`
	SeoDescriptionVi string  `json:"seo_description_vi" binding:"max=300"`
	SeoDescriptionEn string  `json:"seo_description_en" binding:"max=300"`
	IsPublic         bool    `json:"is_public"`
	Amenities        []int64 `json:"amenities" binding:"max=200"`
	Specs            []struct {
		LookupID int64  `json:"lookup_id" binding:"required"`
		ValueVi  string `json:"value_vi" binding:"max=200"`
		ValueEn  string `json:"value_en" binding:"max=200"`
	} `json:"specs" binding:"max=100,dive"`
}

func (s *Service) SaveRoomDetail(ctx context.Context, actor *Actor, id int64, in RoomDetailInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if err := errors.Join(q.UpdateRoomDetails(ctx, repo.UpdateRoomDetailsParams{ID: id, DescriptionVi: in.DescriptionVi, DescriptionEn: in.DescriptionEn, IsPublic: in.IsPublic,
			SeoTitleVi: in.SeoTitleVi, SeoTitleEn: in.SeoTitleEn, SeoDescriptionVi: in.SeoDescriptionVi, SeoDescriptionEn: in.SeoDescriptionEn}),
			q.ClearRoomAmenities(ctx, id), q.AddRoomAmenities(ctx, repo.AddRoomAmenitiesParams{RoomID: id, Ids: in.Amenities}), q.ClearRoomSpecs(ctx, id)); err != nil {
			return Log{}, err
		}
		for _, v := range in.Specs {
			if v.ValueVi = strings.TrimSpace(v.ValueVi); v.ValueVi == "" {
				continue
			}
			n, err := q.AddRoomSpec(ctx, repo.AddRoomSpecParams{RoomID: id, LookupID: v.LookupID, ValueVi: v.ValueVi, ValueEn: strings.TrimSpace(v.ValueEn)})
			if err != nil {
				return Log{}, err
			}
			if n == 0 {
				return Log{}, apperr.Bad("Có thông số không còn trong danh mục. Hãy tải lại trang.")
			}
		}
		return Log{Action: "UPDATE", Entity: "rooms", EntityID: id, Summary: "Sửa thông số, tiện ích phòng " + room.RoomNumber}, nil
	})
}

// ───────────── Tình trạng do nhân viên đặt ─────────────

type RoomStatusInput struct {
	StatusID *int64 `json:"status_id"` // null là bỏ tình trạng đang đặt
	Note     string `json:"note" binding:"max=300"`
}

func (s *Service) SetRoomStatus(ctx context.Context, actor *Actor, id int64, in RoomStatusInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, id)
		if err != nil {
			return Log{}, err
		}
		log := Log{Action: "ROOM_STATUS", Entity: "rooms", EntityID: id, Summary: "Bỏ tình trạng đặt tay của phòng " + room.RoomNumber}
		if in.StatusID != nil {
			l, err := q.GetLookup(ctx, *in.StatusID)
			// Bốn tình trạng hệ thống suy ra từ đặt phòng, dọn phòng, khóa phòng nên không đặt tay.
			if err != nil || l.Kind != "ROOM_STATUS" || l.IsSystem || !l.IsActive {
				return Log{}, apperr.Field("status_id", "Tình trạng này không chọn được.")
			}
			log.Summary = "Phòng " + room.RoomNumber + ": " + l.NameVi
		} else {
			in.Note = ""
		}
		return log, q.SetRoomStatus(ctx, repo.SetRoomStatusParams{ID: id, StatusID: in.StatusID, StatusNote: in.Note})
	})
}

// roomWarnings hỏi lại khi phòng chưa sẵn sàng đón khách.
func roomWarnings(ctx context.Context, q *repo.Queries, room repo.Room) ([]string, error) {
	var why []string
	if room.CleanStatus == "DIRTY" {
		why = append(why, "chưa dọn")
	}
	if room.StatusID != nil {
		if l, err := q.GetLookup(ctx, *room.StatusID); err != nil {
			return nil, err
		} else if l.WarnCheckIn {
			why = append(why, "đang ở tình trạng “"+l.NameVi+"”")
		}
	}
	if len(why) == 0 {
		return nil, nil
	}
	return []string{"Phòng " + room.RoomNumber + " " + strings.Join(why, ", ") + "."}, nil
}

// ───────────── Ảnh phòng ─────────────

const (
	minPhotoWidth, minPhotoHeight = 1024, 683 // mức tối thiểu Airbnb yêu cầu
	maxPhotoPixels                = 50_000_000
	maxRoomPhotos                 = 40
	largePhoto, smallPhoto        = 2048, 720
)

type sitePicture struct {
	id, smallID  string
	large, small []byte
	size         image.Point
}

// storePicture vẽ lại ảnh thành JPEG hai cỡ rồi cất vào kho. Vẽ lại cũng bỏ luôn dữ liệu ẩn như tọa độ GPS, vì ảnh này công khai.
// undo xóa hai file vừa cất, gọi khi ghi database không thành.
func (s *Service) storePicture(ctx context.Context, body io.Reader, minWidth, minHeight int) (p sitePicture, undo func(), err error) {
	limit := s.cfg.Storage.MaxUploadMB << 20
	data, err := io.ReadAll(io.LimitReader(body, limit+1))
	if err != nil {
		return p, nil, err
	}
	if int64(len(data)) > limit {
		return p, nil, apperr.Bad(fmt.Sprintf("Ảnh quá lớn, tối đa %d MB.", s.cfg.Storage.MaxUploadMB))
	}
	head, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return p, nil, apperr.Bad("Ảnh phải là JPG, PNG hoặc WebP.")
	}
	if head.Width*head.Height > maxPhotoPixels {
		return p, nil, apperr.Bad("Ảnh có quá nhiều điểm ảnh. Hãy thu nhỏ rồi tải lại.")
	}
	if max(head.Width, head.Height) < minWidth || min(head.Width, head.Height) < minHeight {
		return p, nil, apperr.Bad(fmt.Sprintf("Ảnh %d × %d quá nhỏ, lên trang giới thiệu sẽ bị mờ. Cần ít nhất %d × %d.", head.Width, head.Height, minWidth, minHeight))
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return p, nil, apperr.Bad("Ảnh bị hỏng, không đọc được.")
	}
	var e1, e2 error
	p.large, p.size, e1 = resize(img, largePhoto, 84)
	p.small, _, e2 = resize(img, smallPhoto, 78)
	if err := errors.Join(e1, e2); err != nil {
		return p, nil, err
	}
	p.id, p.smallID = uuid.NewString(), uuid.NewString()
	undo = func() {
		for _, f := range []string{p.id, p.smallID} {
			_ = s.store.Delete(context.WithoutCancel(ctx), f)
		}
	}
	if err := errors.Join(s.store.Put(ctx, p.id, s.files.Seal(p.large, p.id)), s.store.Put(ctx, p.smallID, s.files.Seal(p.small, p.smallID))); err != nil {
		undo()
		return p, nil, err
	}
	return p, undo, nil
}

func (s *Service) AddRoomPhoto(ctx context.Context, actor *Actor, roomID int64, body io.Reader) error {
	photos, err := s.q.ListRoomPhotos(ctx, roomID)
	if err != nil {
		return err
	}
	if len(photos) >= maxRoomPhotos {
		return apperr.Bad(fmt.Sprintf("Mỗi phòng tối đa %d ảnh. Hãy xóa bớt ảnh cũ.", maxRoomPhotos))
	}
	p, undo, err := s.storePicture(ctx, body, minPhotoWidth, minPhotoHeight)
	if err != nil {
		return err
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, roomID)
		if err != nil {
			return Log{}, err
		}
		add := func(id, kind string, data []byte) error {
			return q.InsertRoomFile(ctx, repo.InsertRoomFileParams{ID: id, RoomID: &roomID, Kind: kind, Mime: "image/jpeg", Size: int64(len(data))})
		}
		if err := errors.Join(add(p.id, "ROOM", p.large), add(p.smallID, "ROOM_SMALL", p.small)); err != nil {
			return Log{}, err
		}
		return Log{Action: "UPLOAD", Entity: "room_photos", EntityID: roomID, Summary: "Thêm ảnh phòng " + room.RoomNumber},
			q.InsertRoomPhoto(ctx, repo.InsertRoomPhotoParams{ID: p.id, SmallID: p.smallID, RoomID: roomID, Width: int32(p.size.X), Height: int32(p.size.Y)})
	})
	if err != nil {
		undo()
	}
	return err
}

func resize(src image.Image, limit, quality int) ([]byte, image.Point, error) {
	size := src.Bounds().Size()
	if longest := max(size.X, size.Y); longest > limit {
		size = image.Pt(max(1, size.X*limit/longest), max(1, size.Y*limit/longest))
	}
	dst := image.NewRGBA(image.Rectangle{Max: size})
	draw.Draw(dst, dst.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src) // PNG trong suốt thành nền trắng
	xdraw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Over, nil)
	var b bytes.Buffer
	err := jpeg.Encode(&b, dst, &jpeg.Options{Quality: quality})
	return b.Bytes(), size, err
}

type RoomPhotosInput struct {
	Items []struct {
		ID        string `json:"id" binding:"required,uuid"`
		CaptionVi string `json:"caption_vi" binding:"max=200"`
		CaptionEn string `json:"caption_en" binding:"max=200"`
		TagID     *int64 `json:"tag_id"`
	} `json:"items" binding:"required,max=100,dive"`
}

// SaveRoomPhotos lưu thứ tự và chú thích. Ảnh đứng đầu là ảnh bìa.
func (s *Service) SaveRoomPhotos(ctx context.Context, actor *Actor, roomID int64, in RoomPhotosInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		room, err := q.LockRoom(ctx, roomID)
		if err != nil {
			return Log{}, err
		}
		for i, p := range in.Items {
			if p.TagID != nil {
				if l, err := q.GetLookup(ctx, *p.TagID); err != nil || l.Kind != "PHOTO_TAG" {
					return Log{}, apperr.Bad("Khu vực trong ảnh không đúng.")
				}
			}
			n, err := q.UpdateRoomPhoto(ctx, repo.UpdateRoomPhotoParams{ID: p.ID, RoomID: roomID, Position: int32(i + 1), CaptionVi: p.CaptionVi, CaptionEn: p.CaptionEn, TagID: p.TagID})
			if err = stale(n, err); err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "UPDATE", Entity: "room_photos", EntityID: roomID, Summary: "Sắp xếp ảnh phòng " + room.RoomNumber}, nil
	})
}

func (s *Service) DeleteRoomPhoto(ctx context.Context, actor *Actor, id string) error {
	if uuid.Validate(id) != nil {
		return apperr.NotFound
	}
	var p repo.GetRoomPhotoRow
	err := s.write(ctx, actor, func(q *repo.Queries) (_ Log, err error) {
		if p, err = q.GetRoomPhoto(ctx, id); err != nil {
			return Log{}, err
		}
		return Log{Action: "DELETE", Entity: "room_photos", EntityID: p.RoomID, Summary: "Xóa một ảnh phòng " + p.RoomNumber}, q.DeleteRoomFiles(ctx, repo.DeleteRoomFilesParams{ID: p.ID, SmallID: p.SmallID})
	})
	if err == nil {
		err = errors.Join(s.store.Delete(ctx, p.ID), s.store.Delete(ctx, p.SmallID))
	}
	return err
}

// OpenRoomPhoto: khách vãng lai chỉ xem được ảnh của phòng đang hiện trên trang giới thiệu.
func (s *Service) OpenRoomPhoto(ctx context.Context, id string, publicOnly bool) ([]byte, string, error) {
	if uuid.Validate(id) != nil {
		return nil, "", apperr.NotFound
	}
	f, err := s.q.GetRoomFile(ctx, id)
	if err != nil {
		return nil, "", err
	}
	if publicOnly && !f.IsPublic {
		return nil, "", apperr.NotFound
	}
	return s.openPicture(ctx, f.ID, f.Mime)
}

func (s *Service) openPicture(ctx context.Context, id, mime string) ([]byte, string, error) {
	sealed, err := s.store.Get(ctx, id)
	if errors.Is(err, storage.ErrNotExist) {
		return nil, "", apperr.NotFound
	}
	if err != nil {
		return nil, "", err
	}
	data, err := s.files.Open(sealed, id)
	return data, mime, err
}

// ───────────── Phòng trên trang giới thiệu ─────────────

type PublicName struct {
	Vi   string `json:"vi"`
	En   string `json:"en"`
	Icon string `json:"icon,omitempty"`
	I18n Texts  `json:"i18n,omitempty"`
}
type PublicSpec struct {
	Name     PublicName `json:"name"`
	ValueVi  string     `json:"value_vi"`
	ValueEn  string     `json:"value_en"`
	Unit     string     `json:"unit"`
	I18n     Texts      `json:"i18n,omitempty"`
	UnitI18n Texts      `json:"unit_i18n,omitempty"`
}
type PublicPhoto struct {
	ID        string      `json:"id"`
	SmallID   string      `json:"small_id"`
	CaptionVi string      `json:"caption_vi"`
	CaptionEn string      `json:"caption_en"`
	Tag       *PublicName `json:"tag"`
	I18n      Texts       `json:"i18n,omitempty"`
	Width     int32       `json:"width"`
	Height    int32       `json:"height"`
}
type PublicGroup struct {
	Name  PublicName   `json:"name"`
	Items []PublicName `json:"items"`
}

// PublicRoom KHÔNG có tình trạng, lịch, lý do sửa chữa hay ghi chú: người lạ không được biết phòng nào đang trống.
type PublicRoom struct {
	ID               int64            `json:"id"`
	Slug             string           `json:"slug"`
	SeoTitleVi       string           `json:"seo_title_vi"`
	SeoTitleEn       string           `json:"seo_title_en"`
	SeoDescriptionVi string           `json:"seo_description_vi"`
	SeoDescriptionEn string           `json:"seo_description_en"`
	RoomNumber       string           `json:"room_number"`
	Floor            int32            `json:"floor"`
	Position         int32            `json:"position"`
	RoomType         PublicName       `json:"room_type"`
	AreaM2           int32            `json:"area_m2"`
	MaxGuests        int32            `json:"max_guests"`
	DailyPrice       int64            `json:"daily_price"`
	WeekendPrice     int64            `json:"weekend_price"`
	MonthlyPrice     int64            `json:"monthly_price"`
	DescriptionVi    string           `json:"description_vi"`
	DescriptionEn    string           `json:"description_en"`
	Photos           []PublicPhoto    `json:"photos"`
	Specs            []PublicSpec     `json:"specs"`
	Amenities        []PublicGroup    `json:"amenities"`
	Services         []RoomService    `json:"services"`
	Events           []PublicEvent    `json:"events"` // ngày có giá sự kiện, trong 12 tháng tới
	I18n             map[string]Texts `json:"i18n"`
}

type RoomService struct {
	Name    PublicName `json:"name"`
	Price   int64      `json:"price"`
	Unit    string     `json:"unit"`
	Monthly bool       `json:"monthly"`
	Icon    string     `json:"icon"`
}

type PublicEvent struct {
	Name string  `json:"name"`
	From day.Day `json:"from_date"`
	To   day.Day `json:"to_date"`
	Min  int64   `json:"min_price"`
	Max  int64   `json:"max_price"`
}

func (s *Service) PublicRooms(ctx context.Context) ([]PublicRoom, error) {
	return cache.Get(ctx, s.Cache, "public-rooms2:"+string(day.Today()), func() ([]PublicRoom, error) { return s.loadPublicRooms(ctx) })
}

func (s *Service) loadPublicRooms(ctx context.Context) ([]PublicRoom, error) {
	rooms, e1 := s.q.ListRooms(ctx)
	lookups, e2 := s.q.ListLookups(ctx)
	owned, e3 := s.q.ListRoomAmenities(ctx)
	tr, e4 := s.translations(ctx)
	services, e5 := s.q.ListServices(ctx)
	today := day.Today()
	events, e6 := s.q.UpcomingEventPrices(ctx, repo.UpcomingEventPricesParams{FromDate: today, ToDate: today.AddMonths(12)})
	if err := errors.Join(e1, e2, e3, e4, e5, e6); err != nil {
		return nil, err
	}
	key := func(id int64) string { return strconv.FormatInt(id, 10) }
	name := func(l repo.Lookup) PublicName {
		return PublicName{l.NameVi, l.NameEn, l.Icon, tr.of("lookups", key(l.ID), "name")}
	}
	byID := map[int64]repo.Lookup{}
	for _, l := range lookups {
		byID[l.ID] = l
	}
	has := map[[2]int64]bool{}
	for _, a := range owned {
		has[[2]int64{a.RoomID, a.LookupID}] = true
	}
	out := []PublicRoom{}
	for _, r := range rooms {
		if !r.IsPublic {
			continue
		}
		v := PublicRoom{ID: r.ID, Slug: strings.ToLower(url.PathEscape(r.RoomNumber)), SeoTitleVi: r.SeoTitleVi, SeoTitleEn: r.SeoTitleEn, SeoDescriptionVi: r.SeoDescriptionVi, SeoDescriptionEn: r.SeoDescriptionEn, RoomNumber: r.RoomNumber, Floor: r.Floor, Position: r.Position, RoomType: PublicName{Vi: r.RoomType}, AreaM2: r.AreaM2, MaxGuests: r.MaxGuests, DailyPrice: r.DailyPrice,
			WeekendPrice: r.WeekendPrice, MonthlyPrice: r.MonthlyPrice, DescriptionVi: r.DescriptionVi, DescriptionEn: r.DescriptionEn, Photos: []PublicPhoto{}, Specs: []PublicSpec{}, Amenities: []PublicGroup{}, Services: []RoomService{}, Events: []PublicEvent{}, I18n: map[string]Texts{}}
		for _, x := range services {
			if x.IsActive && x.IsPublic && (len(x.RoomIds) == 0 || slices.Contains(x.RoomIds, r.ID)) {
				v.Services = append(v.Services, RoomService{Name: PublicName{Vi: x.NameVi, En: x.NameEn}, Price: x.Price, Unit: x.Unit, Monthly: x.Billing == "MONTHLY", Icon: x.Icon})
			}
		}
		for _, e := range events {
			if e.RoomID == r.ID {
				v.Events = append(v.Events, PublicEvent{e.Name, e.FromDate, e.ToDate, e.MinPrice, e.MaxPrice})
			}
		}
		for _, f := range []string{"description", "seo_title", "seo_description"} {
			if x := tr.of("rooms", key(r.ID), f); x != nil {
				v.I18n[f] = x
			}
		}
		for _, g := range lookups {
			switch g.Kind {
			case "ROOM_TYPE":
				if g.NameVi == r.RoomType {
					v.RoomType = name(g)
				}
			case "AMENITY_GROUP":
				group := PublicGroup{Name: name(g)}
				for _, a := range lookups {
					if a.ParentID != nil && *a.ParentID == g.ID && a.IsActive && a.IsPublic && has[[2]int64{r.ID, a.ID}] {
						group.Items = append(group.Items, name(a))
					}
				}
				if len(group.Items) > 0 {
					v.Amenities = append(v.Amenities, group)
				}
			}
		}
		specs, e1 := s.q.ListRoomSpecs(ctx, r.ID)
		photos, e2 := s.q.ListRoomPhotos(ctx, r.ID)
		if err := errors.Join(e1, e2); err != nil {
			return nil, err
		}
		for _, x := range specs {
			if l := byID[x.LookupID]; l.IsActive && l.IsPublic {
				v.Specs = append(v.Specs, PublicSpec{name(l), x.ValueVi, x.ValueEn, l.Unit, tr.of("rooms", key(r.ID), specField(l.ID)), tr.of("lookups", key(l.ID), "unit")})
			}
		}
		for _, p := range photos {
			photo := PublicPhoto{ID: p.ID, SmallID: p.SmallID, CaptionVi: p.CaptionVi, CaptionEn: p.CaptionEn, Width: p.Width, Height: p.Height, I18n: tr.of("room_photos", p.ID, "caption")}
			if p.TagID != nil {
				photo.Tag = ptr(name(byID[*p.TagID]))
			}
			v.Photos = append(v.Photos, photo)
		}
		out = append(out, v)
	}
	return out, nil
}

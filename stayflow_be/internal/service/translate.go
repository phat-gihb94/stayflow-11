package service

import (
	"context"
	"errors"
	"strconv"
	"strings"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// ───────────── Bản dịch của trang giới thiệu ─────────────

// Texts là bản dịch của một câu theo mã ngôn ngữ, ví dụ {"ko": "...", "ru": "..."}.
type Texts map[string]string

// Pick chọn câu theo thứ tự: bản dịch, tiếng Anh, tiếng Việt.
func (t Texts) Pick(lang, vi, en string) string {
	if lang != "vi" {
		if x := t[lang]; x != "" && lang != "en" {
			return x
		}
		if en != "" {
			return en
		}
	}
	return vi
}

type translations map[[3]string]Texts

func (t translations) of(entity, id, field string) Texts { return t[[3]string{entity, id, field}] }

func (s *Service) translations(ctx context.Context) (translations, error) {
	rows, err := s.q.ListTranslations(ctx)
	out := translations{}
	for _, r := range rows {
		k := [3]string{r.Entity, r.EntityID, r.Field}
		if out[k] == nil {
			out[k] = Texts{}
		}
		out[k][r.Lang] = r.Text
	}
	return out, err
}

type Language struct {
	Code    string `json:"code"`
	Country string `json:"country"`
}

func languages(lookups []repo.Lookup) []Language {
	out := []Language{}
	for _, l := range lookups {
		if l.Kind == "LANGUAGE" && l.IsActive {
			out = append(out, Language{l.Code, l.Icon})
		}
	}
	return out
}

type TranslationItem struct {
	Entity   string `json:"entity"`
	EntityID string `json:"entity_id"`
	Field    string `json:"field"`
	Group    string `json:"group"`
	Label    string `json:"label"`
	Vi       string `json:"vi"`
	En       string `json:"en"`
	Text     string `json:"text"`
	Outdated bool   `json:"outdated"` // câu gốc đã đổi sau khi dịch
}

func (i TranslationItem) source() string {
	if i.En != "" {
		return i.En
	}
	return i.Vi
}

type TranslationQuery struct {
	Lang string `form:"lang" binding:"required,max=10"`
}

// Translations liệt kê mọi câu khách đọc được, kèm bản dịch của một thứ tiếng.
func (s *Service) Translations(ctx context.Context, _ *Actor, in TranslationQuery) ([]TranslationItem, error) {
	return translatable(ctx, s.q, in.Lang)
}

func translatable(ctx context.Context, q *repo.Queries, lang string) ([]TranslationItem, error) {
	site, e1 := q.GetSite(ctx)
	rooms, e2 := q.ListRooms(ctx)
	photos, e3 := q.AllRoomPhotos(ctx)
	specs, e4 := q.AllRoomSpecs(ctx)
	lookups, e5 := q.ListLookups(ctx)
	rows, e6 := q.ListTranslations(ctx)
	faqs, e7 := q.ListFaqs(ctx)
	posts, e8 := q.AllPosts(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6, e7, e8); err != nil {
		return nil, err
	}
	saved := map[[3]string]repo.Translation{}
	for _, r := range rows {
		if r.Lang == lang {
			saved[[3]string{r.Entity, r.EntityID, r.Field}] = r
		}
	}
	out := []TranslationItem{}
	add := func(entity, id, field, group, label, vi, en string) {
		if vi == "" && en == "" {
			return
		}
		i := TranslationItem{Entity: entity, EntityID: id, Field: field, Group: group, Label: label, Vi: vi, En: en}
		if t, ok := saved[[3]string{entity, id, field}]; ok {
			i.Text, i.Outdated = t.Text, t.Source != i.source()
		}
		out = append(out, i)
	}
	const page = "Trang giới thiệu"
	add("site_content", "1", "title", page, "Câu giới thiệu lớn", site.TitleVi, site.TitleEn)
	add("site_content", "1", "intro", page, "Đoạn giới thiệu", site.IntroVi, site.IntroEn)
	add("site_content", "1", "daily_terms", page, "Thuê theo đêm", site.DailyTermsVi, site.DailyTermsEn)
	add("site_content", "1", "monthly_terms", page, "Thuê theo tháng", site.MonthlyTermsVi, site.MonthlyTermsEn)
	add("site_content", "1", "house_rules", page, "Nội quy", site.HouseRulesVi, site.HouseRulesEn)
	add("site_content", "1", "nearby", page, "Xung quanh", site.NearbyVi, site.NearbyEn)
	add("site_content", "1", "about_title", "Về chúng tôi", "Câu mở đầu", site.AboutTitleVi, site.AboutTitleEn)
	add("site_content", "1", "about", "Về chúng tôi", "Nội dung", site.AboutVi, site.AboutEn)
	for _, f := range faqs {
		if id := strconv.FormatInt(f.ID, 10); f.IsShown {
			add("faqs", id, "question", "Câu hỏi hay gặp", "Câu hỏi", f.QuestionVi, f.QuestionEn)
			add("faqs", id, "answer", "Câu hỏi hay gặp", "Trả lời", f.AnswerVi, f.AnswerEn)
		}
	}
	for _, p := range posts {
		if id, group := strconv.FormatInt(p.ID, 10), "Bài viết: "+p.TitleVi; p.IsPublished {
			add("posts", id, "title", group, "Tên bài", p.TitleVi, p.TitleEn)
			add("posts", id, "excerpt", group, "Tóm tắt", p.ExcerptVi, p.ExcerptEn)
			add("posts", id, "body", group, "Nội dung", p.BodyVi, p.BodyEn)
		}
	}
	add("site_content", "1", "seo_title", page, "Tiêu đề trên Google", site.SeoTitleVi, site.SeoTitleEn)
	add("site_content", "1", "seo_description", page, "Mô tả trên Google", site.SeoDescriptionVi, site.SeoDescriptionEn)
	names := map[int64]string{}
	for _, l := range lookups {
		names[l.ID] = l.NameVi
	}
	for _, r := range rooms {
		id, group := strconv.FormatInt(r.ID, 10), "Phòng "+r.RoomNumber
		add("rooms", id, "description", group, "Mô tả", r.DescriptionVi, r.DescriptionEn)
		add("rooms", id, "seo_title", group, "Tiêu đề trên Google", r.SeoTitleVi, r.SeoTitleEn)
		add("rooms", id, "seo_description", group, "Mô tả trên Google", r.SeoDescriptionVi, r.SeoDescriptionEn)
		for _, x := range specs {
			if x.RoomID == r.ID {
				add("rooms", id, specField(x.LookupID), group, names[x.LookupID], x.ValueVi, x.ValueEn)
			}
		}
		for _, p := range photos {
			if p.RoomID == r.ID {
				add("room_photos", p.ID, "caption", group, "Chú thích ảnh", p.CaptionVi, p.CaptionEn)
			}
		}
	}
	for _, k := range []struct{ kind, group string }{{"ROOM_TYPE", "Loại phòng"}, {"SPEC", "Thông số"}, {"AMENITY_GROUP", "Nhóm tiện ích"}, {"AMENITY", "Tiện ích"}, {"PHOTO_TAG", "Khu vực trong ảnh"}, {"CONTACT", "Kênh liên lạc"}} {
		for _, l := range lookups {
			if l.Kind == k.kind && l.IsActive && l.IsPublic {
				id := strconv.FormatInt(l.ID, 10)
				add("lookups", id, "name", k.group, "Tên", l.NameVi, l.NameEn)
				add("lookups", id, "unit", k.group, "Đơn vị của “"+l.NameVi+"”", l.Unit, "")
			}
		}
	}
	return out, nil
}

func specField(lookupID int64) string { return "spec:" + strconv.FormatInt(lookupID, 10) }

type SaveTranslationsInput struct {
	Lang  string `json:"lang" binding:"required,max=10"`
	Items []struct {
		Entity   string `json:"entity" binding:"required"`
		EntityID string `json:"entity_id" binding:"required"`
		Field    string `json:"field" binding:"required"`
		Text     string `json:"text" binding:"max=20000"` // để trống là bỏ bản dịch, trang sẽ dùng tiếng Anh
	} `json:"items" binding:"required,min=1,max=500,dive"`
}

func (s *Service) SaveTranslations(ctx context.Context, actor *Actor, in SaveTranslationsInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		l, err := q.GetLookupByCode(ctx, repo.GetLookupByCodeParams{Kind: "LANGUAGE", Code: in.Lang})
		if err != nil || in.Lang == "vi" || in.Lang == "en" {
			return Log{}, apperr.Bad("Không dịch được sang thứ tiếng này. Tiếng Việt và tiếng Anh sửa ngay ở từng màn hình.")
		}
		list, err := translatable(ctx, q, in.Lang)
		if err != nil {
			return Log{}, err
		}
		known := map[[3]string]string{}
		for _, i := range list {
			known[[3]string{i.Entity, i.EntityID, i.Field}] = i.source()
		}
		for _, i := range in.Items {
			source, ok := known[[3]string{i.Entity, i.EntityID, i.Field}]
			if !ok {
				return Log{}, apperr.Bad("Có câu gốc vừa bị xóa. Hãy tải lại trang.")
			}
			if text := strings.TrimSpace(i.Text); text == "" {
				err = q.DeleteTranslation(ctx, repo.DeleteTranslationParams{Entity: i.Entity, EntityID: i.EntityID, Field: i.Field, Lang: in.Lang})
			} else {
				err = q.SaveTranslation(ctx, repo.SaveTranslationParams{Entity: i.Entity, EntityID: i.EntityID, Field: i.Field, Lang: in.Lang, Text: text, Source: source})
			}
			if err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "UPDATE", Entity: "translations", Summary: "Sửa bản dịch cho khách " + l.NameVi + ", " + strconv.Itoa(len(in.Items)) + " câu"}, nil
	})
}

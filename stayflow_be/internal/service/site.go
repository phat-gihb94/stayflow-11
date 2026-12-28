package service

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// ───────────── Nội dung và SEO trang giới thiệu ─────────────

func (s *Service) GetSite(ctx context.Context, _ *Actor) (repo.SiteContent, error) {
	return s.q.GetSite(ctx)
}

type SiteInput struct {
	TitleVi          string  `json:"title_vi" binding:"required,max=120"`
	TitleEn          string  `json:"title_en" binding:"max=120"`
	IntroVi          string  `json:"intro_vi" binding:"max=2000"`
	IntroEn          string  `json:"intro_en" binding:"max=2000"`
	DailyTermsVi     string  `json:"daily_terms_vi" binding:"max=2000"`
	DailyTermsEn     string  `json:"daily_terms_en" binding:"max=2000"`
	MonthlyTermsVi   string  `json:"monthly_terms_vi" binding:"max=2000"`
	MonthlyTermsEn   string  `json:"monthly_terms_en" binding:"max=2000"`
	HouseRulesVi     string  `json:"house_rules_vi" binding:"max=4000"`
	HouseRulesEn     string  `json:"house_rules_en" binding:"max=4000"`
	SeoTitleVi       string  `json:"seo_title_vi" binding:"max=120"`
	SeoTitleEn       string  `json:"seo_title_en" binding:"max=120"`
	SeoDescriptionVi string  `json:"seo_description_vi" binding:"max=300"`
	SeoDescriptionEn string  `json:"seo_description_en" binding:"max=300"`
	CoverPhotoID     *string `json:"cover_photo_id" binding:"omitempty,uuid"`
	SiteUrl          string  `json:"site_url" binding:"omitempty,http_url,max=200"`
	GoogleCode       string  `json:"google_code" binding:"max=100"`
	AllowIndex       bool    `json:"allow_index"`
	NearbyVi         string  `json:"nearby_vi" binding:"max=4000"`
	NearbyEn         string  `json:"nearby_en" binding:"max=4000"`
	AboutTitleVi     string  `json:"about_title_vi" binding:"max=160"`
	AboutTitleEn     string  `json:"about_title_en" binding:"max=160"`
	AboutVi          string  `json:"about_vi" binding:"max=6000"`
	AboutEn          string  `json:"about_en" binding:"max=6000"`
}

func (s *Service) SaveSite(ctx context.Context, actor *Actor, in SiteInput) error {
	in.SiteUrl = strings.TrimRight(in.SiteUrl, "/")
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if in.CoverPhotoID != nil {
			if _, err := q.GetRoomPhoto(ctx, *in.CoverPhotoID); err != nil {
				return Log{}, apperr.Field("cover_photo_id", "Ảnh này không còn. Hãy chọn ảnh khác.")
			}
		}
		return Log{Action: "UPDATE", Entity: "site_content", EntityID: 1, Summary: "Sửa nội dung trang giới thiệu"}, q.UpdateSite(ctx, repo.UpdateSiteParams(in))
	})
}

type PublicLink struct {
	Name string `json:"name"`
	Icon string `json:"icon"`
	URL  string `json:"url"`
}

// PublicContact là một kênh khách chọn để được liên hệ lại. Input: PHONE, EMAIL hoặc ACCOUNT.
type PublicContact struct {
	Code  string     `json:"code"`
	Name  PublicName `json:"name"`
	Input string     `json:"input"`
}

// Public là thông tin cho trang giới thiệu. Chỉ liệt kê đúng những gì được phép công khai.
type Public struct {
	Name            string            `json:"name"`
	Address         string            `json:"address"`
	Phone           string            `json:"phone"`
	Zalo            string            `json:"zalo"`
	Email           string            `json:"email"`
	CheckInTime     string            `json:"check_in_time"`
	CheckOutTime    string            `json:"check_out_time"`
	MapURL          string            `json:"map_url"`
	Cover           *PublicPhoto      `json:"cover"`
	Site            repo.SiteContent  `json:"site"`
	Channels        []PublicLink      `json:"channels"`
	Socials         []PublicLink      `json:"socials"`
	Contacts        []PublicContact   `json:"contacts"`
	Faqs            []PublicFaq       `json:"faqs"`
	HasPosts        bool              `json:"has_posts"` // chưa có bài nào thì menu không hiện Blog
	Languages       []Language        `json:"languages"`
	I18n            map[string]Texts  `json:"i18n"`
	TaxMode         string            `json:"tax_mode"`
	Photos          []PublicSitePhoto `json:"photos"`
	LogoID          string            `json:"logo_id"` // trống thì phiếu in dùng logo của app
	RequestKeepDays int               `json:"request_keep_days"`
}

func (s *Service) Public(ctx context.Context) (*Public, error) {
	return cache.Get(ctx, s.Cache, "public", func() (*Public, error) { return s.loadPublic(ctx) })
}

func (s *Service) loadPublic(ctx context.Context) (*Public, error) {
	c, e1 := s.q.GetSettings(ctx)
	site, e2 := s.q.GetSite(ctx)
	info, e3 := s.q.GetGuestInfo(ctx)
	lookups, e4 := s.q.ListLookups(ctx)
	tr, e5 := s.translations(ctx)
	cfg, e6 := s.config(ctx)
	photos, e7 := s.q.ListSitePhotos(ctx)
	faqs, e8 := s.q.ListFaqs(ctx)
	posts, e9 := s.q.CountPublishedPosts(ctx)
	slides, e10 := s.q.ListSiteSlides(ctx)
	if err := errors.Join(e1, e2, e3, e4, e5, e6, e7, e8, e9, e10); err != nil {
		return nil, err
	}
	p := &Public{Name: c.PropertyName, Address: c.PropertyAddress, Phone: c.ContactPhone, Zalo: c.ContactZalo, Email: c.ContactEmail, CheckInTime: c.CheckInTime, CheckOutTime: c.CheckOutTime,
		MapURL: info.MapUrl, Site: site, Channels: []PublicLink{}, Socials: []PublicLink{}, Contacts: []PublicContact{}, Faqs: publicFaqs(faqs, tr), HasPosts: posts > 0, Languages: languages(lookups), TaxMode: cfg["tax.mode"], Photos: publicSitePhotos(photos, slides), RequestKeepDays: cfg.days("request.keep_days"), I18n: map[string]Texts{}}
	for _, x := range photos {
		if x.Slot == logoSlot && x.PhotoID != nil {
			p.LogoID = *x.PhotoID
		}
	}
	for k, v := range tr {
		if k[0] == "site_content" {
			p.I18n[k[2]] = v
		}
	}
	for _, l := range lookups {
		link := PublicLink{l.NameVi, l.Icon, l.Url}
		switch {
		case !l.IsActive:
		case l.Kind == "CHANNEL":
			p.Channels = append(p.Channels, link)
		case l.Kind == "SOCIAL":
			p.Socials = append(p.Socials, link)
		case l.Kind == "CONTACT":
			p.Contacts = append(p.Contacts, PublicContact{l.Code, PublicName{l.NameVi, l.NameEn, l.Icon, tr.of("lookups", strconv.FormatInt(l.ID, 10), "name")}, l.Input})
		}
	}
	if site.CoverPhotoID != nil {
		if f, err := s.q.GetRoomPhoto(ctx, *site.CoverPhotoID); err == nil {
			if open, err := s.q.GetRoomFile(ctx, f.ID); err == nil && open.IsPublic {
				p.Cover = &PublicPhoto{ID: f.ID, SmallID: f.SmallID, CaptionVi: f.CaptionVi, CaptionEn: f.CaptionEn, Width: f.Width, Height: f.Height, I18n: tr.of("room_photos", f.ID, "caption")}
			}
		}
	}
	return p, nil
}

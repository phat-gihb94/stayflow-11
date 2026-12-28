// Package web phục vụ giao diện đã build và viết sẵn nội dung cùng thẻ SEO cho các trang công khai,
// để Google, Zalo, Facebook đọc được mà không cần chạy JavaScript.
package web

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"html/template"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
)

type site struct {
	dir string
	s   *service.Service
}

// Các trang của ứng dụng: có thật nhưng không cho lên Google.
var appPage = regexp.MustCompile(`^/(manage|print)(/|$)|^/(login|two-step|change-password|stay)$`)

const csp = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"

func New(dir string, s *service.Service) gin.HandlerFunc {
	w := &site{dir, s}
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead || strings.HasPrefix(c.Request.URL.Path, "/api/") {
			return
		}
		if w.serve(c) {
			c.Abort()
		}
	}
}

func (w *site) serve(c *gin.Context) bool {
	p := path.Clean("/" + c.Request.URL.Path)
	switch p {
	case "/robots.txt":
		w.robots(c)
		return true
	case "/sitemap.xml":
		w.sitemap(c)
		return true
	}
	if w.dir == "" {
		return false
	}
	if p != "/" && p != "/index.html" {
		file := filepath.Join(w.dir, filepath.FromSlash(p)) // p đã làm sạch nên không ra khỏi thư mục
		if fi, err := os.Stat(file); err == nil && !fi.IsDir() {
			cache := "public, max-age=3600"
			if strings.HasPrefix(p, "/assets/") { // tên file có mã theo nội dung
				cache = "public, max-age=31536000, immutable"
			}
			c.Header("Cache-Control", cache)
			c.File(file)
			return true
		}
	}
	shell, err := os.ReadFile(filepath.Join(w.dir, "index.html"))
	if err != nil {
		return false
	}
	code, pg := w.page(c, p)
	html, err := render(shell, pg)
	if err != nil {
		zap.L().Error("dựng trang web lỗi", zap.Error(err))
		html = shell
	}
	c.Header("Content-Security-Policy", csp)
	c.Header("Cache-Control", "no-cache")
	c.Data(code, "text/html; charset=utf-8", html)
	return true
}

type page struct {
	Article                                                      bool // bài viết: mạng xã hội hiện kiểu bài báo
	Lang, Title, Description, Canonical, Image, ImageAlt, Google string
	NoIndex                                                      bool
	Alternates                                                   []alternate
	Data                                                         any
	Heading, Intro                                               string
	Lines                                                        []string
	Links                                                        []link
}

// Locale là mã ngôn ngữ theo cách viết của Facebook.
func (p page) Locale() string {
	return map[string]string{"vi": "vi_VN", "en": "en_US", "ko": "ko_KR", "zh-Hans": "zh_CN", "es": "es_ES", "ru": "ru_RU"}[p.Lang]
}

type alternate struct{ Lang, URL string }
type link struct{ Text, URL string }

// say dịch câu có sẵn trong code. Câu người dùng nhập thì dùng Texts.Pick.
func say(lang, vi, en string) string { return service.Texts(words[en]).Pick(lang, vi, en) }

func name(lang string, n service.PublicName) string { return n.I18n.Pick(lang, n.Vi, n.En) }

func homePath(lang string) string {
	if lang == "vi" {
		return "/"
	}
	return "/" + lang
}

func roomPath(lang, slug string) string {
	if lang == "vi" {
		return "/phong/" + slug
	}
	return "/" + lang + "/rooms/" + slug
}

// Các trang ngoài trang chủ và trang phòng. Tiếng Việt có tên riêng, các thứ tiếng khác dùng chung tên tiếng Anh sau mã ngôn ngữ.
var sitePages = map[string]string{"about": "/ve-chung-toi", "faq": "/cau-hoi-thuong-gap", "blog": "/blog"}

func sitePath(lang, key string) string {
	if lang == "vi" {
		return sitePages[key]
	}
	return "/" + lang + "/" + key
}

func postPath(lang, slug string) string { return sitePath(lang, "blog") + "/" + slug }

// Địa chỉ trang công khai: "/", "/ko", "/phong/p201", "/ko/rooms/p201", "/ko/about", "/blog/ten-bai".
var publicPage = regexp.MustCompile(`^/(?:index\.html|phong/([^/]+)|([a-z]{2})(?:/rooms/([^/]+))?)?$`)
var extraPage = regexp.MustCompile(`^(?:/([a-z]{2}))?/(about|faq|blog|ve-chung-toi|cau-hoi-thuong-gap)(?:/([^/]+))?$`)

// parse tách địa chỉ thành thứ tiếng, loại trang và phần cuối. ok là false khi không có trang nào như vậy.
func parse(p string) (lang, kind, slug string, ok bool) {
	if m := publicPage.FindStringSubmatch(p); m != nil {
		lang, slug, kind = m[2], m[1]+m[3], "home"
		if slug != "" {
			kind = "room"
		}
		if lang == "" {
			lang = "vi"
		} else if lang == "vi" {
			return "", "", "", false // tiếng Việt chỉ có một địa chỉ, không có /vi
		}
		return lang, kind, slug, true
	}
	m := extraPage.FindStringSubmatch(p)
	if m == nil {
		return "", "", "", false
	}
	lang, slug = m[1], m[3]
	if lang == "" {
		lang = "vi"
	}
	for kind = range sitePages {
		if path := sitePath(lang, kind); p == path && slug == "" || kind == "blog" && slug != "" && p == path+"/"+slug {
			return lang, kind, slug, true
		}
	}
	return "", "", "", false
}

func hreflang(lang string) string {
	if lang == "zh" {
		return "zh-Hans"
	}
	return lang
}

func (w *site) page(c *gin.Context, p string) (int, page) {
	hidden := page{Lang: "vi", Title: "StayFlow", NoIndex: true}
	if appPage.MatchString(p) {
		return http.StatusOK, hidden
	}
	lang, kind, slug, ok := parse(p)
	if !ok {
		return http.StatusNotFound, hidden
	}
	info, err := w.s.Public(c)
	if err != nil {
		return http.StatusOK, hidden
	}
	if !slices.ContainsFunc(info.Languages, func(l service.Language) bool { return l.Code == lang }) {
		return http.StatusNotFound, hidden
	}
	rooms, err := w.s.PublicRooms(c)
	if err != nil {
		return http.StatusOK, hidden
	}
	base := baseURL(c, info.Site.SiteUrl)
	pg := page{Lang: hreflang(lang), Google: info.Site.GoogleCode, NoIndex: !info.Site.AllowIndex}
	text := func(field, vi, en string) string { return info.I18n[field].Pick(lang, vi, en) }
	photo := func(id string) string { return base + "/api/v1/public/photos/" + id }
	if info.Cover != nil {
		pg.Image, pg.ImageAlt = photo(info.Cover.ID), info.Cover.I18n.Pick(lang, info.Cover.CaptionVi, info.Cover.CaptionEn)
	}
	business := map[string]any{"@type": "LodgingBusiness", "@id": base + "/#business", "name": info.Name, "url": base + "/", "checkinTime": info.CheckInTime, "checkoutTime": info.CheckOutTime,
		"currenciesAccepted": "VND"}
	put := func(m map[string]any, key, value string) {
		if value != "" {
			m[key] = value
		}
	}
	put(business, "telephone", info.Phone)
	put(business, "email", info.Email)
	put(business, "hasMap", info.MapURL)
	put(business, "image", pg.Image)
	put(business, "description", text("intro", info.Site.IntroVi, info.Site.IntroEn))
	if info.Address != "" {
		business["address"] = map[string]any{"@type": "PostalAddress", "streetAddress": info.Address, "addressCountry": "VN"}
	}
	var same []string
	for _, l := range append(info.Socials, info.Channels...) {
		if l.URL != "" {
			same = append(same, l.URL)
		}
	}
	if same != nil {
		business["sameAs"] = same
	}

	var inLanguage []string
	for _, l := range info.Languages {
		inLanguage = append(inLanguage, hreflang(l.Code))
	}
	if kind == "home" {
		low := int64(0)
		for _, r := range rooms {
			if low == 0 || r.DailyPrice < low {
				low = r.DailyPrice
			}
			pg.Links = append(pg.Links, link{roomName(lang, r) + ", " + roomFacts(lang, r), roomPath(lang, r.Slug)})
		}
		if low > 0 {
			business["priceRange"] = say(lang, "Từ ", "From ") + vnd(low)
		}
		pg.Heading = text("title", info.Site.TitleVi, info.Site.TitleEn)
		pg.Intro = text("intro", info.Site.IntroVi, info.Site.IntroEn)
		pg.Title = text("seo_title", info.Site.SeoTitleVi, info.Site.SeoTitleEn)
		if pg.Title == "" {
			pg.Title = info.Name + say(lang, ", căn hộ cho thuê theo đêm và theo tháng", ", serviced apartments by the night or month")
		}
		pg.Description = text("seo_description", info.Site.SeoDescriptionVi, info.Site.SeoDescriptionEn)
		if pg.Description == "" {
			pg.Description = shorten(pg.Intro)
		}
		if pg.Description == "" && low > 0 {
			pg.Description = fmt.Sprintf(say(lang, "%d phòng khép kín, từ %s một đêm.", "%d private apartments from %s per night."), len(rooms), vnd(low))
		}
		terms := text("daily_terms", info.Site.DailyTermsVi, info.Site.DailyTermsEn) + "\n" + text("monthly_terms", info.Site.MonthlyTermsVi, info.Site.MonthlyTermsEn)
		pg.Lines = append(strings.Split(strings.TrimSpace(terms), "\n"), info.Address, info.Phone, info.Email)
		for _, text := range []string{text("nearby", info.Site.NearbyVi, info.Site.NearbyEn)} {
			for _, line := range strings.Split(text, "\n") {
				left, right, _ := strings.Cut(line, "|")
				pg.Lines = append(pg.Lines, strings.TrimSpace(strings.TrimSpace(left)+" "+strings.TrimSpace(right)))
			}
		}
		for _, f := range info.Faqs {
			pg.Lines = append(pg.Lines, name(lang, f.Question)+" "+name(lang, f.Answer))
		}
		for key, label := range map[string]string{"about": say(lang, "Về chúng tôi", "About us"), "faq": say(lang, "Câu hỏi thường gặp", "Questions and answers")} {
			pg.Links = append(pg.Links, link{label, sitePath(lang, key)})
		}
		pg.Data = map[string]any{"@context": "https://schema.org", "@graph": []any{business, map[string]any{"@type": "WebSite", "name": info.Name, "url": base + "/", "inLanguage": inLanguage}}}
		pg.address(base, info.Languages, lang, homePath)
		return http.StatusOK, pg
	}
	if kind != "room" {
		return w.extra(c, pg, info, business, base, lang, kind, slug)
	}

	for _, r := range rooms {
		if r.Slug != strings.ToLower(slug) {
			continue
		}
		pg.Heading, pg.Intro = roomName(lang, r), r.I18n["description"].Pick(lang, r.DescriptionVi, r.DescriptionEn)
		pg.Title = r.I18n["seo_title"].Pick(lang, r.SeoTitleVi, r.SeoTitleEn)
		if pg.Title == "" {
			pg.Title = pg.Heading + " | " + info.Name
		}
		pg.Description = r.I18n["seo_description"].Pick(lang, r.SeoDescriptionVi, r.SeoDescriptionEn)
		if pg.Description == "" {
			pg.Description = shorten(strings.TrimSpace(roomFacts(lang, r) + ". " + pg.Intro))
		}
		var images []string
		for _, f := range r.Photos {
			images = append(images, photo(f.ID))
		}
		if images != nil {
			pg.Image, pg.ImageAlt = images[0], r.Photos[0].I18n.Pick(lang, r.Photos[0].CaptionVi, r.Photos[0].CaptionEn)
		}
		pg.Lines = []string{roomFacts(lang, r), say(lang, "Theo tháng ", "Monthly ") + vnd(r.MonthlyPrice)}
		var features []any
		for _, v := range r.Specs {
			pg.Lines = append(pg.Lines, name(lang, v.Name)+": "+strings.TrimSpace(v.I18n.Pick(lang, v.ValueVi, v.ValueEn)+" "+v.UnitI18n.Pick(lang, v.Unit, "")))
		}
		for _, g := range r.Amenities {
			var names []string
			for _, a := range g.Items {
				n := name(lang, a)
				names = append(names, n)
				features = append(features, map[string]any{"@type": "LocationFeatureSpecification", "name": n, "value": true})
			}
			pg.Lines = append(pg.Lines, name(lang, g.Name)+": "+strings.Join(names, ", "))
		}
		here := base + roomPath(lang, r.Slug)
		room := map[string]any{"@type": []string{"HotelRoom", "Product"}, "name": pg.Heading, "url": here, "description": pg.Description,
			"occupancy": map[string]any{"@type": "QuantitativeValue", "maxValue": r.MaxGuests}, "floorSize": map[string]any{"@type": "QuantitativeValue", "value": r.AreaM2, "unitCode": "MTK"},
			"containedInPlace": map[string]any{"@id": base + "/#business"},
			"offers": map[string]any{"@type": "Offer", "url": here, "priceCurrency": "VND", "price": r.DailyPrice, "businessFunction": "http://purl.org/goodrelations/v1#LeaseOut",
				"priceSpecification": map[string]any{"@type": "UnitPriceSpecification", "price": r.DailyPrice, "priceCurrency": "VND", "unitCode": "DAY"}}}
		if features != nil {
			room["amenityFeature"] = features
		}
		if images != nil {
			room["image"] = images
		}
		root := homePath(lang)
		crumbs := map[string]any{"@type": "BreadcrumbList", "itemListElement": []any{
			map[string]any{"@type": "ListItem", "position": 1, "name": info.Name, "item": base + root},
			map[string]any{"@type": "ListItem", "position": 2, "name": pg.Heading, "item": here}}}
		pg.Links = []link{{info.Name, root}}
		pg.Data = map[string]any{"@context": "https://schema.org", "@graph": []any{business, room, crumbs}}
		pg.address(base, info.Languages, lang, func(l string) string { return roomPath(l, r.Slug) })
		return http.StatusOK, pg
	}
	return http.StatusNotFound, hidden
}

func (p *page) address(base string, langs []service.Language, lang string, at func(string) string) {
	p.Canonical = base + at(lang)
	for _, l := range langs {
		p.Alternates = append(p.Alternates, alternate{hreflang(l.Code), base + at(l.Code)})
	}
	p.Alternates = append(p.Alternates, alternate{"x-default", base + at("en")}) // khách nói tiếng khác thì đưa bản tiếng Anh
}

func roomName(lang string, r service.PublicRoom) string {
	return name(lang, r.RoomType) + ", " + say(lang, "phòng", "room") + " " + r.RoomNumber
}

func roomFacts(lang string, r service.PublicRoom) string {
	return fmt.Sprintf(say(lang, "%d m², tối đa %d người, từ %s một đêm", "%d m², up to %d guests, from %s per night"), r.AreaM2, r.MaxGuests, vnd(r.DailyPrice))
}

func vnd(n int64) string {
	raw := strconv.FormatInt(n, 10)
	for i := len(raw) - 3; i > 0; i -= 3 {
		raw = raw[:i] + "." + raw[i:]
	}
	return raw + " ₫"
}

// shorten cắt ở ranh giới từ, vừa độ dài Google hay hiển thị.
func shorten(text string) string {
	r := []rune(strings.Join(strings.Fields(text), " "))
	if len(r) <= 160 {
		return string(r)
	}
	cut := string(r[:157])
	if i := strings.LastIndex(cut, " "); i > 0 {
		cut = cut[:i]
	}
	return cut + "…"
}

var hostRE = regexp.MustCompile(`^[A-Za-z0-9.-]+(:\d+)?$`)

// baseURL ưu tiên địa chỉ trong cấu hình; chưa điền thì lấy theo địa chỉ đang mở.
func baseURL(c *gin.Context, configured string) string {
	if configured != "" {
		return configured
	}
	if !hostRE.MatchString(c.Request.Host) {
		return ""
	}
	if c.Request.TLS != nil || c.GetHeader("X-Forwarded-Proto") == "https" {
		return "https://" + c.Request.Host
	}
	return "http://" + c.Request.Host
}

func (w *site) robots(c *gin.Context) {
	info, err := w.s.Public(c)
	if err != nil || !info.Site.AllowIndex {
		c.String(http.StatusOK, "User-agent: *\nDisallow: /\n")
		return
	}
	c.String(http.StatusOK, "User-agent: *\nAllow: /api/v1/public/photos/\nDisallow: /api/\nDisallow: /manage\nDisallow: /print/\nDisallow: /stay\n\nSitemap: %s/sitemap.xml\n", baseURL(c, info.Site.SiteUrl))
}

type xhtmlLink struct {
	Rel  string `xml:"rel,attr"`
	Lang string `xml:"hreflang,attr"`
	Href string `xml:"href,attr"`
}
type xmlImage struct {
	Loc string `xml:"image:loc"`
}
type xmlURL struct {
	Loc    string      `xml:"loc"`
	Links  []xhtmlLink `xml:"xhtml:link"`
	Images []xmlImage  `xml:"image:image"`
}
type urlSet struct {
	XMLName xml.Name `xml:"urlset"`
	NS      string   `xml:"xmlns,attr"`
	XHTML   string   `xml:"xmlns:xhtml,attr"`
	Image   string   `xml:"xmlns:image,attr"`
	URLs    []xmlURL `xml:"url"`
}

func (w *site) sitemap(c *gin.Context) {
	info, err := w.s.Public(c)
	if err != nil {
		c.Status(http.StatusServiceUnavailable)
		return
	}
	set := urlSet{NS: "http://www.sitemaps.org/schemas/sitemap/0.9", XHTML: "http://www.w3.org/1999/xhtml", Image: "http://www.google.com/schemas/sitemap-image/1.1"}
	base := baseURL(c, info.Site.SiteUrl)
	add := func(at func(string) string, images []xmlImage) {
		var links []xhtmlLink
		for _, l := range info.Languages {
			links = append(links, xhtmlLink{"alternate", hreflang(l.Code), base + at(l.Code)})
		}
		for _, l := range links {
			set.URLs = append(set.URLs, xmlURL{l.Href, links, images})
		}
	}
	if info.Site.AllowIndex {
		add(homePath, nil)
		for _, key := range []string{"about", "faq", "blog"} {
			if key == "blog" && !info.HasPosts || key == "faq" && len(info.Faqs) == 0 {
				continue
			}
			add(func(l string) string { return sitePath(l, key) }, nil)
		}
		for page := int32(1); info.HasPosts && page <= 100; page++ {
			posts, err := w.s.PublicPosts(c, service.Query{Page: service.Page{Page: page, Limit: 100}})
			for _, p := range posts.Items {
				var images []xmlImage
				if p.Cover != nil {
					images = []xmlImage{{base + "/api/v1/public/post-photos/" + p.Cover.ID}}
				}
				add(func(l string) string { return postPath(l, p.Slug) }, images)
			}
			if err != nil || len(posts.Items) < 100 {
				break
			}
		}
		rooms, _ := w.s.PublicRooms(c)
		for _, r := range rooms {
			var images []xmlImage
			for _, p := range r.Photos {
				images = append(images, xmlImage{base + "/api/v1/public/photos/" + url.PathEscape(p.ID)})
			}
			add(func(l string) string { return roomPath(l, r.Slug) }, images)
		}
	}
	body, err := xml.MarshalIndent(set, "", " ")
	if err != nil {
		c.Status(http.StatusInternalServerError)
		return
	}
	c.Data(http.StatusOK, "application/xml; charset=utf-8", append([]byte(xml.Header), body...))
}

var head = template.Must(template.New("head").Parse(`<title>{{.Title}}</title>
{{- if .NoIndex}}<meta name="robots" content="noindex">{{else}}<meta name="robots" content="index, follow, max-image-preview:large">{{end}}
{{- if .Description}}<meta name="description" content="{{.Description}}">{{end}}
{{- if .Canonical}}
<link rel="canonical" href="{{.Canonical}}">
{{- range .Alternates}}<link rel="alternate" hreflang="{{.Lang}}" href="{{.URL}}">{{end}}
<meta property="og:type" content="{{if .Article}}article{{else}}website{{end}}"><meta property="og:url" content="{{.Canonical}}"><meta property="og:title" content="{{.Title}}"><meta property="og:description" content="{{.Description}}"><meta property="og:locale" content="{{.Locale}}">
{{- if .Image}}<meta property="og:image" content="{{.Image}}"><meta property="og:image:alt" content="{{.ImageAlt}}"><meta name="twitter:card" content="summary_large_image">{{end}}
{{- end}}
{{- if .Google}}<meta name="google-site-verification" content="{{.Google}}">{{end}}
{{- if .Data}}<script type="application/ld+json">{{.Data}}</script>{{end}}`))

// Nội dung đọc được khi chưa có JavaScript. React thay toàn bộ phần này khi tải xong.
var body = template.Must(template.New("body").Parse(`<div id="root">{{if .Heading}}<main style="max-width:72rem;margin:0 auto;padding:6rem 1.25rem"><h1 style="font-size:2.5rem;font-weight:700;line-height:1.15">{{.Heading}}</h1><p style="margin-top:1.25rem;max-width:36rem">{{.Intro}}</p><ul style="margin-top:2rem">{{range .Lines}}{{if .}}<li>{{.}}</li>{{end}}{{end}}</ul><nav style="margin-top:2rem"><ul>{{range .Links}}<li><a href="{{.URL}}">{{.Text}}</a></li>{{end}}</ul></nav></main>{{end}}</div>`))

var (
	titleRE = regexp.MustCompile(`(?s)<title>.*?</title>`)
	descRE  = regexp.MustCompile(`<meta name="description"[^>]*>\s*`)
)

func render(shell []byte, p page) ([]byte, error) {
	var h, b bytes.Buffer
	if err := head.Execute(&h, p); err != nil {
		return nil, err
	}
	if err := body.Execute(&b, p); err != nil {
		return nil, err
	}
	out := descRE.ReplaceAllLiteral(shell, nil)
	out = titleRE.ReplaceAllLiteral(out, h.Bytes())
	out = bytes.Replace(out, []byte(`<div id="root"></div>`), b.Bytes(), 1)
	return bytes.Replace(out, []byte(`<html lang="vi"`), []byte(`<html lang="`+p.Lang+`"`), 1), nil
}

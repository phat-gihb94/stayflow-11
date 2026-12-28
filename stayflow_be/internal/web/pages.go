package web

import (
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
)

var (
	bodyImage = regexp.MustCompile(`!\[[^\]]*\]\([^)]*\)`)
	bodyLink  = regexp.MustCompile(`\[([^\]]+)\]\([^)]*\)`)
	bodyFile  = regexp.MustCompile(`(?i)^[^\s/\\]+\.(jpe?g|png|webp|gif)$`) // tên file ảnh còn sót khi chép bài, trang khách cũng bỏ qua
	bodyMark  = regexp.MustCompile(`^(#{2,3}|-|\d+\.|>) +`)
)

// plain bỏ các dấu định dạng của bài viết, chỉ giữ chữ cho máy tìm kiếm đọc.
func plain(text string) (out []string) {
	for _, line := range strings.Split(text, "\n") {
		line = bodyLink.ReplaceAllString(bodyImage.ReplaceAllString(line, ""), "$1")
		if line = strings.ReplaceAll(bodyMark.ReplaceAllString(strings.TrimSpace(line), ""), "**", ""); line != "" && !bodyFile.MatchString(line) {
			out = append(out, line)
		}
	}
	return out
}

// extra viết sẵn các trang Về chúng tôi, Câu hỏi thường gặp, Blog và từng bài viết.
func (w *site) extra(c *gin.Context, pg page, info *service.Public, business map[string]any, base, lang, kind, slug string) (int, page) {
	root := homePath(lang)
	at := func(l string) string { return sitePath(l, kind) }
	label := map[string]string{"about": say(lang, "Về chúng tôi", "About us"), "faq": say(lang, "Câu hỏi thường gặp", "Questions and answers"), "blog": say(lang, "Blog", "Blog")}[kind]
	crumbs := []any{map[string]any{"@type": "ListItem", "position": 1, "name": info.Name, "item": base + root}, map[string]any{"@type": "ListItem", "position": 2, "name": label, "item": base + at(lang)}}
	graph := []any{business}
	pg.Heading, pg.Title, pg.Links = label, label+" | "+info.Name, []link{{info.Name, root}}
	switch {
	case kind == "about":
		if x := info.I18n["about_title"].Pick(lang, info.Site.AboutTitleVi, info.Site.AboutTitleEn); x != "" {
			pg.Heading = x
		}
		text := plain(info.I18n["about"].Pick(lang, info.Site.AboutVi, info.Site.AboutEn))
		pg.Description = shorten(strings.Join(text, " "))
		pg.Lines = append(text, info.Address, info.Phone, info.Email)
		graph = append(graph, map[string]any{"@type": "AboutPage", "name": pg.Heading, "url": base + at(lang), "about": map[string]any{"@id": base + "/#business"}})
	case kind == "faq":
		var list []any
		for _, f := range info.Faqs {
			q, a := name(lang, f.Question), name(lang, f.Answer)
			pg.Lines = append(pg.Lines, q+" "+a)
			list = append(list, map[string]any{"@type": "Question", "name": q, "acceptedAnswer": map[string]any{"@type": "Answer", "text": a}})
		}
		if list == nil {
			pg.NoIndex = true
		} else {
			graph = append(graph, map[string]any{"@type": "FAQPage", "url": base + at(lang), "inLanguage": hreflang(lang), "mainEntity": list})
			pg.Description = shorten(strings.Join(pg.Lines, " "))
		}
	case slug == "":
		posts, err := w.s.PublicPosts(c, service.Query{Page: service.Page{Limit: 50}})
		if err != nil {
			return http.StatusServiceUnavailable, page{Lang: "vi", Title: info.Name, NoIndex: true}
		}
		pg.NoIndex = pg.NoIndex || len(posts.Items) == 0
		pg.Description = say(lang, "Chuyện về phòng ở, khu phố quanh tòa nhà và những điều nên biết khi lưu trú.", "Notes from the building: rooms, the neighbourhood and practical tips for your stay.")
		pg.Intro = pg.Description
		for _, p := range posts.Items {
			pg.Links = append(pg.Links, link{name(lang, p.Title), postPath(lang, p.Slug)})
		}
		graph = append(graph, map[string]any{"@type": "Blog", "name": pg.Title, "url": base + at(lang)})
	default:
		p, err := w.s.PublicPost(c, slug)
		if err != nil {
			return http.StatusNotFound, page{Lang: "vi", Title: info.Name, NoIndex: true}
		}
		at = func(l string) string { return postPath(l, p.Slug) }
		pg.Article = true
		pg.Heading, pg.Intro = name(lang, p.Title), name(lang, p.Excerpt)
		pg.Title, pg.Lines, pg.Description = pg.Heading+" | "+info.Name, plain(name(lang, p.Body)), shorten(pg.Intro)
		if pg.Description == "" {
			pg.Description = shorten(strings.Join(pg.Lines, " "))
		}
		post := map[string]any{"@type": "BlogPosting", "headline": pg.Heading, "description": pg.Description, "url": base + at(lang), "mainEntityOfPage": base + at(lang), "inLanguage": hreflang(lang),
			"datePublished": p.PublishedAt, "dateModified": p.UpdatedAt, "author": map[string]any{"@id": base + "/#business"}, "publisher": map[string]any{"@id": base + "/#business"}}
		if p.Cover != nil {
			pg.Image, pg.ImageAlt = base+"/api/v1/public/post-photos/"+p.Cover.ID, pg.Heading
			images := []string{pg.Image}
			for _, f := range p.Photos {
				if f.ID != p.Cover.ID {
					images = append(images, base+"/api/v1/public/post-photos/"+f.ID)
				}
			}
			post["image"] = images
		}
		crumbs = append(crumbs, map[string]any{"@type": "ListItem", "position": 3, "name": pg.Heading, "item": base + at(lang)})
		pg.Links = append(pg.Links, link{label, sitePath(lang, "blog")})
		graph = append(graph, post)
	}
	pg.Data = map[string]any{"@context": "https://schema.org", "@graph": append(graph, map[string]any{"@type": "BreadcrumbList", "itemListElement": crumbs})}
	pg.address(base, info.Languages, lang, at)
	return http.StatusOK, pg
}

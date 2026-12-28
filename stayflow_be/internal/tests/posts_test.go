package tests

import (
	"bytes"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
)

func TestFaqs(t *testing.T) {
	e := setup(t)
	public := func() (out []string) {
		for _, f := range e.must("GET", "/public/property", nil).(map[string]any)["faqs"].([]any) {
			out = append(out, f.(map[string]any)["question"].(map[string]any)["vi"].(string))
		}
		return out
	}
	e.login("nguoixem", "VIEWER")
	faq := map[string]any{"question_vi": "Có chỗ để xe không?", "answer_vi": "Có, ở tầng trệt.", "is_shown": true}
	e.expect(403, "FORBIDDEN", "POST", "/faqs", faq)
	e.login("quanly", "OWNER")
	first := public()
	if len(first) == 0 {
		t.Fatal("phải có sẵn vài câu hỏi")
	}
	e.must("POST", "/faqs", faq)
	if got := public(); got[len(got)-1] != faq["question_vi"] {
		t.Fatal("câu mới phải ở cuối:", got)
	}
	id := scalar[int64](e, "SELECT id FROM faqs WHERE question_vi = 'Có chỗ để xe không?'")
	list := e.must("GET", "/faqs?search=cho+de+xe&page=1", nil).(map[string]any)
	if list["total"].(float64) != 1 {
		t.Fatal("tìm không dấu phải ra:", list)
	}
	e.must("POST", path("/faqs/%d/move", id), map[string]any{"up": true})
	if got := public(); got[len(got)-2] != faq["question_vi"] {
		t.Fatal("chưa đổi chỗ:", got)
	}
	faq["is_shown"] = false
	e.must("PUT", path("/faqs/%d", id), faq)
	if got := public(); len(got) != len(first) {
		t.Fatal("câu đã ẩn không được hiện:", got)
	}
	e.must("DELETE", path("/faqs/%d", id), nil)
	e.expect(404, "NOT_FOUND", "PUT", path("/faqs/%d", id), faq)
}

func TestPosts(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	upload := func(url string) (int, map[string]any) {
		var b bytes.Buffer
		w := multipart.NewWriter(&b)
		f, _ := w.CreateFormFile("file", "a.png")
		_ = png.Encode(f, image.NewRGBA(image.Rect(0, 0, 1200, 800)))
		_ = w.Close()
		req, _ := http.NewRequest("POST", "/api/v1"+url, &b)
		req.Header.Set("Content-Type", w.FormDataContentType())
		req.Header.Set(middleware.CSRFHeader, "1")
		return e.send(req)
	}
	create := func() int64 {
		return int64(e.must("POST", "/posts", map[string]any{"title_vi": "Đi đâu quanh tòa nhà?"}).(map[string]any)["id"].(float64))
	}
	id, second := create(), create()
	get := func() map[string]any { return e.must("GET", path("/posts/%d", id), nil).(map[string]any) }
	if get()["slug"] != "di-dau-quanh-toa-nha" || scalar[string](e, "SELECT slug FROM posts WHERE id = $1", second) != "di-dau-quanh-toa-nha-2" {
		t.Fatal("địa chỉ bài viết sai:", get()["slug"])
	}
	if code, body := upload(path("/posts/%d/photos", id)); code != 200 {
		t.Fatal(code, body)
	}
	photo := scalar[string](e, "SELECT id::text FROM post_photos")
	save := func(change map[string]any) map[string]any {
		p := get()
		for k, v := range change {
			p[k] = v
		}
		return p
	}
	url := path("/posts/%d", id)
	e.expect(400, "INVALID", "PUT", url, save(map[string]any{"is_published": true})) // chưa có nội dung
	e.expect(400, "INVALID", "PUT", url, save(map[string]any{"slug": "di-dau-quanh-toa-nha-2"}))
	e.expect(400, "INVALID", "PUT", path("/posts/%d", second), map[string]any{"title_vi": "x", "version": 1, "cover_photo_id": photo}) // ảnh của bài khác
	draft := save(map[string]any{"body_vi": "## Chợ\n\nGần **chợ**.\n\n![Chợ](photo:" + photo + ")", "cover_photo_id": photo})
	e.must("PUT", url, draft)
	e.expect(409, "STALE", "PUT", url, draft) // bản cũ
	// Bản nháp: khách không thấy bài lẫn ảnh.
	e.expect(404, "NOT_FOUND", "GET", "/public/posts/di-dau-quanh-toa-nha", nil)
	e.expect(404, "NOT_FOUND", "GET", "/public/post-photos/"+photo, nil)
	if e.must("GET", "/public/property", nil).(map[string]any)["has_posts"] != false {
		t.Fatal("chưa đăng thì chưa có blog")
	}
	withRedis(e) // từ đây bài đã cất trong Redis: sửa, gỡ xong khách phải thấy ngay
	e.must("PUT", url, save(map[string]any{"is_published": true}))
	post := e.must("GET", "/public/posts/di-dau-quanh-toa-nha", nil).(map[string]any)
	if post["published_at"] == nil || post["cover"].(map[string]any)["id"] != photo {
		t.Fatal(post)
	}
	if list := post["photos"].([]any); len(list) != 1 || list[0].(map[string]any)["width"].(float64) != 1200 {
		t.Fatal("bài phải kèm kích thước ảnh:", list)
	}
	// Bỏ ảnh bìa: trang danh sách, landing page và trang bài đều lấy ảnh đầu tiên trong bài.
	e.must("PUT", url, save(map[string]any{"cover_photo_id": nil}))
	card := e.must("GET", "/public/posts", nil).(map[string]any)["items"].([]any)[0].(map[string]any)
	one := e.must("GET", "/public/posts/di-dau-quanh-toa-nha", nil).(map[string]any)
	if card["cover"].(map[string]any)["id"] != photo || one["cover"].(map[string]any)["id"] != photo {
		t.Fatal("thiếu ảnh thay cho ảnh bìa:", card, one)
	}
	if n := e.must("GET", "/public/posts?search=toa+nha", nil).(map[string]any)["total"].(float64); n != 1 {
		t.Fatal("khách chỉ thấy bài đã đăng, có", n)
	}
	if e.must("GET", "/public/property", nil).(map[string]any)["has_posts"] != true {
		t.Fatal("đăng rồi thì phải có blog")
	}
	e.expect(400, "INVALID", "DELETE", "/post-photos/"+photo, nil) // đang nằm trong bài
	e.must("PUT", url, save(map[string]any{"is_published": false}))
	e.expect(404, "NOT_FOUND", "GET", "/public/posts/di-dau-quanh-toa-nha", nil)
	e.must("DELETE", url, nil)
	if n := scalar[int64](e, "SELECT count(*) FROM files WHERE post_id IS NOT NULL"); n != 0 {
		t.Fatal("xóa bài phải xóa ảnh, còn", n)
	}
	if n := scalar[int64](e, "SELECT count(*) FROM audit_logs WHERE entity = 'posts'"); n < 6 {
		t.Fatal("thiếu nhật ký:", n)
	}
	e.login("nguoixem", "VIEWER")
	e.expect(403, "FORBIDDEN", "GET", "/posts", nil)
}

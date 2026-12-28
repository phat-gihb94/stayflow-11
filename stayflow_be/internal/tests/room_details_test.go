package tests

import (
	"bytes"
	"image"
	"image/png"
	"mime/multipart"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/routes"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func (e *env) photo(room int64, w, h int) (int, map[string]any) {
	var pic, b bytes.Buffer
	_ = png.Encode(&pic, image.NewGray(image.Rect(0, 0, w, h)))
	form := multipart.NewWriter(&b)
	f, _ := form.CreateFormFile("file", "a.png")
	_, _ = f.Write(pic.Bytes())
	_ = form.Close()
	req := httptest.NewRequest("POST", path("/api/v1/rooms/%d/photos", room), &b)
	req.Header.Set("Content-Type", form.FormDataContentType())
	req.Header.Set(middleware.CSRFHeader, "1")
	return e.send(req)
}

func (e *env) lookup(kind, code string) int64 {
	return scalar[int64](e, "SELECT id FROM lookups WHERE kind = $1 AND code = $2", kind, code)
}

func TestLookups(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	add := map[string]any{"kind": "EXPENSE", "name_vi": "Phí thang máy", "is_active": true}
	e.must("POST", "/lookups", add)
	e.expect(400, "INVALID", "POST", "/lookups", add) // trùng tên
	code := scalar[string](e, "SELECT code FROM lookups WHERE name_vi = 'Phí thang máy'")
	e.must("POST", "/expenses", map[string]any{"date": day.Today(), "category": code, "amount": 1000})
	e.expect(400, "INVALID", "POST", "/expenses", map[string]any{"date": day.Today(), "category": "KHONG_CO", "amount": 1000})
	id := e.lookup("EXPENSE", code)
	e.expect(409, "CONFLICT", "DELETE", path("/lookups/%d", id), nil)
	add["is_active"] = false
	e.must("PUT", path("/lookups/%d", id), add)
	e.expect(400, "INVALID", "POST", "/expenses", map[string]any{"date": day.Today(), "category": code, "amount": 1000}) // đã tắt
	e.expect(400, "INVALID", "DELETE", path("/lookups/%d", e.lookup("SOURCE", "DIRECT")), nil)

	studio := e.lookup("ROOM_TYPE", "STUDIO")
	e.must("PUT", path("/lookups/%d", studio), map[string]any{"kind": "ROOM_TYPE", "name_vi": "Studio ban công", "is_active": true})
	if scalar[int64](e, "SELECT count(*) FROM rooms WHERE room_type = 'Studio'") != 0 {
		t.Fatal("đổi tên loại phòng chưa đổi theo ở các phòng")
	}
	e.login("xem", "VIEWER")
	e.expect(403, "FORBIDDEN", "POST", "/lookups", add)
	e.must("GET", "/lookups", nil)
}

func TestRoomStatus(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	room := e.room("P201")
	cleaning := e.lookup("ROOM_STATUS", "CLEANING")
	e.expect(400, "INVALID", "POST", path("/rooms/%d/status", room), map[string]any{"status_id": e.lookup("ROOM_STATUS", "OCCUPIED")})
	e.must("POST", path("/rooms/%d/status", room), map[string]any{"status_id": cleaning, "note": "chị Hoa đang dọn"})
	id := e.book("P201", "SHORT_TERM", day.Today(), day.Today().Add(1), nil)
	e.expect(409, "CONFIRM", "POST", path("/bookings/%d/check-in", id), map[string]any{})
	e.must("POST", path("/rooms/%d/clean", room), nil)
	if scalar[bool](e, "SELECT status_id IS NOT NULL FROM rooms WHERE id = $1", room) {
		t.Fatal("dọn xong phải bỏ tình trạng Đang dọn")
	}
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{})
}

func TestRoomPhotosAndPublicPage(t *testing.T) {
	e := setup(t)
	e.login("quanly", "OWNER")
	room := e.room("P301")
	if code, _ := e.photo(room, 400, 300); code != 400 {
		t.Fatal("nhận ảnh quá nhỏ")
	}
	for range 2 {
		if code, out := e.photo(room, 2600, 1300); code != 200 {
			t.Fatal(out)
		}
	}
	d := e.must("GET", path("/rooms/%d", room), nil).(map[string]any)
	photos := d["photos"].([]any)
	first, second := photos[0].(map[string]any), photos[1].(map[string]any)
	if len(photos) != 2 || first["width"] != 2048.0 || first["height"] != 1024.0 {
		t.Fatal(photos)
	}
	e.must("PUT", path("/rooms/%d/photos", room), map[string]any{"items": []any{map[string]any{"id": second["id"], "caption_vi": "Giường", "tag_id": e.lookup("PHOTO_TAG", "BEDROOM")}, map[string]any{"id": first["id"]}}})
	e.must("PUT", path("/rooms/%d/details", room), map[string]any{"description_vi": "Phòng <b>sáng</b> & yên tĩnh", "is_public": true, "amenities": []int64{e.lookup("AMENITY", "WIFI"), e.lookup("SPEC", "BEDS")},
		"specs": []any{map[string]any{"lookup_id": e.lookup("SPEC", "BEDS"), "value_vi": "1 giường đôi 1m6"}}})
	if scalar[int64](e, "SELECT count(*) FROM room_amenities WHERE room_id = $1", room) != 1 {
		t.Fatal("tiện ích chỉ nhận mục thuộc danh mục tiện ích")
	}
	e.sql("UPDATE rooms SET notes = 'BIMAT-GHICHU', status_note = 'BIMAT-LYDO' WHERE id = $1", room)
	e.book("P301", "SHORT_TERM", day.Today(), day.Today().Add(2), nil)

	// Trang web cho Google: có nội dung, thẻ SEO, và không lộ gì.
	dir := t.TempDir()
	_ = os.WriteFile(dir+"/index.html", []byte(`<!doctype html><html lang="vi"><head><meta name="description" content="x" /><title>x</title></head><body><div id="root"></div></body></html>`), 0o600)
	e.Config.Server.WebDir = dir
	h, _ := routes.New(e.Config, e.Service)
	get := func(p string) (int, string) {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", p, nil))
		return w.Code, w.Body.String()
	}
	photo := second["id"].(string)
	code, page := get("/phong/p301")
	for _, want := range []string{`<link rel="canonical" href="http://example.com/phong/p301">`, `hreflang="en" href="http://example.com/en/rooms/p301"`, "/api/v1/public/photos/" + photo, "1 giường đôi 1m6", "Wi-Fi", `"@type":["HotelRoom","Product"]`, "&lt;b&gt;sáng"} {
		if code != 200 || !strings.Contains(page, want) {
			t.Errorf("trang phòng thiếu %s", want)
		}
	}
	if strings.Contains(page, "<b>sáng") {
		t.Error("nội dung chưa được mã hóa HTML")
	}
	_, api := get("/api/v1/public/rooms")
	_, api2 := get("/api/v1/public/property")
	for _, secret := range []string{"BIMAT", "OCCUPIED", "clean_status", "CONFIRMED", "door_code"} {
		if strings.Contains(page+api+api2, secret) {
			t.Errorf("trang công khai lộ %s", secret)
		}
	}
	e.sql("UPDATE site_content SET nearby_vi = 'Chợ Bến Thành | 5 phút đi bộ'")
	if _, body := get("/"); !strings.Contains(body, "Chợ Bến Thành 5 phút đi bộ") {
		t.Error("trang chủ thiếu mục Xung quanh")
	}
	if code, body := get("/en"); code != 200 || !strings.Contains(body, `<html lang="en"`) || !strings.Contains(body, "Stay a night") {
		t.Error("trang tiếng Anh sai", code)
	}
	for p, want := range map[string]int{"/phong/khong-co": 404, "/khong-co": 404, "/manage/rooms": 200, "/../../etc/passwd": 404, "/api/v1/khong-co": 404} {
		if code, body := get(p); code != want || code == 200 && !strings.Contains(body, "noindex") {
			t.Errorf("%s: %d, muốn %d", p, code, want)
		}
	}
	if _, body := get("/sitemap.xml"); !strings.Contains(body, "<loc>http://example.com/phong/p301</loc>") || !strings.Contains(body, "<image:loc>") {
		t.Error("sitemap thiếu phòng hoặc ảnh")
	}
	if _, body := get("/robots.txt"); !strings.Contains(body, "Disallow: /manage") {
		t.Error("robots.txt sai")
	}

	if code, body := get("/blog"); code != 200 || !strings.Contains(body, "noindex") {
		t.Error("blog chưa có bài thì không cho Google lập chỉ mục")
	}
	e.sql("INSERT INTO posts (slug, title_vi, body_vi, is_published, published_at) VALUES ('bai-thu', 'Bài thử', '- Gần **chợ**.', true, now()), ('nhap', 'BIMAT-NHAP', 'x', false, NULL)")

	// Sáu thứ tiếng: mỗi tiếng một địa chỉ, trỏ qua lại, tắt đi thì mất hẳn.
	for p, want := range map[string][]string{
		"/ko":            {`<html lang="ko"`, "하룻밤도, 일 년도 좋습니다.", `hreflang="zh-Hans"`, `hreflang="x-default" href="http://example.com/en"`},
		"/zh/rooms/p301": {`<html lang="zh-Hans"`, "开间公寓, 房间 P301", "无线网络", `<link rel="canonical" href="http://example.com/zh/rooms/p301">`},
		"/es/rooms/p301": {"habitación P301", "hasta 2 huéspedes"},
		"/ru":            {"На одну ночь", "ru_RU"},
		"/ve-chung-toi":  {"Căn hộ cho ở vài hôm", `"@type":"AboutPage"`, `hreflang="ko" href="http://example.com/ko/about"`},
		"/ko/faq":        {`"@type":"FAQPage"`, "보증금", `<link rel="canonical" href="http://example.com/ko/faq">`},
		"/blog/bai-thu":  {`"@type":"BlogPosting"`, "Gần chợ.", `hreflang="en" href="http://example.com/en/blog/bai-thu"`},
	} {
		code, body := get(p)
		for _, x := range want {
			if code != 200 || !strings.Contains(body, x) {
				t.Errorf("%s (%d) thiếu %s", p, code, x)
			}
		}
	}
	for _, p := range []string{"/vi", "/fr", "/ko/abc", "/ko/rooms/khong-co", "/about", "/ko/ve-chung-toi", "/blog/nhap", "/faq/x", "/vi/blog"} {
		if code, _ := get(p); code != 404 {
			t.Errorf("%s: %d, muốn 404", p, code)
		}
	}
	item := map[string]any{"entity": "rooms", "entity_id": path("%d", room), "field": "description", "text": "조용한 방"}
	e.must("PUT", "/translations", map[string]any{"lang": "ko", "items": []any{item}})
	if _, body := get("/ko/rooms/p301"); !strings.Contains(body, "조용한 방") {
		t.Error("chưa hiện bản dịch vừa lưu")
	}
	e.sql("UPDATE rooms SET description_vi = 'Mô tả mới' WHERE id = $1", room)
	old := false
	for _, x := range e.must("GET", "/translations?lang=ko", nil).([]any) {
		m := x.(map[string]any)
		old = old || m["field"] == "description" && m["outdated"] == true
	}
	if !old {
		t.Error("câu gốc đổi mà không báo bản dịch đã cũ")
	}
	e.expect(400, "INVALID", "PUT", "/translations", map[string]any{"lang": "fr", "items": []any{item}})
	item["field"] = "door_code"
	e.expect(400, "INVALID", "PUT", "/translations", map[string]any{"lang": "ko", "items": []any{item}})
	e.sql("UPDATE lookups SET is_active = false WHERE kind = 'LANGUAGE' AND code = 'ko'")
	if code, _ := get("/ko"); code != 404 {
		t.Error("tắt tiếng Hàn mà trang vẫn mở được")
	}
	if _, body := get("/sitemap.xml"); strings.Contains(body, "/ko") || !strings.Contains(body, "/ru/rooms/p301") {
		t.Error("sitemap chưa theo danh sách ngôn ngữ đang bật")
	}

	// Ẩn phòng thì ảnh và trang cũng ẩn theo.
	if code, _ := get("/api/v1/public/photos/" + photo); code != 200 {
		t.Error("không xem được ảnh công khai")
	}
	e.sql("UPDATE rooms SET is_public = false WHERE id = $1", room)
	for _, p := range []string{"/api/v1/public/photos/" + photo, "/phong/p301"} {
		if code, _ := get(p); code != 404 {
			t.Errorf("%s vẫn mở được khi phòng đã ẩn", p)
		}
	}
	e.must("DELETE", "/room-photos/"+photo, nil)
	if n := scalar[int64](e, "SELECT count(*) FROM files"); n != 2 {
		t.Fatal("xóa ảnh phải xóa cả bản nhỏ, còn", n)
	}
	files, _ := os.ReadDir(e.Config.Storage.UploadDir)
	if len(files) != 2 {
		t.Fatal("file trên đĩa chưa xóa hết")
	}
}

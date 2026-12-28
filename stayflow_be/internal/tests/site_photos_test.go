package tests

import (
	"bytes"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
)

func TestSitePhotos(t *testing.T) {
	e := setup(t)
	upload := func(slot string) int {
		var b bytes.Buffer
		w := multipart.NewWriter(&b)
		f, _ := w.CreateFormFile("file", "a.png")
		_ = png.Encode(f, image.NewRGBA(image.Rect(0, 0, 1200, 800)))
		_ = w.Close()
		req, _ := http.NewRequest("POST", "/api/v1/site-photos/"+slot, &b)
		req.Header.Set("Content-Type", w.FormDataContentType())
		req.Header.Set(middleware.CSRFHeader, "1")
		code, _ := e.send(req)
		return code
	}
	public := func() map[string]any {
		out := map[string]any{}
		for _, p := range e.must("GET", "/public/property", nil).(map[string]any)["photos"].([]any) {
			m := p.(map[string]any)
			out[m["slot"].(string)] = m["photo_id"]
		}
		return out
	}
	e.login("nguoixem", "VIEWER")
	if code := upload("HERO"); code != 403 {
		t.Fatal("người xem không được đổi ảnh:", code)
	}
	e.login("quanly", "OWNER")
	if p := public(); len(p) != 5 || p["HERO"] != nil {
		t.Fatal("ban đầu phải dùng ảnh minh họa:", p)
	}
	if code := upload("KHONGCO"); code != 404 {
		t.Fatal("vị trí lạ:", code)
	}
	if code := upload("HERO"); code != 200 {
		t.Fatal(code)
	}
	first := fmt.Sprint(public()["HERO"])
	if code := upload("DAILY?add=1"); code != 400 {
		t.Fatal("chưa có ảnh thật thì chưa thêm ảnh được:", code)
	}
	for i := range 5 {
		if code := upload("HERO?add=1"); (code == 200) != (i < 4) {
			t.Fatal("tối đa 5 ảnh mỗi vị trí:", i, code)
		}
	}
	slide := scalar[string](e, "SELECT min(id::text) FROM site_slides")
	e.must("DELETE", "/site-slides/"+slide, nil)
	e.expect(404, "NOT_FOUND", "GET", "/public/site-photos/"+slide, nil)
	e.expect(404, "NOT_FOUND", "GET", "/files/"+first, nil) // không lẫn với đường tải giấy tờ
	if upload("HERO") != 200 || scalar[int64](e, "SELECT count(*) FROM files WHERE site_slot = 'HERO'") != 8 {
		t.Fatal("thay ảnh phải xóa ảnh cũ")
	}
	e.expect(404, "NOT_FOUND", "GET", "/public/site-photos/"+first, nil)
	e.must("DELETE", "/site-photos/HERO", nil)
	if public()["HERO"] != nil || scalar[int64](e, "SELECT count(*) FROM files WHERE site_slot = 'HERO'") != 0 {
		t.Fatal("bỏ ảnh thì về ảnh minh họa")
	}
	e.must("PUT", "/site-photos", map[string]any{"slot": "AROUND", "is_shown": false})
	if _, ok := public()["AROUND"]; ok {
		t.Fatal("ảnh đã ẩn không được hiện")
	}
}

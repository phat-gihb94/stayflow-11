package tests

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// Nhân viên chỉ có quyền phòng không thấy tên khách ở bất cứ API nào họ gọi được, và không dò ra bằng ô tìm.
func TestRoomStaffCannotSeeGuestNames(t *testing.T) {
	e := setup(t)
	e.login("chu", "OWNER")
	d := day.Today()
	guest := func(name string) map[string]any {
		return map[string]any{"guest": map[string]any{"full_name": name, "nationality": "KR", "id_type": "PASSPORT", "email": "khach@example.com"}}
	}
	id := e.book("P301", "SHORT_TERM", d, d.Add(2), guest("Zoe Bimat"))
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"confirm": true})
	e.book("P301", "SHORT_TERM", d.Add(2), d.Add(4), guest("Yuna Bimat"))
	room := e.room("P301")
	e.must("POST", "/lost-items", map[string]any{"room_id": room, "description": "Áo khoác", "found_date": d})
	urls := []string{"/rooms", path("/rooms/%d", room), "/lost-items", "/cleaning-logs"}
	read := func(url string) string {
		raw, _ := json.Marshal(e.must("GET", url, nil))
		return string(raw)
	}
	found := func() bool { return strings.Contains(read("/lost-items?search=zoe"), "Áo khoác") }
	for _, url := range urls[:3] {
		if !strings.Contains(read(url), "Bimat") {
			t.Fatal("chủ nhà phải thấy tên khách:", url)
		}
	}
	if !found() {
		t.Fatal("chủ nhà phải tìm được theo tên khách")
	}

	e.sql("INSERT INTO roles (code, name) VALUES ('DON', 'Dọn phòng')")
	e.sql("INSERT INTO role_permissions SELECT id, unnest(ARRAY['rooms:view','rooms:clean']) FROM roles WHERE code = 'DON'")
	e.login("don", "DON")
	for _, url := range urls {
		if x := read(url); strings.Contains(x, "Bimat") || strings.Contains(x, `"KR"`) {
			t.Error("lộ tên hoặc quốc tịch khách:", url)
		}
	}
	if found() {
		t.Error("dò được tên khách bằng ô tìm")
	}
	if !strings.Contains(read("/rooms"), `"state":"OCCUPIED"`) {
		t.Error("vẫn phải biết phòng đang có khách")
	}
}

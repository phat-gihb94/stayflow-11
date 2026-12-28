// Test chạy trên PostgreSQL thật, trong một database tạm tên stayflow_test_*. Không đụng tới dữ liệu của bạn.
package tests

import (
	"bytes"
	"context"
	"encoding/base32"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/xuri/excelize/v2"
	"go.uber.org/zap"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/app"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/backup"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/constants"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/middleware"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/routes"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/seed"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

func TestMain(m *testing.M) {
	if os.Getenv("CONFIG_PATH") == "" {
		_ = os.Setenv("CONFIG_PATH", "../../config/local.yaml")
	}
	zap.ReplaceGlobals(zap.Must(zap.NewDevelopment(zap.IncreaseLevel(zap.ErrorLevel))))
	os.Exit(m.Run())
}

type env struct {
	*testing.T
	*app.App
	h      http.Handler
	routes []routes.Route
	cookie string
	ip     string
}

func setup(t *testing.T) *env {
	t.Helper()
	t.Parallel()
	cfg, err := config.Load()
	if err != nil {
		t.Skip("cần chạy `make init` và `make db` trước: ", err)
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, cfg.Postgres.DSN())
	if err != nil {
		t.Skip("PostgreSQL chưa chạy: ", err)
	}
	name := "stayflow_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = admin.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)")
		_ = admin.Close(ctx)
	})
	cfg.Postgres.DBName, cfg.Postgres.MaxConns = name, 4
	cfg.Email = config.Email{} // test không bao giờ được gửi thư thật
	cfg.Redis.Addr = ""        // test dùng Redis tự bật riêng
	cfg.Server.PublicWrites = 0
	cfg.S3.Endpoint = "" // test không bao giờ được ghi vào kho file thật
	cfg.Storage.UploadDir, cfg.Backup.Dir, cfg.Backup.RemoteDir = t.TempDir(), t.TempDir(), t.TempDir()
	a, err := app.Open(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(a.Pool.Close)
	if err := seed.Base(ctx, a); err != nil {
		t.Fatal(err)
	}
	h, list := routes.New(cfg, a.Service)
	e := &env{T: t, App: a, h: h, routes: list, ip: "10.0.0.1"}
	e.sql("UPDATE settings SET electric_unit_price = 3500, water_unit_price = 20000")
	return e
}

func (e *env) sql(q string, args ...any) {
	e.Helper()
	if _, err := e.Pool.Exec(context.Background(), q, args...); err != nil {
		e.Fatal(err)
	}
}

func scalar[T any](e *env, q string, args ...any) (v T) {
	e.Helper()
	if err := e.Pool.QueryRow(context.Background(), q, args...).Scan(&v); err != nil {
		e.Fatal(q, err)
	}
	return
}

func (e *env) do(method, path string, body any) (int, map[string]any) {
	e.Helper()
	raw, _ := json.Marshal(body)
	req := httptest.NewRequest(method, "/api/v1"+path, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(middleware.CSRFHeader, "1")
	return e.send(req)
}

func (e *env) send(req *http.Request) (int, map[string]any) {
	req.RemoteAddr = e.ip + ":1234"
	if e.cookie != "" {
		req.Header.Set("Cookie", "stayflow_session="+e.cookie)
	}
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, req)
	if c := w.Result().Cookies(); len(c) > 0 {
		e.cookie = c[0].Value
	}
	out := map[string]any{}
	if json.Unmarshal(w.Body.Bytes(), &out) != nil {
		out["raw"] = w.Body.Bytes()
	}
	return w.Code, out
}

func (e *env) must(method, path string, body any) any {
	e.Helper()
	code, out := e.do(method, path, body)
	if code != 200 {
		e.Fatalf("%s %s → %d %v", method, path, code, out)
	}
	return out["data"]
}

func (e *env) expect(status int, code, method, path string, body any) map[string]any {
	e.Helper()
	got, out := e.do(method, path, body)
	if got != status || out["code"] != code {
		e.Fatalf("%s %s: cần %d %s, được %d %v", method, path, status, code, got, out)
	}
	return out
}

// login tạo người dùng với vai trò cho trước rồi đăng nhập qua API.
func (e *env) login(username, role string) {
	e.Helper()
	ctx := context.Background()
	if scalar[int64](e, "SELECT count(*) FROM users WHERE username = $1", username) == 0 {
		e.sql("INSERT INTO users (username, password_hash, full_name, role_id) VALUES ($1, '', $1, (SELECT id FROM roles WHERE code = $2))", username, role)
	}
	p, err := e.Service.ResetByUsername(ctx, username)
	if err != nil {
		e.Fatal(err)
	}
	e.sql("UPDATE users SET must_change_password = false WHERE username = $1", username)
	e.cookie = ""
	e.must("POST", "/auth/login", map[string]any{"username": username, "password": p.Password})
}

func (e *env) room(n string) int64 {
	return scalar[int64](e, "SELECT id FROM rooms WHERE room_number = $1", n)
}

func (e *env) book(room string, kind string, in, out day.Day, extra map[string]any) int64 {
	e.Helper()
	body := map[string]any{"room_ids": []int64{e.room(room)}, "type": kind, "source": "DIRECT", "check_in": in, "check_out": out, "guest": map[string]any{"full_name": "Khách " + room, "nationality": "VN", "id_type": "CCCD", "phone": "0900000000",
		"id_number": "001090000099", "gender": "MALE", "date_of_birth": "1990-01-02"}}
	for k, v := range extra {
		body[k] = v
	}
	return int64(e.must("POST", "/bookings", body).([]any)[0].(float64))
}

func (e *env) revenue(from, to day.Day) int64 {
	r, err := e.Service.Report(context.Background(), from, to)
	if err != nil {
		e.Fatal(err)
	}
	return r.Total.Revenue
}

func path(f string, id int64) string { return fmt.Sprintf(f, id) }

func TestEveryRouteHasPermission(t *testing.T) {
	e := setup(t)
	open := []string{"/auth/logout", "/me", "/me/password", "/me/two-step", "/me/two-step/confirm", "/me/two-step/off", "/lookups"} // tên trong danh mục không phải dữ liệu riêng
	known := []string{}
	for _, p := range constants.Permissions {
		known = append(known, p.Code)
	}
	for _, r := range e.routes {
		if r.Permission == middleware.AnyUser {
			if !slices.Contains(open, r.Path) {
				t.Errorf("%s %s chưa có quyền", r.Method, r.Path)
			}
		} else if !slices.Contains(known, r.Permission) {
			t.Errorf("%s %s dùng quyền lạ %q", r.Method, r.Path, r.Permission)
		}
		p := strings.NewReplacer(":id", "1", ":name", "x").Replace(r.Path)
		e.cookie = ""
		e.expect(401, "UNAUTHORIZED", r.Method, p, map[string]any{})
	}
	// Người chỉ xem bị chặn ở mọi API ghi dữ liệu.
	e.login("xem1", constants.RoleViewer)
	for _, r := range e.routes {
		if r.Method != "GET" && r.Permission != middleware.AnyUser {
			e.expect(403, "FORBIDDEN", r.Method, strings.NewReplacer(":id", "1", ":name", "x").Replace(r.Path), map[string]any{})
		}
	}
}

func TestCSRFHeaderRequired(t *testing.T) {
	e := setup(t)
	req := httptest.NewRequest("POST", "/api/v1/auth/login", strings.NewReader("{}"))
	if code, _ := e.send(req); code != 403 {
		t.Fatal("thiếu header mà vẫn qua:", code)
	}
}

func TestLoginThrottle(t *testing.T) {
	e := setup(t)
	bad := map[string]any{"username": "quanly1", "password": "sai"}
	for range 5 {
		e.expect(401, "WRONG_LOGIN", "POST", "/auth/login", bad)
	}
	e.expect(429, "TOO_MANY", "POST", "/auth/login", bad)
	// Người lạ không khóa được chủ nhà đăng nhập từ máy khác.
	e.ip = "10.0.0.2"
	e.login("quanly1", constants.RoleOwner)
	// Gửi song song không vượt được giới hạn.
	e.ip = "10.0.0.3"
	var wg sync.WaitGroup
	var mu sync.Mutex
	tried := 0
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := func() (string, error) {
				tok, _, err := e.Service.Login(context.Background(), service.LoginInput{Username: "quanly2", Password: "sai"}, "10.0.0.3")
				return tok, err
			}()
			if err != nil && strings.HasPrefix(err.Error(), "Sai tên") {
				mu.Lock()
				tried++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if tried != 5 {
		t.Fatalf("thử được %d lần, giới hạn là 5", tried)
	}
}

func TestDefaultAdmin(t *testing.T) {
	e := setup(t)
	e.must("POST", "/auth/login", map[string]any{"username": "manage", "password": "manage@12345"})
	e.expect(403, "MUST_CHANGE_PASSWORD", "GET", "/users", nil) // mật khẩu này nằm công khai trong mã nguồn
	e.must("POST", "/me/password", map[string]any{"current_password": "manage@12345", "new_password": "mat-khau-moi-2027"})
	e.must("GET", "/users", nil)
}

func TestMustChangePassword(t *testing.T) {
	e := setup(t)
	p, _ := e.Service.ResetByUsername(context.Background(), "quanly1")
	e.must("POST", "/auth/login", map[string]any{"username": "quanly1", "password": p.Password})
	e.expect(403, "MUST_CHANGE_PASSWORD", "GET", "/rooms", nil)
	e.expect(400, "INVALID", "POST", "/me/password", map[string]any{"current_password": p.Password, "new_password": "ngan"})
	e.must("POST", "/me/password", map[string]any{"current_password": p.Password, "new_password": "mat-khau-moi-2027"})
	e.must("GET", "/rooms", nil)
}

func TestTwoStepLogin(t *testing.T) {
	e := setup(t)
	const password = "mat-khau-moi-2027"
	p, _ := e.Service.ResetByUsername(context.Background(), "quanly1")
	login := func(code string) (int, any) {
		status, out := e.do("POST", "/auth/login", map[string]any{"username": "quanly1", "password": password, "code": code})
		return status, out["code"]
	}
	e.must("POST", "/auth/login", map[string]any{"username": "quanly1", "password": p.Password})
	e.must("POST", "/me/password", map[string]any{"current_password": p.Password, "new_password": password})
	e.expect(400, "INVALID", "POST", "/me/two-step", map[string]any{"current_password": "sai"})
	secret, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(e.must("POST", "/me/two-step", map[string]any{"current_password": password}).(map[string]any)["secret"].(string))
	if err != nil {
		t.Fatal(err)
	}
	if s, _ := login(""); s != 200 {
		t.Fatal("chưa xác nhận mà đã bắt nhập mã")
	}
	now := time.Now().Unix() / 30
	e.expect(400, "INVALID", "POST", "/me/two-step/confirm", map[string]any{"code": cryptox.TOTPCode(secret, now-50)})
	codes := e.must("POST", "/me/two-step/confirm", map[string]any{"code": cryptox.TOTPCode(secret, now)}).([]any)
	if len(codes) != 8 || !e.must("GET", "/me", nil).(map[string]any)["two_step"].(bool) {
		t.Fatal("chưa bật được:", codes)
	}
	for _, c := range []struct {
		code   string
		status int
		answer string
	}{{"", 401, "NEED_CODE"}, {"000000x", 401, "WRONG_CODE"}, {cryptox.TOTPCode(secret, now), 401, "WRONG_CODE"}, // mã vừa dùng để bật
		{strings.ToLower(codes[0].(string)), 200, "OK"}, {codes[0].(string), 401, "WRONG_CODE"}, {cryptox.TOTPCode(secret, now+1), 200, "OK"}} {
		if s, a := login(c.code); s != c.status || a != c.answer {
			t.Fatalf("mã %q: %d %v, cần %d %s", c.code, s, a, c.status, c.answer)
		}
	}
	// Mất điện thoại: người khác đặt lại mật khẩu là vào được, không cần mã.
	p, _ = e.Service.ResetByUsername(context.Background(), "quanly1")
	e.must("POST", "/auth/login", map[string]any{"username": "quanly1", "password": p.Password})
}

func TestNoPrivilegeEscalation(t *testing.T) {
	e := setup(t)
	e.sql("INSERT INTO roles (code, name) VALUES ('CUSTOM_HR', 'Nhân sự')")
	e.sql("INSERT INTO role_permissions SELECT id, unnest(ARRAY['users:manage','roles:manage','rooms:view']) FROM roles WHERE code = 'CUSTOM_HR'")
	e.login("nhansu", "CUSTOM_HR")
	role := func(code string) int64 { return scalar[int64](e, "SELECT id FROM roles WHERE code = $1", code) }
	owner := scalar[int64](e, "SELECT id FROM users WHERE username = 'quanly1'")
	me := scalar[int64](e, "SELECT id FROM users WHERE username = 'nhansu'")
	e.expect(403, "FORBIDDEN", "POST", "/users", map[string]any{"username": "hack", "full_name": "x", "role_id": role("OWNER")})
	e.expect(403, "FORBIDDEN", "POST", path("/users/%d/reset-password", owner), nil)
	e.expect(403, "FORBIDDEN", "PUT", path("/users/%d", owner), map[string]any{"full_name": "x", "role_id": role("CUSTOM_HR"), "is_active": true, "version": 1})
	e.expect(403, "FORBIDDEN", "POST", "/roles", map[string]any{"name": "x", "permissions": []string{"backup:manage"}})
	e.expect(403, "FORBIDDEN", "PUT", path("/roles/%d", role("OPERATOR")), map[string]any{"name": "x", "permissions": []string{}, "version": 1})
	e.expect(400, "INVALID", "PUT", path("/roles/%d", role("CUSTOM_HR")), map[string]any{"name": "x", "permissions": []string{}, "version": 1})
	e.expect(400, "INVALID", "PUT", path("/users/%d", me), map[string]any{"full_name": "x", "role_id": role("VIEWER"), "is_active": true, "version": 1})
	e.login("quanly1", "OWNER")
	e.expect(400, "INVALID", "PUT", path("/roles/%d", role("OWNER")), map[string]any{"name": "x", "permissions": []string{}, "version": 1})
}

func TestTemporaryGrant(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	viewer := scalar[int64](e, "SELECT id FROM users WHERE username = 'xem1'")
	op := scalar[int64](e, "SELECT id FROM roles WHERE code = 'OPERATOR'")
	owner := scalar[int64](e, "SELECT id FROM roles WHERE code = 'OWNER'")
	grant := map[string]any{"role_id": op, "from": day.Today(), "to": day.Today()}
	e.expect(400, "INVALID", "POST", path("/users/%d/grants", viewer), map[string]any{"role_id": owner, "from": day.Today(), "to": day.Today()})
	e.must("POST", path("/users/%d/grants", viewer), grant)
	e.expect(409, "CONFLICT", "POST", path("/users/%d/grants", viewer), grant)
	admin := e.cookie
	e.login("xem1", "VIEWER")
	e.must("POST", path("/rooms/%d/dirty", e.room("P101")), nil)
	if !scalar[bool](e, "SELECT via_grant FROM audit_logs ORDER BY id DESC LIMIT 1") {
		t.Fatal("nhật ký không ghi là làm nhờ ủy quyền")
	}
	mine := e.cookie
	e.cookie = admin
	e.must("DELETE", path("/grants/%d", scalar[int64](e, "SELECT max(id) FROM role_grants")), nil)
	e.cookie = mine
	e.expect(403, "FORBIDDEN", "POST", path("/rooms/%d/dirty", e.room("P101")), nil) // mất quyền ngay, không cần đăng nhập lại
}

func TestSensitiveFieldsHidden(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	id := int64(e.must("POST", "/guests", map[string]any{"full_name": "Nguyễn Thử", "nationality": "VN", "id_type": "CCCD", "id_number": "001090000001", "phone": "0912345678", "date_of_birth": "1990-05-06"}).(float64))
	if raw := scalar[[]byte](e, "SELECT id_number_enc FROM guests WHERE id = $1", id); bytes.Contains(raw, []byte("001090000001")) {
		t.Fatal("số giấy tờ chưa mã hóa")
	}
	if got := e.must("GET", "/guests?search=001090000001", nil).(map[string]any)["total"]; got != float64(1) {
		t.Fatal("không tìm được theo số giấy tờ")
	}
	e.must("PUT", path("/rooms/%d/door-code", e.room("P101")), map[string]any{"code": "778899#"})
	var pic bytes.Buffer
	_ = png.Encode(&pic, image.NewGray(image.Rect(0, 0, 4, 4)))
	upload := func(data []byte) int {
		var b bytes.Buffer
		w := multipart.NewWriter(&b)
		_ = w.WriteField("kind", "ID_FRONT")
		f, _ := w.CreateFormFile("file", "a.png")
		_, _ = f.Write(data)
		_ = w.Close()
		req := httptest.NewRequest("POST", path("/api/v1/guests/%d/files", id), &b)
		req.Header.Set("Content-Type", w.FormDataContentType())
		req.Header.Set(middleware.CSRFHeader, "1")
		code, _ := e.send(req)
		return code
	}
	if upload([]byte("<html><script>alert(1)</script>")) != 400 {
		t.Fatal("nhận file HTML giả ảnh")
	}
	if upload(pic.Bytes()) != 200 {
		t.Fatal("không tải ảnh lên được")
	}
	file := scalar[string](e, "SELECT id::text FROM files")
	if disk, _ := os.ReadFile(e.Config.Storage.UploadDir + "/" + file); len(disk) == 0 || bytes.Contains(disk, []byte("PNG")) {
		t.Fatal("ảnh trên đĩa chưa mã hóa")
	}
	if _, out := e.do("GET", "/files/"+file, nil); !bytes.Equal(out["raw"].([]byte), pic.Bytes()) {
		t.Fatal("đọc lại ảnh sai")
	}
	e.login("xem1", "VIEWER")
	for _, p := range []string{"/guests", path("/guests/%d", id), "/rooms", "/dashboard", "/declarations"} {
		_, out := e.do("GET", p, nil)
		raw, _ := json.Marshal(out)
		for _, secret := range []string{"001090000001", "0912345678", "1990-05-06", "778899", file} {
			if strings.Contains(string(raw), secret) {
				t.Errorf("%s lộ %s cho người chỉ xem", p, secret)
			}
		}
	}
	if got := e.must("GET", "/guests?search=0912345678", nil).(map[string]any)["total"]; got != float64(0) {
		t.Fatal("người chỉ xem dò được SĐT qua ô tìm kiếm")
	}
	e.expect(403, "FORBIDDEN", "GET", "/files/"+file, nil)
	e.expect(403, "FORBIDDEN", "GET", path("/rooms/%d/door-code", e.room("P101")), nil)
}

func TestNoDoubleBooking(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today().Add(10)
	var wg sync.WaitGroup
	var mu sync.Mutex
	okCount := 0
	guest := int64(e.must("POST", "/guests", map[string]any{"full_name": "A", "nationality": "VN", "id_type": "CCCD"}).(float64))
	actor, err := e.Service.ActorFromToken(context.Background(), e.cookie)
	if err != nil {
		t.Fatal(err)
	}
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := e.Service.CreateBooking(context.Background(), actor, service.BookingInput{RoomIDs: []int64{1}, Type: "SHORT_TERM", Source: "DIRECT", CheckIn: d, CheckOut: d.Add(2), GuestID: guest}); err == nil {
				mu.Lock()
				okCount++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if okCount != 1 {
		t.Fatalf("8 người đặt cùng lúc, %d người được phòng", okCount)
	}
	// Khách trả ngày nào thì khách mới nhận được ngày đó.
	room := scalar[string](e, "SELECT room_number FROM rooms WHERE id = 1")
	e.book(room, "SHORT_TERM", d.Add(2), d.Add(3), nil)
	block := map[string]any{"room_id": 1, "from": d.Add(1), "to": d.Add(4), "reason": "sửa"}
	e.expect(409, "CONFLICT", "POST", "/blocks", block)
	// Đoàn: một phòng kẹt thì không phòng nào được lưu.
	before := scalar[int64](e, "SELECT count(*) FROM bookings")
	e.expect(409, "CONFLICT", "POST", "/bookings", map[string]any{"room_ids": []int64{2, 1}, "type": "SHORT_TERM", "source": "DIRECT", "check_in": d, "check_out": d.Add(1), "guest_id": guest})
	if scalar[int64](e, "SELECT count(*) FROM bookings") != before {
		t.Fatal("đặt đoàn lỗi mà vẫn lưu một phần")
	}
	e.must("POST", "/bookings", map[string]any{"room_ids": []int64{2, 3}, "type": "SHORT_TERM", "source": "DIRECT", "check_in": d, "check_out": d.Add(1), "guest_id": guest})
	if scalar[int64](e, "SELECT count(DISTINCT group_code) FROM bookings WHERE group_code <> ''") != 1 {
		t.Fatal("hai phòng cùng đoàn không có chung mã")
	}
}

// Khách tháng trả phòng sớm: phiếu tháng sau đã lập và đã trả tiền thì trừ lại tiền phòng rồi hoàn cho khách.
func TestLeaveEarly(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	today := day.Today()
	id := e.book("P201", "LONG_TERM", today, today.AddMonths(6), nil)
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"electric": 100, "water": 10, "deposit": map[string]any{"amount": 8_000_000, "method": "CASH"}})
	next := today.NextMonth()
	e.must("POST", "/monthly", map[string]any{"month": next, "due_date": next, "readings": []any{map[string]any{"booking_id": id, "electric": 100, "water": 10}}})
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1 AND period_start = $2", id, next)
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": 8_000_000, "method": "CASH", "direction": "IN", "date": today})
	first := scalar[int64](e, "SELECT sum(total)::bigint FROM invoices WHERE booking_id = $1 AND period_start < $2", id, next)

	out := map[string]any{"electric": 110, "water": 10, "apply_deposit": true, "refund_deposit": true, "refund_method": "CASH", "dry_run": true}
	r := e.must("POST", path("/bookings/%d/check-out", id), out).(map[string]any)
	stayed := int64(2_000_000) // ở một đêm là 25%
	if first < stayed || r["rent_refund"] != 8_000_000.0 || r["remaining"] != 0.0 || r["deposit_refund"] != float64(8_000_000-stayed-35_000) {
		t.Fatal("quyết toán trả sớm sai:", first, r)
	}
	delete(out, "dry_run")
	out["refund_deposit"] = false
	if m := e.expect(409, "CONFIRM", "POST", path("/bookings/%d/check-out", id), out)["message"].(string); !strings.Contains(m, "hoàn khách 8.000.000") {
		t.Fatal("chưa hoàn mà không nhắc:", m)
	}
	out["refund_deposit"] = true
	e.must("POST", path("/bookings/%d/check-out", id), out)
	if got := scalar[int64](e, "SELECT sum(total)::bigint FROM invoices WHERE booking_id = $1", id); got != stayed+35_000 {
		t.Fatal("tổng phải trả sau khi trừ lại:", got)
	}
	if got := e.revenue(today, today); got != stayed+35_000 {
		t.Fatal("doanh thu sau khi hoàn:", got)
	}
}

// Ví dụ 1, 2, 4 trong SPEC mục 4.7: khách dài hạn từ lúc nhận phòng tới lúc trả.
func TestSpecLongTerm(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	id := e.book("P201", "LONG_TERM", day.Today(), day.Today().AddMonths(6), nil)
	// Đưa về đúng ngày của ví dụ.
	e.sql("UPDATE bookings SET check_in = '2025-01-20', check_out = '2027-07-20' WHERE id = $1", id)
	in := path("/bookings/%d/check-in", id)
	e.expect(400, "INVALID", "POST", in, map[string]any{})
	e.expect(409, "CONFIRM", "POST", in, map[string]any{"electric": 100, "water": 10})
	e.must("POST", in, map[string]any{"electric": 100, "water": 10, "deposit": map[string]any{"amount": 8_000_000, "method": "TRANSFER"}})
	first := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)
	if got := scalar[int64](e, "SELECT total FROM invoices WHERE id = $1", first); got != 4_000_000 {
		t.Fatal("VD1: tháng đầu 12 đêm phải là 4.000.000, được", got)
	}
	pay := func(invoice, amount int64, date day.Day) {
		t.Helper()
		e.must("POST", path("/invoices/%d/payments", invoice), map[string]any{"amount": amount, "method": "TRANSFER", "direction": "IN", "date": date})
	}
	pay(first, 4_000_000, "2025-01-20")
	if got := e.revenue("2025-01-01", "2025-01-31"); got != 4_000_000 {
		t.Fatal("VD1: tiền cọc bị tính vào doanh thu:", got)
	}
	// VD2: phiếu tháng 2 gồm trọn tháng tiền phòng và điện nước từ lúc nhận phòng.
	bill := map[string]any{"month": "2025-02-01", "due_date": "2025-02-05", "readings": []any{map[string]any{"booking_id": id, "electric": 200, "water": 15}}, "dry_run": true}
	preview := e.must("POST", "/monthly", bill).([]any)[0].(map[string]any)["total"]
	if n := scalar[int64](e, "SELECT count(*) FROM invoices"); n != 1 || preview != float64(8_000_000+350_000+100_000) {
		t.Fatal("VD2: xem trước sai hoặc đã lưu thật:", preview, n)
	}
	bill["dry_run"] = false
	e.must("POST", "/monthly", bill)
	e.expect(400, "INVALID", "POST", "/monthly", bill) // không lập trùng
	feb := scalar[int64](e, "SELECT max(id) FROM invoices")
	pay(feb, 8_450_000, "2025-02-05")
	// VD4: trả phòng. Nợ điện nước 600.000, hư hỏng 400.000, cọc 8.000.000.
	e.sql("UPDATE bookings SET check_in = date_trunc('month', now())::date, check_out = (date_trunc('month', now()) + interval '6 month')::date WHERE id = $1", id)
	e.sql("INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date) SELECT 'X1', $1, 'MONTHLY', 'x', date_trunc('month', now())::date, now()::date, 0, now()::date", id)
	e.sql("INSERT INTO invoice_items (invoice_id, type, description, unit_price, amount) SELECT id, 'ROOM', 'Tiền phòng tháng ' || to_char(period_start, 'MM/YYYY'), 0, 0 FROM invoices WHERE number = 'X1'")
	e.sql("UPDATE invoices SET status = 'PAID' WHERE number = 'X1'")
	before := e.revenue(day.Today(), day.Today())
	out := map[string]any{"electric": 200 + 600_000/3500.0 - 0, "water": 15, "charges": []any{map[string]any{"type": "DAMAGE", "description": "Vỡ gương", "quantity": 1, "unit_price": 400_000}},
		"apply_deposit": true, "refund_deposit": true, "refund_method": "TRANSFER", "dry_run": true}
	r := e.must("POST", path("/bookings/%d/check-out", id), out).(map[string]any)
	total := int64(r["total"].(float64))
	if total < 999_900 || total > 1_000_100 || int64(r["deposit_refund"].(float64)) != 8_000_000-total || r["remaining"] != float64(0) {
		t.Fatal("VD4: quyết toán sai:", r)
	}
	if scalar[string](e, "SELECT status FROM bookings WHERE id = $1", id) != "CHECKED_IN" {
		t.Fatal("xem trước mà đã trả phòng")
	}
	out["dry_run"] = false
	e.must("POST", path("/bookings/%d/check-out", id), out)
	if got := e.revenue(day.Today(), day.Today()) - before; got != total {
		t.Fatal("VD4: doanh thu chỉ được tăng đúng phần cấn trừ:", got)
	}
	if scalar[string](e, "SELECT clean_status FROM rooms WHERE room_number = 'P201'") != "DIRTY" {
		t.Fatal("trả phòng xong phòng phải chờ dọn")
	}
}

// Ví dụ 3: ba đêm 500, 500, 700 nghìn, thêm 100 nghìn, đã trả trước 500 nghìn.
func TestSpecShortTerm(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	id := e.book("P301", "SHORT_TERM", d, d.Add(3), map[string]any{"night_prices": map[day.Day]int64{d: 500_000, d.Add(1): 500_000, d.Add(2): 700_000}, "prepaid": map[string]any{"amount": 500_000, "method": "CASH"}})
	e.must("POST", path("/bookings/%d/charges", id), map[string]any{"type": "EXTRA", "description": "Giặt ủi", "quantity": 1, "unit_price": 100_000})
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)
	check := func(total, paid int64) {
		t.Helper()
		if a, b := scalar[int64](e, "SELECT total FROM invoices WHERE id=$1", inv), scalar[int64](e, "SELECT paid FROM invoices WHERE id=$1", inv); a != total || b != paid {
			t.Fatalf("cần %d/%d, được %d/%d", total, paid, a, b)
		}
	}
	check(1_800_000, 500_000)
	e.expect(400, "INVALID", "POST", path("/invoices/%d/payments", inv), map[string]any{"amount": 1_300_001, "method": "CASH", "direction": "IN", "date": d})
	e.must("POST", path("/bookings/%d/dates", id), map[string]any{"check_out": d.Add(2)})
	check(1_100_000, 500_000)
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{})
	e.expect(409, "CONFIRM", "POST", path("/bookings/%d/check-out", id), map[string]any{})
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": 600_000, "method": "CASH", "direction": "IN", "date": d})
	e.must("POST", path("/bookings/%d/check-out", id), map[string]any{})
	// Bán hàng trong kho không vượt số tồn.
	e.must("POST", "/products", map[string]any{"name": "Nước", "unit": "chai", "sale_price": 10_000})
	e.must("POST", "/products/1/stock", map[string]any{"type": "IN", "quantity": 5, "unit_cost": 4000})
	e.expect(400, "INVALID", "POST", "/products/1/stock", map[string]any{"type": "OUT", "quantity": 6})
	e.expect(400, "INVALID", "POST", "/products/1/stock", map[string]any{"type": "SALE", "quantity": 1, "booking_id": id}) // khách đã trả phòng
	if scalar[int64](e, "SELECT sum(amount)::bigint FROM expenses") != 20_000 {
		t.Fatal("nhập kho phải tự ghi chi phí")
	}
}

// Ví dụ 5: một hóa đơn trả hai lần ở hai tháng thì doanh thu chia theo tháng thu.
func TestSpecSplitPayment(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	id := e.book("P301", "SHORT_TERM", d, d.Add(1), map[string]any{"night_prices": map[day.Day]int64{d: 8_000_000}})
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)
	for _, p := range []struct {
		amount int64
		date   day.Day
	}{{5_000_000, "2026-02-28"}, {3_000_000, "2026-03-02"}} {
		e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": p.amount, "method": "TRANSFER", "direction": "IN", "date": p.date})
	}
	if a, b := e.revenue("2026-02-01", "2026-02-28"), e.revenue("2026-03-01", "2026-03-31"); a != 5_000_000 || b != 3_000_000 {
		t.Fatal("doanh thu theo tháng sai:", a, b)
	}
	e.must("POST", path("/payments/%d/void", scalar[int64](e, "SELECT max(id) FROM payments")), map[string]any{"reason": "nhập nhầm"})
	if e.revenue("2026-03-01", "2026-03-31") != 0 || scalar[string](e, "SELECT status FROM invoices WHERE id = $1", inv) != "PARTIAL" {
		t.Fatal("hủy khoản thu chưa cập nhật doanh thu hoặc hóa đơn")
	}
}

func TestAdjustInvoice(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	id := e.book("P201", "SHORT_TERM", day.Today(), day.Today().Add(2), nil)
	inv := scalar[int64](e, "SELECT id FROM invoices WHERE booking_id = $1", id)
	total := scalar[int64](e, "SELECT total FROM invoices WHERE id = $1", inv)
	e.must("POST", path("/invoices/%d/payments", inv), map[string]any{"amount": 300_000, "method": "CASH", "direction": "IN", "date": day.Today()})
	adjust := path("/invoices/%d/adjust", inv)
	e.expect(400, "INVALID", "POST", adjust, map[string]any{"total": total - 1})                         // thiếu lý do
	e.expect(400, "INVALID", "POST", adjust, map[string]any{"total": 200_000, "reason": "giảm quá tay"}) // thấp hơn số đã thu
	e.must("POST", adjust, map[string]any{"total": 300_000, "reason": "khách quen"})
	if got := scalar[string](e, "SELECT total || ' ' || status FROM invoices WHERE id = $1", inv); got != "300000 PAID" {
		t.Fatal("sửa hóa đơn sai:", got)
	}
}

func TestUtilityBills(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	last := day.Today().MonthStart().AddMonths(-1)
	bill := map[string]any{"month": last, "type": "ELECTRIC", "usage": 1000, "amount": 3_000_000, "add_expense": true}
	e.must("POST", "/utility-bills", bill)
	e.expect(400, "INVALID", "POST", "/utility-bills", bill) // mỗi tháng một hóa đơn
	got := e.must("GET", "/utility-bills", nil).(map[string]any)
	if n := len(got["warnings"].([]any)); n != 1 { // đang thu 3.500, bình quân 3.000
		t.Fatal("thiếu cảnh báo giá điện:", got)
	}
	if scalar[int64](e, "SELECT COALESCE(sum(amount), 0)::bigint FROM expenses") != 3_000_000 {
		t.Fatal("chưa ghi vào sổ chi")
	}
	e.must("DELETE", path("/utility-bills/%d", scalar[int64](e, "SELECT id FROM utility_bills")), nil)
	if scalar[int64](e, "SELECT count(*) FROM expenses") != 0 {
		t.Fatal("xóa hóa đơn mà khoản chi còn sót")
	}
}

func TestLostItems(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	e.must("POST", "/lost-items", map[string]any{"room_id": 1, "description": "Sạc điện thoại", "found_date": day.Today()})
	back := path("/lost-items/%d/return", scalar[int64](e, "SELECT id FROM lost_items"))
	e.must("POST", back, map[string]any{"note": "gửi bưu điện"})
	e.expect(404, "NOT_FOUND", "POST", back, map[string]any{})
}

func TestCancelWithRefund(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	id := e.book("P301", "SHORT_TERM", d.Add(1), d.Add(2), map[string]any{"night_prices": map[day.Day]int64{d.Add(1): 500_000}, "prepaid": map[string]any{"amount": 500_000, "method": "CASH"}})
	e.expect(400, "INVALID", "POST", path("/bookings/%d/cancel", id), map[string]any{"reason": "bận", "refund": 600_000, "method": "CASH"})
	e.must("POST", path("/bookings/%d/cancel", id), map[string]any{"reason": "bận", "refund": 200_000, "method": "CASH"})
	if got := e.revenue(d, d); got != 300_000 {
		t.Fatal("giữ lại 300.000 phải là doanh thu, được", got)
	}
}

func TestDeclarationExcel(t *testing.T) {
	e := setup(t)
	e.login("quanly1", "OWNER")
	d := day.Today()
	id := e.book("P301", "SHORT_TERM", d, d.Add(1), map[string]any{"guest": map[string]any{"full_name": "=HYPERLINK(\"http://x\")", "nationality": "VN", "id_type": "CCCD", "id_number": "001090000001", "gender": "MALE", "date_of_birth": "1990-05-06", "email": "thu@example.com"}})
	e.must("POST", path("/bookings/%d/guests", id), map[string]any{"guest": map[string]any{"full_name": "John", "nationality": "US", "id_type": "PASSPORT", "id_number": "A1",
		"residence_permit_type": "DL", "visa_number": "ev 778899", "visa_issued_on": "2026-01-02", "visa_issued_by": "Cục QLXNC", "entry_date": "2026-02-03", "entry_gate": "Tân Sơn Nhất"}})
	if scalar[bool](e, "SELECT bool_or(position('778899' in encode(visa_number_enc, 'escape')) > 0) FROM guests") {
		t.Fatal("số thị thực chưa được mã hóa")
	}
	e.must("POST", path("/bookings/%d/check-in", id), map[string]any{"confirm": true})
	_, out := e.do("GET", "/declarations/export", nil)
	f, err := excelize.OpenReader(bytes.NewReader(out["raw"].([]byte)))
	if err != nil {
		t.Fatal(err)
	}
	vn, _ := f.GetRows("Khách Việt Nam")
	at := slices.IndexFunc(vn, func(r []string) bool { return len(r) > 5 && r[0] == "1" })
	if at < 0 {
		t.Fatal("không thấy dòng khách Việt")
	}
	last := vn[at]
	if last[5] != "001090000001" || last[2] != "06/05/1990" {
		t.Fatal("dòng khách Việt sai:", last)
	}
	if formula, _ := f.GetCellFormula("Khách Việt Nam", fmt.Sprintf("B%d", at+1)); formula != "" {
		t.Fatal("tên khách bị hiểu thành công thức")
	}
	foreign, _ := f.GetRows("Khách nước ngoài")
	if at = slices.IndexFunc(foreign, func(r []string) bool { return len(r) > 5 && r[0] == "1" }); at < 0 {
		t.Fatal("không thấy dòng khách nước ngoài")
	}
	if row := foreign[at]; row[1] != "John" || !strings.Contains(row[len(row)-1], "THIẾU") {
		t.Fatal("dòng khách nước ngoài sai:", row)
	} else if got := strings.Join(row[7:15], "|"); got != "DL|EV778899|02/01/2026|Cục QLXNC||03/02/2026|Tân Sơn Nhất|" {
		t.Fatal("các ô thị thực sai:", got)
	}
	first := scalar[int64](e, "SELECT min(id) FROM booking_guests")
	e.must("POST", path("/declarations/%d", first), map[string]any{"ref": "TB-1"})
	if n := len(e.must("GET", "/declarations", nil).(map[string]any)["items"].([]any)); n != 1 {
		t.Fatal("còn lại phải là 1 khách chưa khai, được", n)
	}
}

func TestBackupCoversEveryTable(t *testing.T) {
	e := setup(t)
	rows, _ := e.Pool.Query(context.Background(), "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'")
	names, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		t.Fatal(err)
	}
	have := append(slices.Clone(backup.Tables), backup.Skipped...)
	slices.Sort(names)
	slices.Sort(have)
	if !slices.Equal(names, have) {
		t.Fatalf("danh sách bảng sao lưu lệch với database:\n%v\n%v", have, names)
	}
}

// Nâng cấp app: database cũ thiếu bảng mới vẫn sao lưu được, và bản đó khôi phục được sau khi nâng cấp.
func TestBackupAcrossUpgrade(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	e.sql("INSERT INTO expenses (date, category, amount) VALUES (now(), 'OTHER', 12345)")
	e.sql("UPDATE rooms SET status_id = NULL")
	e.sql("DROP TABLE shared_notes; ALTER TABLE bookings DROP COLUMN external_id")
	e.sql("DROP TABLE tax_profile, tax_forms; ALTER TABLE bookings DROP COLUMN cancelled_on; ALTER TABLE invoice_items DROP COLUMN goods; ALTER TABLE booking_charges DROP COLUMN goods; ALTER TABLE meter_readings DROP COLUMN electric_photo, DROP COLUMN water_photo")
	e.sql("DROP TABLE asset_issues, booking_assets, room_assets; ALTER TABLE bookings DROP COLUMN assets_checked_at, DROP COLUMN assets_checked_by; ALTER TABLE rooms DROP COLUMN assets_version")
	e.sql("DROP TABLE lookups, room_amenities, room_specs, room_photos, site_content, post_photos, posts, faqs, site_slides CASCADE")
	e.sql("ALTER TABLE rooms DROP COLUMN description_vi, DROP COLUMN description_en, DROP COLUMN seo_title_vi, DROP COLUMN seo_title_en, DROP COLUMN seo_description_vi, DROP COLUMN seo_description_en, DROP COLUMN is_public, DROP COLUMN status_id, DROP COLUMN status_note, DROP COLUMN status_at")
	e.sql("DROP TABLE booking_renewals, contract_settings, confirm_template; ALTER TABLE bookings DROP COLUMN confirm_sent_at, DROP COLUMN confirm_sent_via, DROP COLUMN confirm_sent_by; ALTER TABLE booking_changes DROP CONSTRAINT booking_changes_type_check, ADD CONSTRAINT booking_changes_type_check CHECK (type IN ('EXTEND','SHORTEN','MOVE_ROOM'))")
	e.sql("ALTER TABLE files DROP COLUMN visitor_id")
	e.sql("ALTER TABLE users DROP COLUMN totp_enc, DROP COLUMN totp_pending, DROP COLUMN totp_step, DROP COLUMN recovery_hashes")
	e.sql("DROP TABLE visitors, data_requests; ALTER TABLE booking_guests DROP COLUMN permit_reminded_at, DROP COLUMN permit_reminded_for, DROP COLUMN permit_reminded_by")
	e.sql("ALTER TABLE files DROP CONSTRAINT IF EXISTS files_check, DROP COLUMN room_id, DROP COLUMN site_slot, DROP COLUMN post_id, ADD CONSTRAINT files_check CHECK ((guest_id IS NULL) <> (booking_id IS NULL))")
	e.sql("ALTER TABLE bookings ADD CONSTRAINT bookings_source_check CHECK (source <> '')")
	e.sql("ALTER TABLE expenses ADD CONSTRAINT expenses_category_check CHECK (category <> '')")
	e.sql("DROP TABLE site_photos, config_values, lost_items, utility_bills, translations, booking_requests, services, message_templates, guest_links, guest_info")
	e.sql("ALTER TABLE settings DROP COLUMN request_emails; ALTER TABLE booking_fees DROP COLUMN quantity; ALTER TABLE invoices DROP COLUMN tax_mode, DROP COLUMN tax_total, DROP COLUMN emailed_at; ALTER TABLE bookings DROP COLUMN thanked_at, DROP COLUMN thanks_tries, DROP COLUMN thanks_tried_at; ALTER TABLE invoice_items DROP COLUMN tax_rate")
	e.sql("ALTER TABLE guests DROP COLUMN visa_number_enc, DROP COLUMN visa_issued_on, DROP COLUMN visa_issued_by, DROP COLUMN entry_date, DROP COLUMN entry_gate, DROP COLUMN id_issued_on, DROP COLUMN id_issued_by, DROP COLUMN id_expiry, DROP COLUMN permanent_address")
	e.sql("DROP VIEW cash_entries; DROP INDEX guests_search_idx, audit_logs_search_idx, expenses_date_idx; DROP FUNCTION fold_text(text); ALTER TABLE room_rates DROP COLUMN event_id; DROP TABLE price_events")
	e.sql("DELETE FROM goose_db_version WHERE version_id > 20261227100000")
	a, err := app.Open(ctx, e.Config)
	if err != nil {
		t.Fatal("không nâng cấp được:", err)
	}
	defer a.Pool.Close()
	list, _ := a.Service.BackupStatus(context.Background(), nil, service.Query{})
	e.sql("DELETE FROM expenses")
	if err := a.Service.RestoreFrom(ctx, list.Items[0].Name, "test"); err != nil {
		t.Fatal("bản sao lưu trước nâng cấp không khôi phục được:", err)
	}
	if scalar[int64](e, "SELECT sum(amount)::bigint FROM expenses") != 12345 || scalar[int64](e, "SELECT count(*) FROM lost_items") != 0 || scalar[int64](e, "SELECT count(*) FROM lookups") < 50 {
		t.Fatal("dữ liệu khôi phục sai")
	}
}

func TestBackupRoundTrip(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	if err := seed.Sample(ctx, e.App); err != nil {
		t.Fatal(err)
	}
	digest := func() string {
		var b strings.Builder
		for _, table := range backup.Tables {
			if table != "audit_logs" {
				b.WriteString(table + scalar[string](e, "SELECT count(*)::text || COALESCE(md5(string_agg(x::text, '|' ORDER BY x::text)), '') FROM "+table+" x"))
			}
		}
		return b.String()
	}
	e.login("quanly1", "OWNER")
	e.sql("INSERT INTO files (id, guest_id, kind, mime, size) VALUES ('11111111-1111-1111-1111-111111111111', 1, 'ID_FRONT', 'image/png', 3)")
	file := e.Config.Storage.UploadDir + "/11111111-1111-1111-1111-111111111111"
	_ = os.WriteFile(file, []byte("abc"), 0o600)
	want := digest()
	e.must("POST", "/backups", map[string]any{})
	list, _ := e.Service.BackupStatus(context.Background(), nil, service.Query{})
	name := list.Items[0].Name
	raw, _ := os.ReadFile(e.Config.Backup.Dir + "/" + name)
	if bytes.Contains(raw, []byte("quanly1")) || len(raw) < 1000 {
		t.Fatal("bản sao lưu chưa mã hóa")
	}
	if _, err := os.Stat(e.Config.Backup.RemoteDir + "/" + name); err != nil {
		t.Fatal("chưa chép sang nơi thứ hai")
	}
	e.sql("DELETE FROM expenses")
	e.sql("UPDATE rooms SET daily_price = 1")
	_ = os.Remove(file)
	restore := "/backups/" + name + "/restore"
	e.expect(400, "INVALID", "POST", restore, map[string]any{"password": "sai", "confirm": "KHOI PHUC"})
	e.expect(404, "NOT_FOUND", "GET", "/backups/..%2f..%2fetc%2fpasswd", nil)
	if err := e.Service.RestoreFrom(ctx, name, "test"); err != nil {
		t.Fatal(err)
	}
	if digest() != want {
		t.Fatal("dữ liệu sau khôi phục khác lúc sao lưu")
	}
	if got, _ := os.ReadFile(file); string(got) != "abc" {
		t.Fatal("chưa khôi phục file đính kèm")
	}
	e.expect(401, "UNAUTHORIZED", "GET", "/rooms", nil) // mọi phiên cũ bị đăng xuất
	e.login("quanly1", "OWNER")
	e.must("POST", "/expenses", map[string]any{"date": day.Today(), "category": "OTHER", "amount": 1}) // số thứ tự không đụng id cũ
	// File hỏng: báo lỗi và dữ liệu hiện tại còn nguyên.
	raw[len(raw)/2] ^= 1
	_ = os.WriteFile(e.Config.Backup.Dir+"/stayflow-20200101-000000.sfb", raw, 0o600)
	now := digest()
	if err := e.Service.RestoreFrom(ctx, "stayflow-20200101-000000.sfb", "test"); err == nil || digest() != now {
		t.Fatal("bản hỏng mà vẫn khôi phục, hoặc làm mất dữ liệu")
	}
	if err := seed.ClearSample(ctx, e.App); err != nil {
		t.Fatal(err)
	}
	if scalar[int64](e, "SELECT (SELECT count(*) FROM bookings) + (SELECT count(*) FROM payments) + (SELECT count(*) FROM products) + (SELECT count(*) FROM maintenances)") != 0 {
		t.Fatal("dữ liệu mẫu chưa xóa hết")
	}
}

// Đặt phòng cần cách liên lạc; nhận phòng thì nhắc nếu khách còn thiếu thông tin khai báo.
func TestGuestRequiredFields(t *testing.T) {
	e := setup(t)
	e.login("ql1", "OWNER")
	d := day.Today()
	guest := map[string]any{"full_name": "Khách Thiếu", "nationality": "VN", "id_type": "CCCD"}
	body := map[string]any{"room_ids": []int64{e.room("P301")}, "type": "SHORT_TERM", "source": "DIRECT", "check_in": d, "check_out": d.Add(1), "guest": guest}
	e.expect(400, "INVALID", "POST", "/bookings", body)
	guest["email"] = "thieu@example.com"
	id := int64(e.must("POST", "/bookings", body).([]any)[0].(float64))
	in := path("/bookings/%d/check-in", id)
	e.sql("UPDATE rooms SET clean_status = 'CLEAN'")
	e.expect(409, "CONFIRM", "POST", in, map[string]any{})
	e.must("POST", in, map[string]any{"confirm": true})
	added := e.must("POST", path("/bookings/%d/guests", id), map[string]any{"guest": map[string]any{"full_name": "Bạn Cùng", "nationality": "VN", "id_type": "CCCD"}})
	if n := scalar[int64](e, "SELECT id FROM guests WHERE full_name = 'Bạn Cùng'"); int64(added.(float64)) != n {
		t.Fatal("thêm khách phải trả về đúng mã hồ sơ:", added, n)
	}
}

// Mở bản sao lưu ra file đọc được: số giấy tờ và ảnh giải mã đúng, mật khẩu đăng nhập không lộ, sai khóa thì không mở được.
// File .sql mở từ bản sao lưu phải nạp được vào database trống, đủ từng dòng, và app chạy tiếp được trên đó.
func TestOpenBackupSQL(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	if err := seed.Sample(ctx, e.App); err != nil {
		t.Fatal(err)
	}
	e.sql("INSERT INTO posts (slug, title_vi, body_vi) VALUES ('thu', $1, $2)", `O'Hara \n "x"`, "dòng 1\n'); DROP TABLE rooms; --\n\\.\ttab")
	e.sql("UPDATE lookups SET name_vi = 'Tên đã sửa' WHERE id = (SELECT min(id) FROM lookups)")
	digest := func(pool *pgxpool.Pool) map[string]string {
		out := map[string]string{}
		for _, table := range backup.Tables {
			var x string
			if err := pool.QueryRow(ctx, "SELECT count(*)::text || COALESCE(md5(string_agg(x::text, '|' ORDER BY x::text)), '') FROM "+table+" x").Scan(&x); err != nil {
				t.Fatal(err)
			}
			out[table] = x
		}
		return out
	}
	e.login("ql1", "OWNER")
	e.must("POST", "/backups", map[string]any{})
	want := digest(e.Pool)
	list, _ := e.Service.BackupStatus(ctx, nil, service.Query{})
	master, _ := e.Config.MasterKey()
	res, err := backup.Open(master, e.Config.Backup.Dir+"/"+list.Items[0].Name, t.TempDir(), nil)
	if err != nil {
		t.Fatal(err)
	}
	script, _ := os.ReadFile(res.SQL)
	name := "stayflow_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	e.sql("CREATE DATABASE " + name)
	defer e.sql("DROP DATABASE " + name + " WITH (FORCE)")
	cfg := *e.Config
	cfg.Postgres.DBName = name
	conn, err := pgx.Connect(ctx, cfg.Postgres.DSN())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	if _, err := conn.PgConn().Exec(ctx, string(script)).ReadAll(); err != nil {
		t.Fatal("không nạp được:", err)
	}
	if _, err := conn.PgConn().Exec(ctx, string(script)).ReadAll(); err == nil {
		t.Fatal("nạp lần hai vào database đã có dữ liệu phải bị chặn")
	}
	a, err := app.Open(ctx, &cfg)
	if err != nil {
		t.Fatal("app không chạy được trên database vừa nạp:", err)
	}
	defer a.Pool.Close()
	for table, x := range digest(a.Pool) {
		if x != want[table] {
			t.Errorf("bảng %s khác sau khi nạp: %s, cần %s", table, x, want[table])
		}
	}
	if _, err := a.Pool.Exec(ctx, "INSERT INTO faqs (question_vi, answer_vi) VALUES ('a', 'b')"); err != nil {
		t.Error("số thứ tự tiếp theo sai:", err)
	}
}

func TestOpenBackup(t *testing.T) {
	e := setup(t)
	e.login("ql1", "OWNER")
	id := int64(e.must("POST", "/guests", map[string]any{"full_name": "=1+1", "nationality": "VN", "id_type": "CCCD", "id_number": "001090000123", "phone": "0900000000", "notes": "dòng 1\ndòng\t2 \\n"}).(float64))
	e.must("PUT", path("/rooms/%d/door-code", e.room("P301")), map[string]any{"code": "4826"})
	master, _ := e.Config.MasterKey()
	box, _ := cryptox.NewBox(master, "files")
	photo, png := "22222222-2222-2222-2222-222222222222", []byte("\x89PNG\r\n\x1a\nthu")
	e.sql("INSERT INTO files (id, guest_id, kind, mime, size) VALUES ($1, $2, 'ID_FRONT', 'image/png', 11)", photo, id)
	_ = os.WriteFile(e.Config.Storage.UploadDir+"/"+photo, box.Seal(png, photo), 0o600)
	e.must("POST", "/backups", map[string]any{})
	list, _ := e.Service.BackupStatus(context.Background(), nil, service.Query{})
	file, out := e.Config.Backup.Dir+"/"+list.Items[0].Name, t.TempDir()
	res, err := backup.Open(master, file, out, []string{e.Config.Backup.Dir + "/files"})
	if err != nil || res.Photos != 1 || res.MissingPhotos != 0 {
		t.Fatal(res, err)
	}
	if got, _ := os.ReadFile(fmt.Sprintf("%s/anh/khach-%d-mat-truoc-22222222.png", out, id)); !bytes.Equal(got, png) {
		t.Fatal("ảnh giải mã sai")
	}
	f, err := excelize.OpenFile(res.Excel)
	if err != nil {
		t.Fatal(err)
	}
	all := map[string]string{}
	for _, sheet := range f.GetSheetList() {
		rows, _ := f.GetRows(sheet)
		all[sheet] = fmt.Sprintf("%q", rows)
	}
	for sheet, want := range map[string]string{"Khách": `"=1+1"`, "Phòng": `"4826"`} {
		if !strings.Contains(all[sheet], want) {
			t.Errorf("trang %s thiếu %s", sheet, want)
		}
	}
	if !strings.Contains(all["Khách"], `"001090000123"`) || !strings.Contains(all["Khách"], fmt.Sprintf("%q", "dòng 1\ndòng\t2 \\n")) {
		t.Error("trang Khách sai số giấy tờ hoặc ghi chú")
	}
	if strings.Contains(all["Tài khoản"], "scrypt$") || strings.Contains(all["Tài khoản"], "password_hash") {
		t.Error("lộ mật khẩu đã băm")
	}
	if _, err := backup.Open(make([]byte, 32), file, t.TempDir(), nil); err == nil {
		t.Error("sai khóa mà vẫn mở được")
	}
}

// Sao lưu nhiều lần trong ngày phải còn đủ các bản gần nhất.
func TestBackupKeepsRecent(t *testing.T) {
	e := setup(t)
	e.login("ql1", "OWNER")
	for range 12 {
		e.must("POST", "/backups", map[string]any{})
	}
	if files, _ := filepath.Glob(e.Config.Backup.Dir + "/*.sfb"); len(files) != 10 {
		t.Fatal("phải giữ đúng 10 bản mới nhất, còn", len(files))
	}
}

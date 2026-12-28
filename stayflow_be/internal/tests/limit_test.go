package tests

import (
	"testing"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/routes"
)

// Bấm liên tục hay công cụ tự động chỉ chặn đúng tài khoản đó, người khác cùng mạng vẫn dùng được.
func TestUserCallLimit(t *testing.T) {
	e := setup(t)
	e.Config.Server.UserCalls = 6
	e.h, _ = routes.New(e.Config, e.Service)
	e.login("ban", "OWNER")
	blocked := 0
	for range 20 { // qua mốc phút thì tối đa 12 lần được phép
		if code, body := e.do("GET", "/services", nil); code == 429 && body["code"] == "TOO_FAST" {
			blocked++
		} else if code != 200 {
			t.Fatal(code, body)
		}
	}
	if blocked < 8 {
		t.Fatalf("chỉ chặn %d lần", blocked)
	}
	e.login("khac", "OWNER")
	e.must("GET", "/services", nil)
}

// withRedis bật Redis thật cho test nếu máy đang chạy; không có thì test vẫn chạy với database.
func withRedis(e *env) {
	if cfg, err := config.Load(); err == nil && cfg.Redis.Addr != "" {
		e.Service.Cache = cache.New(cfg.Redis, e.Config.Postgres.DBName)
		e.Cleanup(func() { _ = e.Service.Cache.Close() })
	}
}

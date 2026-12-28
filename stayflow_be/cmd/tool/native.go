package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/app"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/seed"
)

// Chạy thẳng trên máy, không cần Docker: PostgreSQL bản giải nén (biến STAYFLOW_PG chỉ tới thư mục bin của nó),
// dữ liệu trong data/pg, ảnh trong data/uploads. StayFlow.cmd ở thư mục gốc gọi vào đây.

const (
	nativeData = "data/pg"
	nativeLog  = "data/pg.log"
)

// native bật PostgreSQL rồi chạy một lệnh khác của công cụ; không kèm lệnh nào thì chạy app và mở trình duyệt.
func native(args []string) error {
	here, err := os.Getwd()
	if err != nil {
		return err
	}
	for _, dir := range []string{here, os.Getenv("STAYFLOW_PG")} {
		if strings.ContainsFunc(dir, func(r rune) bool { return r > 127 }) {
			return fmt.Errorf("PostgreSQL không chạy được trong thư mục có tên tiếng Việt có dấu:\n%s\nHãy chuyển StayFlow sang thư mục không dấu, ví dụ D:\\StayFlow", dir)
		}
	}
	if _, err := os.Stat("config/local.yaml"); errors.Is(err, os.ErrNotExist) {
		if err := initConfig(true); err != nil {
			return err
		}
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	url := fmt.Sprintf("http://127.0.0.1:%d", cfg.Server.Port)
	if len(args) == 0 && alive(url) {
		fmt.Println("StayFlow đang chạy sẵn, mở trang quản lý.")
		return browse(url + "/manage")
	}
	// Bấm Ctrl+C hay đóng cửa sổ: để máy chủ con tự dừng trước, rồi mới tắt database.
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)

	started, err := startPostgres(cfg)
	if err != nil {
		return err
	}
	if started || len(args) == 0 { // lần trước tắt ngang thì database còn chạy, app dùng lại rồi tắt luôn
		defer func() {
			fmt.Println("Đang tắt database...")
			if err := pg("pg_ctl", "stop", "-D", nativeData, "-m", "fast", "-w"); err != nil {
				fmt.Fprintln(os.Stderr, err)
			}
		}()
	}
	if err := prepare(cfg); err != nil {
		return err
	}
	if len(args) > 0 {
		return run(args)
	}
	return serve(url, stop)
}

// startPostgres trả về false khi PostgreSQL của StayFlow đã bật sẵn, để không tắt nhầm lúc xong việc.
func startPostgres(cfg *config.Config) (bool, error) {
	if _, err := os.Stat(filepath.Join(nativeData, "PG_VERSION")); errors.Is(err, os.ErrNotExist) {
		fmt.Println("Tạo database, chỉ làm một lần...")
		if err := initdb(cfg); err != nil {
			return false, err
		}
	}
	if exec.Command(bin("pg_ctl"), "status", "-D", nativeData).Run() == nil {
		return false, nil
	}
	if !free(cfg.Postgres.Port) {
		return false, fmt.Errorf("cổng %d đang có chương trình khác dùng. Tắt chương trình đó, hoặc đổi postgres.port trong config/local.yaml", cfg.Postgres.Port)
	}
	if err := pg("pg_ctl", "start", "-D", nativeData, "-l", nativeLog, "-w", "-o", fmt.Sprintf("-p %d -h 127.0.0.1", cfg.Postgres.Port)); err != nil {
		return false, fmt.Errorf("không bật được database, xem %s: %w", nativeLog, err)
	}
	return true, nil
}

func initdb(cfg *config.Config) error {
	half := nativeData + ".dang-tao" // tạo dở mà mất điện thì lần sau làm lại từ đầu, không nhầm là đã xong
	if err := errors.Join(os.RemoveAll(half), os.MkdirAll(filepath.Dir(half), 0o700)); err != nil {
		return err
	}
	secret := half + ".txt"
	if err := os.WriteFile(secret, []byte(cfg.Postgres.Password), 0o600); err != nil {
		return err
	}
	defer func() { _ = os.Remove(secret) }()
	if err := pg("initdb", "-D", half, "-U", cfg.Postgres.User, "--pwfile="+secret, "-A", "scram-sha-256", "-E", "UTF8", "--locale=C", "--locale-provider=builtin", "--builtin-locale=C.UTF-8"); err != nil {
		return err
	}
	return os.Rename(half, nativeData)
}

// prepare tạo database, các bảng, 11 phòng và tài khoản ban đầu. Có rồi thì bỏ qua.
func prepare(cfg *config.Config) error {
	ctx := context.Background()
	first := *cfg
	first.Postgres.DBName = "postgres"
	conn, err := pgx.Connect(ctx, first.Postgres.DSN())
	if err != nil {
		return err
	}
	defer func() { _ = conn.Close(ctx) }()
	var found bool
	if err := conn.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)", cfg.Postgres.DBName).Scan(&found); err != nil {
		return err
	}
	if !found {
		if _, err := conn.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{cfg.Postgres.DBName}.Sanitize()); err != nil {
			return err
		}
	}
	a, err := app.Open(ctx, cfg)
	if err != nil {
		return err
	}
	defer a.Pool.Close()
	return seed.Base(ctx, a)
}

func serve(url string, stop <-chan os.Signal) error {
	name := "bin/server"
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	server := exec.Command(filepath.FromSlash(name))
	server.Stdout, server.Stderr = os.Stdout, os.Stderr
	if err := server.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- server.Wait() }()
	for range 60 {
		select {
		case err := <-done:
			return fmt.Errorf("máy chủ không chạy được: %w", err)
		case <-time.After(500 * time.Millisecond):
		}
		if alive(url) {
			fmt.Printf("\nStayFlow đang chạy ở %s/manage\nĐể cửa sổ này mở trong lúc dùng. Muốn tắt thì bấm Ctrl+C hoặc đóng cửa sổ.\n\n", url)
			if err := browse(url + "/manage"); err != nil {
				fmt.Println("Hãy tự mở trình duyệt và vào địa chỉ trên.")
			}
			break
		}
	}
	select {
	case err := <-done:
		return err
	case <-stop:
	}
	select { // máy chủ con cũng nhận được Ctrl+C và đang tự dừng
	case <-done:
	case <-time.After(3 * time.Second):
		_ = server.Process.Kill()
	}
	return nil
}

func alive(url string) bool {
	c := http.Client{Timeout: 2 * time.Second}
	r, err := c.Get(url + "/api/v1/public/property")
	if err != nil {
		return false
	}
	_ = r.Body.Close()
	return r.StatusCode == http.StatusOK
}

func browse(url string) error {
	if os.Getenv("STAYFLOW_NO_BROWSER") != "" {
		return nil
	}
	switch runtime.GOOS {
	case "windows":
		return exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		return exec.Command("open", url).Start()
	}
	return exec.Command("xdg-open", url).Start()
}

func bin(name string) string { return filepath.Join(os.Getenv("STAYFLOW_PG"), name) }

// pg chạy một lệnh của PostgreSQL, chỉ in ra khi có lỗi. Kết quả đi qua file, vì pg_ctl start để lại tiến trình con giữ ống dẫn, đọc thẳng thì đứng mãi.
func pg(name string, args ...string) error {
	out, err := os.CreateTemp("", "stayflow-pg-*.txt")
	if err != nil {
		return err
	}
	defer func() { _, _ = out.Close(), os.Remove(out.Name()) }()
	cmd := exec.Command(bin(name), args...)
	cmd.Stdout, cmd.Stderr = out, out
	hidden(cmd)
	if err := cmd.Run(); err != nil {
		text, _ := os.ReadFile(out.Name())
		return fmt.Errorf("%s: %w\n%s", name, err, strings.TrimSpace(string(text)))
	}
	return nil
}

func free(port int) bool {
	l, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port)))
	if err != nil {
		return false
	}
	return l.Close() == nil
}

// freePort tìm cổng trống từ from trở lên, để không đụng chương trình đang có trên máy.
func freePort(from int) int {
	for p := from; p < from+50; p++ {
		if free(p) {
			return p
		}
	}
	return from
}

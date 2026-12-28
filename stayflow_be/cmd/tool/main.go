// Công cụ dòng lệnh: tạo cấu hình, dữ liệu ban đầu, dữ liệu mẫu, đặt lại mật khẩu, sao lưu, khôi phục.
package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/app"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/backup"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/legacy"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/seed"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

const usage = `Cách dùng: go run ./cmd/tool <lệnh>
  init                    tạo config/local.yaml với mật khẩu và khóa ngẫu nhiên
  native [lệnh]           chạy không cần Docker: bật PostgreSQL bản giải nén rồi chạy app, hoặc chạy một lệnh khác trong danh sách này
  compose <lệnh>          chạy docker compose với mật khẩu lấy từ config/local.yaml, VD: compose up -d --wait
  seed                    tạo 4 tài khoản và 11 phòng ban đầu
  sample                  thêm dữ liệu mẫu để xem thử
  clear-sample            xóa dữ liệu mẫu
  reset-password <tên>    đặt lại mật khẩu
  backup                  sao lưu ngay
  restore <tên file>      khôi phục từ một bản trong thư mục sao lưu
  open-backup <file> [nơi lưu]  giải mã bản .sfb ra Excel và ảnh, hoặc giải mã một ảnh tải từ MinIO
  pull-backups            tải mọi bản sao lưu từ kho S3 về máy này (khi dựng máy mới)
  import-old <thư mục data của bản cũ> [chay-that]  chuyển dữ liệu từ bản cũ; không có chay-that thì chỉ chạy thử, không ghi gì
  move-files              chép ảnh trong storage.upload_dir vào kho S3`

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "Lỗi:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 {
		return errors.New(usage)
	}
	if args[0] == "init" {
		return initConfig(false)
	}
	if args[0] == "native" {
		return native(args[1:])
	}
	if args[0] == "open-backup" && (len(args) == 2 || len(args) == 3) {
		return openBackup(args[1:])
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	if args[0] == "compose" {
		return compose(cfg, args[1:])
	}
	ctx := context.Background()
	a, err := app.Open(ctx, cfg)
	if err != nil {
		return err
	}
	defer a.Pool.Close()
	switch {
	case args[0] == "seed":
		return seed.Base(ctx, a)
	case args[0] == "sample":
		return seed.Sample(ctx, a)
	case args[0] == "clear-sample":
		return seed.ClearSample(ctx, a)
	case args[0] == "backup":
		info, err := a.Service.CreateBackup(ctx, nil)
		if err == nil {
			fmt.Println("Đã sao lưu:", filepath.Join(cfg.Backup.Dir, info.Name))
		}
		return err
	case args[0] == "pull-backups":
		n, err := a.Service.PullBackups(ctx)
		fmt.Printf("Đã tải %d bản sao lưu về %s\n", n, cfg.Backup.Dir)
		return err
	case args[0] == "move-files":
		n, err := a.Service.MoveUploads(ctx)
		fmt.Printf("Đã chép %d file vào kho S3. File gốc vẫn còn trong %s\n", n, cfg.Storage.UploadDir)
		return err
	case args[0] == "reset-password" && len(args) == 2:
		p, err := a.Service.ResetByUsername(ctx, args[1])
		if err == nil {
			fmt.Printf("Mật khẩu tạm của %s: %s\n", p.Username, p.Password)
		}
		return err
	case args[0] == "import-old" && (len(args) == 2 || len(args) == 3 && args[2] == "chay-that"):
		return importOld(ctx, a, args[1], len(args) == 2)
	case args[0] == "restore" && len(args) == 2:
		fmt.Print("Toàn bộ dữ liệu hiện tại sẽ bị thay. Gõ KHOI PHUC để tiếp tục: ")
		var x, y string
		_, _ = fmt.Scan(&x, &y)
		if x+" "+y != "KHOI PHUC" {
			return errors.New("đã hủy")
		}
		return a.Service.RestoreFrom(ctx, filepath.Base(args[1]), "Khôi phục bằng dòng lệnh từ "+filepath.Base(args[1]))
	}
	return errors.New(usage)
}

// importOld chuyển dữ liệu bản cũ sang database đang trống. Bản cũ chỉ được đọc.
func importOld(ctx context.Context, a *app.App, dir string, dryRun bool) error {
	dump, err := legacy.Read(ctx, dir)
	if err != nil {
		return err
	}
	report, err := legacy.Run(ctx, a.Pool, a.Service, dump, dryRun)
	if err != nil {
		return err
	}
	fmt.Print(report)
	switch {
	case !report.OK:
		return errors.New("có chỗ lệch, nên không ghi gì vào bản mới. Dữ liệu bản cũ vẫn nguyên")
	case dryRun:
		fmt.Println("Đây là chạy thử: mọi số đều khớp, chưa ghi gì vào bản mới. Thêm chay-that vào cuối lệnh để chuyển thật.")
	default:
		fmt.Println("Đã chuyển xong, mọi số đều khớp. Dữ liệu bản cũ vẫn nguyên.")
	}
	return nil
}

// initConfig: withoutDocker thì để trống Redis và MinIO (app tự dùng bộ nhớ và thư mục data), và chọn cổng chưa ai dùng.
func initConfig(withoutDocker bool) error {
	const target = "config/local.yaml"
	if old, err := os.ReadFile(target); err == nil {
		return addMissing(target, string(old)) // không bao giờ ghi đè: mất encryption_key cũ là mất dữ liệu đã mã hóa
	}
	raw, err := os.ReadFile("config/config.example.yaml")
	if err != nil {
		return err
	}
	key := make([]byte, 32)
	_, _ = rand.Read(key)
	password, secret, redis := randomHex(24), randomHex(24), randomHex(24)
	out := strings.Replace(strings.ReplaceAll(string(raw), "\r\n", "\n"), `encryption_key: ""`, fmt.Sprintf("encryption_key: %q", base64.StdEncoding.EncodeToString(key)), 1)
	out = strings.Replace(out, `password: ""`, fmt.Sprintf("password: %q", password), 1)
	if withoutDocker {
		out = strings.Replace(out, "port: 5440", fmt.Sprintf("port: %d", freePort(5440)), 1)
		out = strings.Replace(out, "port: 8080", fmt.Sprintf("port: %d", freePort(8080)), 1)
	} else {
		out = strings.Replace(out, `addr: ""  `, `addr: "127.0.0.1:6390"  `, 1)
		out = strings.Replace(out, `password: ""`, fmt.Sprintf("password: %q", redis), 1) // ô password trống còn lại là của Redis
		out = strings.Replace(out, `endpoint: ""`, `endpoint: "127.0.0.1:9100"`, 1)
		out = strings.Replace(out, `secret_key: ""`, fmt.Sprintf("secret_key: %q", secret), 1)
	}
	out = strings.Replace(out, "# Mẫu cấu hình. KHÔNG điền bí mật vào file này.\n# Chạy `make init` để tạo config/local.yaml với mật khẩu và khóa ngẫu nhiên.\n",
		"# Cấu hình thật, có khóa bí mật. KHÔNG đưa lên git, không gửi qua chat.\n# Chép encryption_key ra một nơi an toàn khác máy này.\n", 1)
	if err := os.WriteFile(target, []byte(out), 0o600); err != nil {
		return err
	}
	fmt.Println("Đã tạo", target+". Hãy chép encryption_key ra nơi an toàn.")
	return nil
}

// compose chạy Docker Compose với tài khoản lấy từ config/local.yaml, nên không cần file .env.
// Mật khẩu chỉ truyền qua môi trường của tiến trình con, không ghi ra đĩa và không hiện trong danh sách tiến trình.
func compose(cfg *config.Config, args []string) error {
	cmd := exec.Command("docker", append([]string{"compose", "--env-file", os.DevNull}, args...)...)
	cmd.Env = append(os.Environ(), "POSTGRES_USER="+cfg.Postgres.User, "POSTGRES_DB="+cfg.Postgres.DBName, "POSTGRES_PASSWORD="+cfg.Postgres.Password,
		"REDIS_PASSWORD="+cfg.Redis.Password, "MINIO_ROOT_USER="+cfg.S3.AccessKey, "MINIO_ROOT_PASSWORD="+cfg.S3.SecretKey)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	return cmd.Run()
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// addMissing thêm mục MinIO và Redis vào cấu hình có từ trước khi app dùng chúng. Chỉ nối thêm, không sửa dòng nào có sẵn.
func addMissing(target, old string) error {
	config := strings.TrimRight(old, "\n") + "\n"
	var added []string
	add := func(section, block string) {
		if strings.Contains(old, "\n"+section+":") {
			return
		}
		config += fmt.Sprintf(block, randomHex(24))
		added = append(added, section)
	}
	add("s3", "\n# Kho file MinIO: ảnh giấy tờ, hợp đồng, bản sao lưu (đều đã mã hóa).\ns3:\n  endpoint: \"127.0.0.1:9100\"\n  access_key: stayflow\n  secret_key: %q\n")
	add("redis", "\n# Bộ nhớ tạm cho trang công khai, báo cáo và phân tích. Redis tắt thì app vẫn chạy.\nredis:\n  addr: \"127.0.0.1:6390\"\n  password: %q\n  db: 0\n  ttl_seconds: 300\n")
	if len(added) == 0 {
		fmt.Println(target, "đã có, giữ nguyên.")
		return nil
	}
	if err := os.WriteFile(target, []byte(config), 0o600); err != nil {
		return err
	}
	fmt.Println("Đã thêm mục", strings.Join(added, ", "), "vào", target+".")
	return nil
}

// openBackup giải mã ra file đọc được. Không cần database; máy không có config/local.yaml thì hỏi encryption_key.
func openBackup(args []string) error {
	path, dirs := args[0], []string{filepath.Join(filepath.Dir(args[0]), "files")}
	var master []byte
	if cfg, err := config.Load(); err == nil {
		if master, err = cfg.MasterKey(); err != nil {
			return err
		}
		dirs = append(dirs, filepath.Join(cfg.Backup.Dir, "files"))
	} else if _, statErr := os.Stat("config/local.yaml"); !errors.Is(statErr, os.ErrNotExist) {
		return err
	} else if master, err = askKey(); err != nil {
		return err
	}
	base := strings.TrimSuffix(filepath.Base(path), ".sfb")
	out := filepath.Join("data/opened", base)
	if len(args) == 2 {
		out = args[1]
	}
	if !strings.HasSuffix(path, ".sfb") {
		to, err := backup.OpenFile(master, path, out)
		if err == nil {
			fmt.Println("Đã giải mã:", to)
		}
		return err
	}
	res, err := backup.Open(master, path, out, dirs)
	if err != nil {
		return err
	}
	var total int64
	for _, n := range res.Manifest.Counts {
		total += n
	}
	fmt.Printf("Bản sao lưu lúc %s: %d bảng, %d dòng.\n", res.Manifest.CreatedAt.In(day.VN).Format("15:04 02/01/2006"), len(res.Manifest.Counts), total)
	fmt.Printf("Để xem:  %s\nĐể nạp:  %s (vào database trống, xem documents/BACKUP_GUIDE.md)\nẢnh:     %d ảnh trong %s\n", res.Excel, res.SQL, res.Photos, filepath.Join(res.Folder, "anh"))
	if res.MissingPhotos > 0 {
		fmt.Printf("Thiếu %d ảnh: file .sfb không chứa ảnh. Tải thêm thư mục files trong bucket stayflow-backups, đặt cạnh file .sfb rồi chạy lại.\n", res.MissingPhotos)
	}
	return nil
}

func askKey() ([]byte, error) {
	fmt.Print("Máy này không có config/local.yaml. Dán encryption_key rồi bấm Enter (không hiện khi gõ): ")
	echo := func(mode string) { c := exec.Command("stty", mode); c.Stdin = os.Stdin; _ = c.Run() }
	echo("-echo")
	var key string
	_, err := fmt.Scanln(&key)
	echo("echo")
	fmt.Println()
	if err != nil {
		return nil, err
	}
	return (&config.Config{Security: config.Security{EncryptionKey: key}}).MasterKey()
}

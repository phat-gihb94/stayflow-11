// Package config đọc file YAML. Mọi khóa bí mật nằm trong config/local.yaml (không đưa lên git).
package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/spf13/viper"
)

type Config struct {
	App      App      `mapstructure:"app"`
	Server   Server   `mapstructure:"server"`
	Postgres Postgres `mapstructure:"postgres"`
	Security Security `mapstructure:"security"`
	Storage  Storage  `mapstructure:"storage"`
	S3       S3       `mapstructure:"s3"`
	Redis    Redis    `mapstructure:"redis"`
	Backup   Backup   `mapstructure:"backup"`
	Email    Email    `mapstructure:"email"`
	Logger   Logger   `mapstructure:"logger"`
}

type App struct {
	Env string `mapstructure:"env"` // local | prod
}

func (a App) IsProd() bool { return a.Env == "prod" }

type Server struct {
	Host           string   `mapstructure:"host"`
	Port           int      `mapstructure:"port"`
	TrustedProxies []string `mapstructure:"trusted_proxies"`
	CORSOrigins    []string `mapstructure:"cors_origins"`
	PublicReads    int      `mapstructure:"public_reads_per_minute"`  // mỗi địa chỉ được đọc trang công khai bao nhiêu lần một phút, kể cả ảnh
	PublicWrites   int      `mapstructure:"public_writes_per_minute"` // đăng nhập, gửi yêu cầu đặt phòng, mở trang khách
	UserCalls      int      `mapstructure:"user_calls_per_minute"`    // mỗi tài khoản đã đăng nhập được gọi API bao nhiêu lần một phút, kể cả ảnh
	WebDir         string   `mapstructure:"web_dir"`                  // thư mục giao diện đã build; để trống thì chỉ chạy API
}

type Postgres struct {
	Host     string `mapstructure:"host"`
	Port     int    `mapstructure:"port"`
	User     string `mapstructure:"user"`
	Password string `mapstructure:"password"`
	DBName   string `mapstructure:"dbname"`
	SSLMode  string `mapstructure:"sslmode"`
	MaxConns int32  `mapstructure:"max_conns"`
}

type Security struct {
	EncryptionKey     string `mapstructure:"encryption_key"`
	SessionDays       int    `mapstructure:"session_days"`
	CookieSecure      bool   `mapstructure:"cookie_secure"`
	MaxLoginAttempts  int    `mapstructure:"max_login_attempts"`
	LoginLockMinutes  int    `mapstructure:"login_lock_minutes"`
	MinPasswordLength int    `mapstructure:"min_password_length"`
}

type Storage struct {
	UploadDir   string `mapstructure:"upload_dir"`
	MaxUploadMB int64  `mapstructure:"max_upload_mb"`
}

// Redis là bộ nhớ tạm cho trang công khai và các bảng số liệu. Để trống addr thì không dùng.
type Redis struct {
	Addr       string `mapstructure:"addr"`
	Password   string `mapstructure:"password"`
	DB         int    `mapstructure:"db"`
	TTLSeconds int    `mapstructure:"ttl_seconds"`
}

// S3 là kho file MinIO. Để trống endpoint thì ảnh nằm trong storage.upload_dir.
type S3 struct {
	Endpoint      string `mapstructure:"endpoint"`
	AccessKey     string `mapstructure:"access_key"`
	SecretKey     string `mapstructure:"secret_key"`
	Region        string `mapstructure:"region"`
	UseSSL        bool   `mapstructure:"use_ssl"`
	BucketFiles   string `mapstructure:"bucket_files"`
	BucketBackups string `mapstructure:"bucket_backups"`
}

// OffSite: kho nằm ở máy khác. MinIO trên cùng máy không cứu được dữ liệu khi hỏng ổ đĩa.
func (s S3) OffSite() bool {
	host, _, _ := strings.Cut(s.Endpoint, ":")
	return host != "" && host != "127.0.0.1" && host != "localhost" && host != "minio"
}

type Backup struct {
	Enabled      bool   `mapstructure:"enabled"`
	Dir          string `mapstructure:"dir"`
	RemoteDir    string `mapstructure:"remote_dir"`
	QuietMinutes int    `mapstructure:"quiet_minutes"`
}

// Email là tài khoản SMTP để gửi thư báo. Để trống thì không gửi.
type Email struct {
	SMTP     string `mapstructure:"from_email_smtp"`
	Port     int    `mapstructure:"from_email_port"`
	User     string `mapstructure:"from_email_user"`
	Password string `mapstructure:"from_email_password"`
	TestTo   string `mapstructure:"test_to"` // có giá trị thì mọi thư chỉ gửi tới đây
}

func (e Email) Enabled() bool { return e.SMTP != "" && e.User != "" && e.Password != "" }

type Logger struct {
	Level    string `mapstructure:"level"`
	Filename string `mapstructure:"filename"`
}

// Load đọc CONFIG_PATH, mặc định config/local.yaml.
// Mọi giá trị chỉ lấy từ file này; không đọc .env hay biến môi trường.
func Load() (*Config, error) {
	path := os.Getenv("CONFIG_PATH")
	if path == "" {
		path = "config/local.yaml"
	}
	v := viper.New()
	v.SetConfigFile(path)
	v.SetConfigType("yaml")
	for key, value := range map[string]any{
		"app.env": "local", "server.host": "127.0.0.1", "server.port": 8080, "server.public_reads_per_minute": 600, "server.public_writes_per_minute": 30, "server.user_calls_per_minute": 600,
		"redis.addr": "", "redis.password": "", "redis.db": 0, "redis.ttl_seconds": 300, "postgres.sslmode": "disable", "postgres.max_conns": 10,
		"security.session_days": 14, "security.max_login_attempts": 5, "security.login_lock_minutes": 15, "security.min_password_length": 10,
		"s3.endpoint": "", "s3.access_key": "", "s3.secret_key": "", "s3.region": "us-east-1", "s3.use_ssl": false, "s3.bucket_files": "stayflow-files", "s3.bucket_backups": "stayflow-backups",
		"email.from_email_smtp": "", "email.from_email_port": 587, "email.from_email_user": "", "email.from_email_password": "", "email.test_to": "",
		"storage.upload_dir": "data/uploads", "storage.max_upload_mb": 10,
		"backup.enabled": true, "backup.dir": "data/backups", "backup.quiet_minutes": 15, "logger.level": "info",
	} {
		v.SetDefault(key, value)
	}
	if err := v.ReadInConfig(); err != nil {
		return nil, fmt.Errorf("không đọc được %s (chạy `make init` để tạo): %w", path, err)
	}
	var c Config
	if err := v.Unmarshal(&c); err != nil {
		return nil, err
	}
	return &c, c.validate()
}

func (c *Config) validate() error {
	if _, err := c.MasterKey(); err != nil {
		return err
	}
	if c.App.IsProd() {
		if !c.Security.CookieSecure {
			return errors.New("security.cookie_secure phải là true khi app.env = prod (bắt buộc có HTTPS)")
		}
		if len(c.Postgres.Password) < 16 {
			return errors.New("postgres.password quá ngắn cho môi trường prod")
		}
	}
	if c.S3.Endpoint != "" && (c.S3.AccessKey == "" || len(c.S3.SecretKey) < 8) {
		return errors.New("s3.access_key và s3.secret_key chưa điền")
	}
	for _, o := range c.Server.CORSOrigins {
		if o == "*" {
			return errors.New("server.cors_origins không được dùng *")
		}
	}
	return nil
}

func (c *Config) MasterKey() ([]byte, error) {
	key, err := base64.StdEncoding.DecodeString(c.Security.EncryptionKey)
	if err != nil || len(key) != 32 {
		return nil, errors.New("security.encryption_key phải là 32 byte dạng base64 (chạy `make init` để tạo)")
	}
	return key, nil
}

func (p Postgres) DSN() string {
	quote := func(s string) string { return "'" + strings.NewReplacer("\\", "\\\\", "'", "\\'").Replace(s) + "'" }
	return fmt.Sprintf("host=%s port=%d user=%s password=%s dbname=%s sslmode=%s timezone=Asia/Ho_Chi_Minh",
		quote(p.Host), p.Port, quote(p.User), quote(p.Password), quote(p.DBName), p.SSLMode)
}

package tests

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/backup"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/storage"
)

// Máy hỏng: chỉ còn kho S3 và khóa mã hóa. Phải dựng lại được cả dữ liệu lẫn ảnh. Dùng bucket tạm, không đụng bucket thật.
func TestS3DisasterRecovery(t *testing.T) {
	real, err := config.Load()
	if err != nil || real.S3.Endpoint == "" {
		t.Skip("chưa cấu hình s3")
	}
	e := setup(t)
	ctx := context.Background()
	cfg := *e.Config
	cfg.S3 = real.S3
	suffix := fmt.Sprint(time.Now().UnixNano())
	cfg.S3.BucketFiles, cfg.S3.BucketBackups = "test-files-"+suffix, "test-backups-"+suffix
	if err := storage.Prepare(ctx, &cfg); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		c, _ := minio.New(cfg.S3.Endpoint, &minio.Options{Creds: credentials.NewStaticV4(cfg.S3.AccessKey, cfg.S3.SecretKey, ""), Secure: cfg.S3.UseSSL})
		for _, b := range []string{cfg.S3.BucketFiles, cfg.S3.BucketBackups} {
			for o := range c.ListObjects(ctx, b, minio.ListObjectsOptions{Recursive: true}) {
				_ = c.RemoveObject(ctx, b, o.Key, minio.RemoveObjectOptions{})
			}
			if err := c.RemoveBucket(ctx, b); err != nil {
				t.Error("chưa xóa được bucket tạm", b, err)
			}
		}
	})
	s, err := service.New(&cfg, e.Pool)
	if err != nil {
		t.Fatal(err)
	}
	e.login("quanly", "OWNER")
	guest := scalar[int64](e, "INSERT INTO guests (full_name) VALUES ('Anna') RETURNING id")
	png := append([]byte("\x89PNG\r\n\x1a\n"), bytes.Repeat([]byte("x"), 100)...)
	actor := &service.Actor{ID: scalar[int64](e, "SELECT id FROM users WHERE username = 'quanly'")}
	if err := s.Upload(ctx, actor, service.FileOwner{GuestID: &guest}, "ID_FRONT", bytes.NewReader(png)); err != nil {
		t.Fatal(err)
	}
	id := scalar[string](e, "SELECT id::text FROM files")
	uploads, _ := storage.Uploads(&cfg)
	if raw, err := uploads.Get(ctx, id); err != nil || bytes.Contains(raw, []byte("PNG")) {
		t.Fatal("ảnh phải nằm trong kho và đã mã hóa", err)
	}
	info, err := s.CreateBackup(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}

	// Mất sạch thư mục trong máy, ảnh trong kho và dữ liệu.
	if err := os.RemoveAll(cfg.Backup.Dir); err != nil {
		t.Fatal(err)
	}
	if err := uploads.Delete(ctx, id); err != nil {
		t.Fatal(err)
	}
	e.sql("DELETE FROM files")
	e.sql("DELETE FROM guests")
	if _, _, err := s.OpenFile(ctx, id); err == nil {
		t.Fatal("ảnh phải mất rồi")
	}
	m, err := backup.New(&cfg, e.Pool)
	if err != nil {
		t.Fatal(err)
	}
	if n, err := m.Pull(ctx); err != nil || n != 1 {
		t.Fatal(n, err)
	}
	if _, err := os.Stat(filepath.Join(cfg.Backup.Dir, "files", id)); err != nil {
		t.Fatal(err)
	}
	if err := s.RestoreFrom(ctx, info.Name, "test"); err != nil {
		t.Fatal(err)
	}
	if data, mime, err := s.OpenFile(ctx, id); err != nil || mime != "image/png" || !bytes.Equal(data, png) {
		t.Fatal("ảnh khôi phục sai", mime, err)
	}
	if err := s.DeleteFile(ctx, actor, id); err != nil {
		t.Fatal(err)
	}
	if _, err := uploads.Get(ctx, id); err == nil {
		t.Fatal("xóa file thì kho cũng phải mất")
	}
}

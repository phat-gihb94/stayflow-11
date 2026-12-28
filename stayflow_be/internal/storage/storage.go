// Package storage: nơi cất file. Có hai loại, cùng một cách dùng: thư mục trong máy, hoặc S3 (MinIO).
// Dữ liệu đưa vào đây luôn đã được mã hóa từ trước.
package storage

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
)

// ErrNotExist trùng với lỗi của os, để nơi gọi chỉ cần kiểm tra một kiểu.
var ErrNotExist = os.ErrNotExist

type Object struct {
	Name string
	Size int64
	Time time.Time
}

type Store interface {
	Put(ctx context.Context, name string, data []byte) error
	Get(ctx context.Context, name string) ([]byte, error)
	Delete(ctx context.Context, name string) error // file không có thì coi như xong
	List(ctx context.Context, prefix string) ([]Object, error)
}

// Uploads là nơi cất ảnh giấy tờ và hợp đồng.
func Uploads(cfg *config.Config) (Store, error) {
	if cfg.S3.Endpoint == "" {
		return Dir(cfg.Storage.UploadDir), nil
	}
	return newS3(cfg.S3, cfg.S3.BucketFiles)
}

// Backups là nơi cất bản sao lưu thứ hai; nil khi chưa cấu hình S3.
func Backups(cfg *config.Config) (Store, error) {
	if cfg.S3.Endpoint == "" {
		return nil, nil
	}
	return newS3(cfg.S3, cfg.S3.BucketBackups)
}

// ───────────── Thư mục ─────────────

type Dir string

func (d Dir) Put(_ context.Context, name string, data []byte) error {
	path := filepath.Join(string(d), filepath.FromSlash(name))
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	// Ghi ra file tạm rồi đổi tên, để mất điện giữa chừng không để lại file dở dang.
	if err := os.WriteFile(path+".tmp", data, 0o600); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}

func (d Dir) Get(_ context.Context, name string) ([]byte, error) {
	return os.ReadFile(filepath.Join(string(d), filepath.FromSlash(name)))
}

func (d Dir) Delete(_ context.Context, name string) error {
	err := os.Remove(filepath.Join(string(d), filepath.FromSlash(name)))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (d Dir) List(_ context.Context, prefix string) ([]Object, error) {
	out := []Object{}
	err := filepath.WalkDir(string(d), func(path string, e fs.DirEntry, err error) error {
		if err != nil || e.IsDir() {
			return err
		}
		rel, err := filepath.Rel(string(d), path)
		if err != nil {
			return err
		}
		name := filepath.ToSlash(rel)
		if !strings.HasPrefix(name, prefix) || strings.HasSuffix(name, ".tmp") {
			return nil
		}
		fi, err := e.Info()
		if err != nil {
			return err
		}
		out = append(out, Object{name, fi.Size(), fi.ModTime()})
		return nil
	})
	if errors.Is(err, os.ErrNotExist) {
		return out, nil
	}
	return out, err
}

// ───────────── S3 ─────────────

type s3 struct {
	c      *minio.Client
	bucket string
}

func newS3(cfg config.S3, bucket string) (Store, error) {
	c, err := minio.New(cfg.Endpoint, &minio.Options{Creds: credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""), Secure: cfg.UseSSL, Region: cfg.Region})
	if err != nil {
		return nil, fmt.Errorf("cấu hình s3 không đúng: %w", err)
	}
	return &s3{c, bucket}, nil
}

// Prepare tạo bucket nếu chưa có. Thử lại vài giây vì MinIO có thể vừa mới bật.
func Prepare(ctx context.Context, cfg *config.Config) error {
	if cfg.S3.Endpoint == "" {
		return nil
	}
	for _, bucket := range []string{cfg.S3.BucketFiles, cfg.S3.BucketBackups} {
		st, err := newS3(cfg.S3, bucket)
		if err != nil {
			return err
		}
		c := st.(*s3).c
		for try := 0; ; try++ {
			var ok bool
			ok, err = c.BucketExists(ctx, bucket)
			if err == nil && !ok {
				err = c.MakeBucket(ctx, bucket, minio.MakeBucketOptions{Region: cfg.S3.Region})
			}
			if err == nil {
				break
			}
			if try == 10 || minio.ToErrorResponse(err).StatusCode == 403 {
				return fmt.Errorf("không dùng được kho file S3 tại %s (đã chạy `make db` chưa?): %w", cfg.S3.Endpoint, err)
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(time.Second):
			}
		}
	}
	return nil
}

func (s *s3) Put(ctx context.Context, name string, data []byte) error {
	_, err := s.c.PutObject(ctx, s.bucket, name, bytes.NewReader(data), int64(len(data)), minio.PutObjectOptions{ContentType: "application/octet-stream"})
	return err
}

func (s *s3) Get(ctx context.Context, name string) ([]byte, error) {
	o, err := s.c.GetObject(ctx, s.bucket, name, minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	defer o.Close()
	data, err := io.ReadAll(o)
	if minio.ToErrorResponse(err).Code == "NoSuchKey" {
		return nil, ErrNotExist
	}
	return data, err
}

func (s *s3) Delete(ctx context.Context, name string) error {
	return s.c.RemoveObject(ctx, s.bucket, name, minio.RemoveObjectOptions{})
}

func (s *s3) List(ctx context.Context, prefix string) ([]Object, error) {
	ctx, stop := context.WithCancel(ctx) // dừng luồng đọc nếu thoát giữa chừng
	defer stop()
	out := []Object{}
	for o := range s.c.ListObjects(ctx, s.bucket, minio.ListObjectsOptions{Prefix: prefix, Recursive: true}) {
		if o.Err != nil {
			return nil, o.Err
		}
		out = append(out, Object{o.Key, o.Size, o.LastModified})
	}
	return out, nil
}

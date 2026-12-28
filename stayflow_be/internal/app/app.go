// Package app nối các phần lại với nhau. Server và công cụ dòng lệnh dùng chung.
package app

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/backup"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/service"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/storage"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/sql/schema"
)

type App struct {
	Config  *config.Config
	Pool    *pgxpool.Pool
	Service *service.Service
}

func Open(ctx context.Context, cfg *config.Config) (*App, error) {
	pc, err := pgxpool.ParseConfig(cfg.Postgres.DSN())
	if err != nil {
		return nil, err
	}
	pc.MaxConns = cfg.Postgres.MaxConns
	pool, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		return nil, fmt.Errorf("không kết nối được PostgreSQL (đã chạy `make db` chưa?): %w", err)
	}
	if err := storage.Prepare(ctx, cfg); err != nil {
		return nil, err
	}
	if err := migrate(ctx, cfg, pool); err != nil {
		return nil, err
	}
	s, err := service.New(cfg, pool)
	if err != nil {
		return nil, err
	}
	s.Cache.Clear() // bản mới có thể đổi cấu trúc dữ liệu, không dùng lại thứ bản cũ đã cất
	return &App{cfg, pool, s}, s.SyncRBAC(ctx)
}

// migrate tự nâng cấp database khi khởi động, và sao lưu trước nếu đang có dữ liệu.
func migrate(ctx context.Context, cfg *config.Config, pool *pgxpool.Pool) error {
	db := stdlib.OpenDBFromPool(pool)
	defer db.Close()
	p, err := goose.NewProvider(goose.DialectPostgres, db, schema.FS)
	if err != nil {
		return err
	}
	pending, err := p.HasPending(ctx)
	if err != nil || !pending {
		return err
	}
	if version, err := p.GetDBVersion(ctx); err != nil {
		return err
	} else if version > 0 && cfg.Backup.Enabled {
		m, err := backup.New(cfg, pool)
		if err != nil {
			return err
		}
		if _, err := m.Create(ctx); err != nil {
			return fmt.Errorf("chưa nâng cấp database vì không sao lưu được: %w", err)
		}
	}
	_, err = p.Up(ctx)
	return err
}

// Package service chứa toàn bộ nghiệp vụ. Không import gin ở đây.
package service

import (
	"context"
	"errors"
	"golang.org/x/text/unicode/norm"
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/backup"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/config"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/constants"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/mail"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/storage"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
)

type Service struct {
	cfg   *config.Config
	pool  *pgxpool.Pool
	q     *repo.Queries // chỉ dùng để ĐỌC; mọi thao tác ghi đi qua write()
	pii   *cryptox.Box
	files *cryptox.Box
	store storage.Store // ảnh giấy tờ, hợp đồng
	Cache *cache.Cache
	dummy string

	backup *backup.Manager

	newRequest chan struct{} // có yêu cầu đặt phòng mới, gửi thư ngay
	send       func(ctx context.Context, c config.Email, fromName string, to []string, m mail.Mail) error
}

// SetMailer thay cách gửi thư, dùng trong test.
func (s *Service) SetMailer(f func(context.Context, config.Email, string, []string, mail.Mail) error) {
	s.send = f
}

func New(cfg *config.Config, pool *pgxpool.Pool) (*Service, error) {
	master, err := cfg.MasterKey()
	if err != nil {
		return nil, err
	}
	pii, err := cryptox.NewBox(master, "pii")
	if err != nil {
		return nil, err
	}
	files, err := cryptox.NewBox(master, "files")
	if err != nil {
		return nil, err
	}
	store, err := storage.Uploads(cfg)
	if err != nil {
		return nil, err
	}
	bk, err := backup.New(cfg, pool)
	if err != nil {
		return nil, err
	}
	dummy, err := cryptox.HashPassword("khong-ton-tai")
	return &Service{cfg: cfg, pool: pool, q: repo.New(pool), pii: pii, files: files, store: store, Cache: cache.New(cfg.Redis, cfg.Postgres.DBName), dummy: dummy, backup: bk, newRequest: make(chan struct{}, 1), send: mail.Send}, err
}

// Actor là người đang thao tác. Quyền được tính lại từ database ở MỖI request.
type Actor struct {
	ID                 int64      `json:"id"`
	Username           string     `json:"username"`
	FullName           string     `json:"full_name"`
	RoleID             int64      `json:"role_id"`
	RoleName           string     `json:"role_name"`
	Permissions        []string   `json:"permissions"`
	GrantRole          string     `json:"grant_role,omitempty"`
	GrantEndsAt        *time.Time `json:"grant_ends_at,omitempty"`
	MustChangePassword bool       `json:"must_change_password"`
	TwoStep            bool       `json:"two_step"`
}

// SeesNames: người chỉ có quyền phòng, như nhân viên dọn phòng, không thấy tên khách.
func (a *Actor) SeesNames() bool {
	return a.Can(constants.BookingsView) || a.Can(constants.GuestsView)
}

func (a *Actor) Can(permission string) bool { return slices.Contains(a.Permissions, permission) }

// Log là một dòng nhật ký. Không ghi số giấy tờ, SĐT, mật khẩu, mã cửa vào Summary.
type Log struct {
	Action, Entity, Summary string
	EntityID                int64
}

var errNoLog = errors.New("thao tác ghi dữ liệu nhưng không có nhật ký")

// write chạy một thao tác ghi trong giao dịch và BẮT BUỘC có nhật ký; thiếu nhật ký thì hủy cả giao dịch.
func (s *Service) write(ctx context.Context, actor *Actor, fn func(q *repo.Queries) (Log, error)) error {
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		log, err := fn(q)
		if err != nil {
			return err
		}
		return writeLog(ctx, q, actor, log)
	})
	s.Cache.Clear() // cả khi lỗi: mất kết nối đúng lúc commit thì không biết đã ghi hay chưa
	return err
}

func writeLog(ctx context.Context, q *repo.Queries, actor *Actor, log Log) error {
	if log.Action == "" || log.Summary == "" {
		return errNoLog
	}
	p := repo.InsertAuditParams{Action: log.Action, Entity: log.Entity, Summary: log.Summary}
	if log.EntityID != 0 {
		p.EntityID = strconv.FormatInt(log.EntityID, 10)
	}
	if actor != nil {
		p.UserID = &actor.ID
		p.ViaGrant = actor.GrantEndsAt != nil
	}
	return q.InsertAudit(ctx, p)
}

type Page struct {
	Page  int32 `form:"page"`
	Limit int32 `form:"limit"`
}

func (p Page) bounds() (limit, offset int32) {
	limit = p.Limit
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	return limit, max(min(p.Page, 100_000)-1, 0) * limit
}

// all là số dòng tối đa cho những chỗ cần đọc hết, ví dụ tính tổng.
const all = math.MaxInt32

// Query là phần chung của mọi danh sách: trang, số dòng, chữ cần tìm, một bộ lọc.
type Query struct {
	Page
	Search string `form:"search" binding:"max=100"`
	Status string `form:"status" binding:"max=40"`
}

// Has báo chữ cần tìm có nằm trong các đoạn chữ không, bỏ qua hoa thường và dấu tiếng Việt. Giống hàm fold_text trong database.
func (q Query) Has(texts ...string) bool {
	return strings.Contains(fold(strings.Join(texts, " ")), fold(strings.TrimSpace(q.Search)))
}

func fold(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return r
	}, norm.NFD.String(strings.ToLower(s)))
	return strings.ReplaceAll(s, "đ", "d")
}

// PageOf cắt một trang từ danh sách ngắn đã đọc hết (phòng, sản phẩm, tài khoản...). Bảng lớn dần theo thời gian phải cắt bằng LIMIT trong SQL.
func PageOf[T any](rows []T, p Page) List[T] {
	limit, offset := p.bounds()
	from := min(int(offset), len(rows))
	return List[T]{Items: rows[from:min(from+int(limit), len(rows))], Total: int64(len(rows))}
}

// listOf dựng kết quả từ câu SQL có cột total_count.
func listOf[T any](rows []T, err error, total func(T) int64) (List[T], error) {
	out := List[T]{Items: rows}
	if len(rows) > 0 {
		out.Total = total(rows[0])
	}
	return out, err
}

type List[T any] struct {
	Items []T   `json:"items"`
	Total int64 `json:"total"`
}

func stale(rows int64, err error) error {
	if err == nil && rows == 0 {
		return apperr.Stale
	}
	return err
}

func ptr[T any](v T) *T { return &v }

// StartBackups chạy bộ sao lưu tự động cho tới khi ctx kết thúc.
func (s *Service) StartBackups(ctx context.Context, onError func(error)) {
	go s.backup.Run(ctx, s.Changes, onError)
}

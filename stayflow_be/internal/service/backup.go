package service

import (
	"context"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
	"slices"
	"time"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/backup"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

type BackupStatus struct {
	List[backup.Info]
	Enabled   bool   `json:"enabled"`
	Remote    bool   `json:"remote"` // có nơi lưu thứ hai ngoài máy này chưa
	LastError string `json:"last_error,omitempty"`
	Stale     bool   `json:"stale"` // quá 2 ngày chưa có bản mới
}

func (s *Service) BackupStatus(_ context.Context, _ *Actor, in Query) (*BackupStatus, error) {
	list, err := s.backup.List()
	found := slices.DeleteFunc(slices.Clone(list), func(x backup.Info) bool { return !in.Has(x.Name, day.Of(x.CreatedAt).VN()) })
	page := PageOf(found, in.Page)
	return &BackupStatus{List: page, Enabled: s.cfg.Backup.Enabled, Remote: s.cfg.Backup.RemoteDir != "" || s.cfg.S3.OffSite(), LastError: s.backup.LastError(),
		Stale: len(list) == 0 || time.Since(list[0].CreatedAt) > 48*time.Hour}, err
}

func (s *Service) logOnly(ctx context.Context, actor *Actor, action, summary string) error {
	return s.write(ctx, actor, func(*repo.Queries) (Log, error) { return Log{Action: action, Entity: "backup", Summary: summary}, nil })
}

func (s *Service) CreateBackup(ctx context.Context, actor *Actor) (*backup.Info, error) {
	if err := s.logOnly(ctx, actor, "BACKUP", "Sao lưu thủ công"); err != nil {
		return nil, err
	}
	return s.backup.Create(ctx)
}

func (s *Service) InspectBackup(name string) (*backup.Manifest, error) { return s.backup.Inspect(name) }

func (s *Service) BackupPath(ctx context.Context, actor *Actor, name string) (string, error) {
	path, err := s.backup.Path(name)
	if err != nil {
		return "", err
	}
	return path, s.logOnly(ctx, actor, "DOWNLOAD", "Tải bản sao lưu "+name)
}

type RestoreInput struct {
	Password string `json:"password" binding:"required,max=200"`
	Confirm  string `json:"confirm" binding:"required"`
}

func (s *Service) RestoreBackup(ctx context.Context, actor *Actor, name string, in RestoreInput) error {
	if in.Confirm != "KHOI PHUC" {
		return apperr.Field("confirm", "Hãy gõ đúng KHOI PHUC để xác nhận.")
	}
	if err := s.CheckPassword(ctx, actor, in.Password, "password"); err != nil {
		return err
	}
	return s.RestoreFrom(ctx, name, "Khôi phục từ "+name+", người thực hiện: "+actor.FullName)
}

// RestoreFrom: nhật ký không gắn tài khoản vì người khôi phục có thể chưa tồn tại trong dữ liệu cũ.
func (s *Service) RestoreFrom(ctx context.Context, name, summary string) error {
	_, err := s.backup.Restore(ctx, name)
	s.Cache.Clear()
	if err != nil {
		return err
	}
	if err := s.SyncRBAC(ctx); err != nil {
		return err
	}
	return s.logOnly(ctx, nil, "RESTORE", summary)
}

// Changes cho bộ lập lịch biết có gì mới để sao lưu không.
func (s *Service) Changes(ctx context.Context, since time.Time) (int64, time.Time, time.Time, error) {
	r, err := s.q.AuditRangeSince(ctx, since)
	return r.Total, r.FirstAt, r.LastAt, err
}

func (s *Service) PullBackups(ctx context.Context) (int, error) { return s.backup.Pull(ctx) }

func (s *Service) MoveUploads(ctx context.Context) (int, error) {
	if s.cfg.S3.Endpoint == "" {
		return 0, apperr.Bad("Chưa cấu hình mục s3 trong config/local.yaml.")
	}
	return s.backup.MoveUploads(ctx, s.cfg.Storage.UploadDir)
}

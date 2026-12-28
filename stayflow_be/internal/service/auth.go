package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/constants"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

type LoginInput struct {
	Username string `json:"username" binding:"required,max=60"`
	Password string `json:"password" binding:"required,max=200"`
	Code     string `json:"code" binding:"max=30"` // bước hai, chỉ cần khi tài khoản đã bật
}

// hit đếm một lần thử TRƯỚC khi kiểm tra, nên gửi song song không vượt được giới hạn.
func (s *Service) hit(ctx context.Context, key string, limit int) error {
	n, err := s.q.HitLoginAttempt(ctx, repo.HitLoginAttemptParams{Key: key, Minutes: int32(s.cfg.Security.LoginLockMinutes)})
	if err == nil && int(n) > limit {
		return apperr.TooMany
	}
	return err
}

func (s *Service) Login(ctx context.Context, in LoginInput, ip string) (token string, expires time.Time, err error) {
	username := strings.ToLower(strings.TrimSpace(in.Username))
	limit := s.cfg.Security.MaxLoginAttempts
	// Khóa theo cặp tên + IP để người lạ không khóa được tài khoản của bạn từ máy khác.
	// Hai mức còn lại chặn dò mật khẩu từ nhiều IP và dò nhiều tên từ một IP.
	pair, user := "pair:"+username+"|"+ip, "user:"+username
	for _, k := range []struct {
		key   string
		limit int
	}{{"ip:" + ip, limit * 6}, {pair, limit}, {user, limit * 10}} {
		if err = s.hit(ctx, k.key, k.limit); err != nil {
			return
		}
	}
	u, err := s.q.GetUserByUsername(ctx, username)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return
	}
	hash := u.PasswordHash
	if err != nil || !u.IsActive {
		hash = s.dummy // tốn thời gian như thật để không dò được tên đăng nhập
	}
	if !cryptox.VerifyPassword(in.Password, hash) || hash == s.dummy {
		return "", expires, &apperr.Error{Status: 401, Code: "WRONG_LOGIN", Message: "Sai tên đăng nhập hoặc mật khẩu."}
	}
	if err = s.secondStep(ctx, u, in.Code); err != nil {
		return
	}
	token, expires = cryptox.Token(), time.Now().AddDate(0, 0, s.cfg.Security.SessionDays)
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		return errors.Join(q.DeleteExpiredSessions(ctx), q.ClearLoginAttempts(ctx, []string{pair, user}), q.TouchLogin(ctx, u.ID),
			q.CreateSession(ctx, repo.CreateSessionParams{TokenHash: cryptox.HashToken(token), UserID: u.ID, ExpiresAt: expires}))
	})
	return
}

func (s *Service) Logout(ctx context.Context, token string) error {
	return s.q.DeleteSession(ctx, cryptox.HashToken(token))
}

func (s *Service) ActorFromToken(ctx context.Context, token string) (*Actor, error) {
	u, err := s.q.GetSessionUser(ctx, cryptox.HashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, apperr.Unauthorized
	}
	if err != nil {
		return nil, err
	}
	a := &Actor{ID: u.ID, Username: u.Username, FullName: u.FullName, RoleID: u.RoleID, RoleName: u.RoleName, MustChangePassword: u.MustChangePassword, TwoStep: u.TwoStep}
	roles := []int64{u.RoleID}
	if g, err := s.q.GetActiveGrant(ctx, u.ID); err == nil {
		roles = append(roles, g.RoleID)
		a.GrantRole, a.GrantEndsAt = g.RoleName, &g.EndsAt
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	a.Permissions, err = s.q.PermissionsOfRoles(ctx, roles)
	return a, err
}

// CheckPassword hỏi lại mật khẩu trước việc nguy hiểm (khôi phục, đổi mật khẩu), có đếm số lần sai.
func (s *Service) CheckPassword(ctx context.Context, actor *Actor, password, field string) error {
	key := fmt.Sprintf("confirm:%d", actor.ID)
	if err := s.hit(ctx, key, s.cfg.Security.MaxLoginAttempts); err != nil {
		return err
	}
	u, err := s.q.GetUser(ctx, actor.ID)
	if err != nil {
		return err
	}
	if !cryptox.VerifyPassword(password, u.PasswordHash) {
		return apperr.Field(field, "Mật khẩu không đúng.")
	}
	return s.q.ClearLoginAttempts(ctx, []string{key})
}

type ChangePasswordInput struct {
	Current string `json:"current_password" binding:"required,max=200"`
	New     string `json:"new_password" binding:"required,max=200"`
}

func (s *Service) ChangePassword(ctx context.Context, actor *Actor, in ChangePasswordInput, token string) error {
	if err := s.CheckPassword(ctx, actor, in.Current, "current_password"); err != nil {
		return err
	}
	switch {
	case len([]rune(in.New)) < s.cfg.Security.MinPasswordLength:
		return apperr.Field("new_password", fmt.Sprintf("Mật khẩu cần ít nhất %d ký tự.", s.cfg.Security.MinPasswordLength))
	case strings.Contains(strings.ToLower(in.New), actor.Username):
		return apperr.Field("new_password", "Mật khẩu không được chứa tên đăng nhập.")
	case in.New == in.Current:
		return apperr.Field("new_password", "Hãy chọn mật khẩu khác mật khẩu cũ.")
	}
	hash, err := cryptox.HashPassword(in.New)
	if err != nil {
		return err
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		err := errors.Join(q.SetPassword(ctx, repo.SetPasswordParams{ID: actor.ID, PasswordHash: hash}),
			q.DeleteSessionsOfUser(ctx, repo.DeleteSessionsOfUserParams{UserID: actor.ID, ExceptHash: cryptox.HashToken(token)}))
		return Log{Action: "CHANGE_PASSWORD", Entity: "users", EntityID: actor.ID, Summary: actor.FullName + " đổi mật khẩu"}, err
	})
}

// ───────────── Vai trò và quyền ─────────────

// SyncRBAC đưa danh mục quyền trong code vào database và tạo 3 vai trò có sẵn.
func (s *Service) SyncRBAC(ctx context.Context) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.q.WithTx(tx)
		var all []string
		for i, p := range constants.Permissions {
			all = append(all, p.Code)
			if err := q.UpsertPermission(ctx, repo.UpsertPermissionParams{Code: p.Code, Module: p.Module, Description: p.Description, SortOrder: int32(i)}); err != nil {
				return err
			}
		}
		if err := q.DeleteUnknownPermissions(ctx, all); err != nil {
			return err
		}
		for _, r := range []struct {
			code, name, desc string
			perms            []string
		}{
			{constants.RoleOwner, "Quản lý", "Toàn quyền, không sửa được", all},
			{constants.RoleOperator, "Vận hành", "Nhận trả phòng, khách, thu chi; không đụng tới hệ thống", constants.OperatorPermissions},
			{constants.RoleViewer, "Chỉ xem", "Xem phòng, khách và báo cáo; không thấy giấy tờ, SĐT, mã cửa", constants.ViewerPermissions},
		} {
			role, err := q.GetRoleByCode(ctx, r.code)
			isNew := errors.Is(err, pgx.ErrNoRows)
			if isNew {
				role.ID, err = q.CreateRole(ctx, repo.CreateRoleParams{Code: r.code, Name: r.name, Description: r.desc, IsSystem: true})
			}
			if err != nil {
				return err
			}
			if isNew || r.code == constants.RoleOwner { // OWNER tự có quyền mới; vai trò khác giữ như người dùng đã chỉnh
				if err := q.AddRolePermissions(ctx, repo.AddRolePermissionsParams{RoleID: role.ID, Codes: r.perms}); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

func (s *Service) ListRoles(ctx context.Context) ([]repo.ListRolesRow, error) {
	return s.q.ListRoles(ctx)
}
func (s *Service) ListPermissions(ctx context.Context) ([]repo.Permission, error) {
	return s.q.ListPermissions(ctx)
}

type RoleInput struct {
	Name        string   `json:"name" binding:"required,max=60"`
	Description string   `json:"description" binding:"max=300"`
	Permissions []string `json:"permissions" binding:"max=100"`
	Version     int32    `json:"version"`
}

// assertCovers chặn leo thang: không ai cấp được quyền mà chính họ không có.
func assertCovers(actor *Actor, permissions []string) error {
	for _, p := range permissions {
		if !actor.Can(p) {
			return &apperr.Error{Status: 403, Code: "FORBIDDEN", Message: "Bạn không thể cấp hoặc đụng tới quyền mà bạn không có."}
		}
	}
	return nil
}

func (s *Service) assertCoversRole(ctx context.Context, q *repo.Queries, actor *Actor, roleID int64) error {
	perms, err := q.PermissionsOfRoles(ctx, []int64{roleID})
	if err != nil {
		return err
	}
	return assertCovers(actor, perms)
}

func (s *Service) SaveRole(ctx context.Context, actor *Actor, id int64, in RoleInput) error {
	if err := assertCovers(actor, in.Permissions); err != nil {
		return err
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		log := Log{Action: "UPDATE", Entity: "roles", EntityID: id, Summary: "Sửa vai trò " + in.Name}
		if id == 0 {
			var err error
			if id, err = q.CreateRole(ctx, repo.CreateRoleParams{Code: "CUSTOM_" + strings.ToUpper(cryptox.Token()[:10]), Name: in.Name, Description: in.Description}); err != nil {
				return log, err
			}
			log = Log{Action: "CREATE", Entity: "roles", EntityID: id, Summary: "Tạo vai trò " + in.Name}
		} else {
			role, err := q.GetRole(ctx, id)
			if err != nil {
				return log, err
			}
			if role.Code == constants.RoleOwner {
				return log, apperr.Bad("Không sửa được vai trò Quản lý.")
			}
			if id == actor.RoleID {
				return log, apperr.Bad("Bạn không thể tự sửa quyền của vai trò mình đang giữ.")
			}
			if err := s.assertCoversRole(ctx, q, actor, id); err != nil {
				return log, err
			}
			if err := stale(q.UpdateRole(ctx, repo.UpdateRoleParams{ID: id, Name: in.Name, Description: in.Description, Version: in.Version})); err != nil {
				return log, err
			}
			if err := q.ClearRolePermissions(ctx, id); err != nil {
				return log, err
			}
		}
		return log, q.AddRolePermissions(ctx, repo.AddRolePermissionsParams{RoleID: id, Codes: in.Permissions})
	})
}

func (s *Service) DeleteRole(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		role, err := q.GetRole(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if role.IsSystem {
			return Log{}, apperr.Bad("Không xóa được vai trò có sẵn.")
		}
		if used, err := q.CountRoleUsage(ctx, id); err != nil || used > 0 {
			return Log{}, errors.Join(err, apperr.Bad("Vai trò này đang được dùng, chưa xóa được."))
		}
		if err := s.assertCoversRole(ctx, q, actor, id); err != nil {
			return Log{}, err
		}
		return Log{Action: "DELETE", Entity: "roles", EntityID: id, Summary: "Xóa vai trò " + role.Name}, q.DeleteRole(ctx, id)
	})
}

// ───────────── Tài khoản ─────────────

type UserView struct {
	repo.ListUsersRow
	Grants []repo.ListOpenGrantsRow `json:"grants"`
}

func (s *Service) ListUsers(ctx context.Context) ([]UserView, error) {
	users, err := s.q.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	grants, err := s.q.ListOpenGrants(ctx)
	out := make([]UserView, len(users))
	for i, u := range users {
		out[i] = UserView{ListUsersRow: u, Grants: []repo.ListOpenGrantsRow{}}
		for _, g := range grants {
			if g.UserID == u.ID {
				out[i].Grants = append(out[i].Grants, g)
			}
		}
	}
	return out, err
}

type CreateUserInput struct {
	Username string `json:"username" binding:"required,min=3,max=30"`
	FullName string `json:"full_name" binding:"required,max=100"`
	RoleID   int64  `json:"role_id" binding:"required"`
}

type TempPassword struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func (s *Service) CreateUser(ctx context.Context, actor *Actor, in CreateUserInput) (*TempPassword, error) {
	username := strings.ToLower(strings.TrimSpace(in.Username))
	if strings.Trim(username, "abcdefghijklmnopqrstuvwxyz0123456789._-") != "" {
		return nil, apperr.Field("username", "Chỉ dùng chữ không dấu, số, dấu chấm và gạch.")
	}
	if _, err := s.q.GetUserByUsername(ctx, username); err == nil {
		return nil, apperr.Field("username", "Tên đăng nhập này đã được dùng.")
	}
	password := cryptox.TempPassword()
	hash, err := cryptox.HashPassword(password)
	if err != nil {
		return nil, err
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if err := s.assertCoversRole(ctx, q, actor, in.RoleID); err != nil {
			return Log{}, err
		}
		id, err := q.CreateUser(ctx, repo.CreateUserParams{Username: username, PasswordHash: hash, FullName: in.FullName, RoleID: in.RoleID})
		return Log{Action: "CREATE", Entity: "users", EntityID: id, Summary: "Tạo tài khoản " + username}, err
	})
	return &TempPassword{username, password}, err
}

type UpdateUserInput struct {
	FullName string `json:"full_name" binding:"required,max=100"`
	RoleID   int64  `json:"role_id" binding:"required"`
	IsActive bool   `json:"is_active"`
	Version  int32  `json:"version" binding:"required"`
}

func (s *Service) UpdateUser(ctx context.Context, actor *Actor, id int64, in UpdateUserInput) error {
	if id == actor.ID && (!in.IsActive || in.RoleID != actor.RoleID) {
		return apperr.Bad("Bạn không thể tự đổi vai trò hoặc khóa tài khoản của mình.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		u, err := q.GetUser(ctx, id)
		if err != nil {
			return Log{}, err
		}
		for _, role := range []int64{u.RoleID, in.RoleID} {
			if err := s.assertCoversRole(ctx, q, actor, role); err != nil {
				return Log{}, err
			}
		}
		if err := stale(q.UpdateUser(ctx, repo.UpdateUserParams{ID: id, FullName: in.FullName, RoleID: in.RoleID, IsActive: in.IsActive, Version: in.Version})); err != nil {
			return Log{}, err
		}
		if n, err := q.CountActiveOwners(ctx); err != nil || n == 0 {
			return Log{}, errors.Join(err, apperr.Bad("Phải còn ít nhất một tài khoản Quản lý đang hoạt động."))
		}
		if !in.IsActive {
			err = q.DeleteSessionsOfUser(ctx, repo.DeleteSessionsOfUserParams{UserID: id})
		}
		return Log{Action: "UPDATE", Entity: "users", EntityID: id, Summary: "Sửa tài khoản " + u.Username}, err
	})
}

func (s *Service) ResetPassword(ctx context.Context, actor *Actor, id int64) (*TempPassword, error) {
	if actor != nil && id == actor.ID {
		return nil, apperr.Bad("Hãy dùng mục Đổi mật khẩu cho tài khoản của bạn.")
	}
	password := cryptox.TempPassword()
	hash, err := cryptox.HashPassword(password)
	if err != nil {
		return nil, err
	}
	out := &TempPassword{Password: password}
	return out, s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		u, err := q.GetUser(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if actor != nil {
			if err := s.assertCoversRole(ctx, q, actor, u.RoleID); err != nil {
				return Log{}, err
			}
		}
		out.Username = u.Username
		return Log{Action: "RESET_PASSWORD", Entity: "users", EntityID: id, Summary: "Đặt lại mật khẩu cho " + u.Username},
			errors.Join(q.SetPassword(ctx, repo.SetPasswordParams{ID: id, PasswordHash: hash, MustChangePassword: true}),
				q.ClearTotp(ctx, id), // mất điện thoại thì nhờ người khác đặt lại mật khẩu là vào được
				q.DeleteSessionsOfUser(ctx, repo.DeleteSessionsOfUserParams{UserID: id}))
	})
}

// ResetByUsername dùng từ dòng lệnh khi mọi quản lý đều quên mật khẩu.
func (s *Service) ResetByUsername(ctx context.Context, username string) (*TempPassword, error) {
	u, err := s.q.GetUserByUsername(ctx, strings.ToLower(username))
	if err != nil {
		return nil, err
	}
	if err := s.q.ActivateUser(ctx, u.ID); err != nil {
		return nil, err
	}
	return s.ResetPassword(ctx, nil, u.ID)
}

const maxGrantDays = 90

type GrantInput struct {
	RoleID int64   `json:"role_id" binding:"required"`
	From   day.Day `json:"from" binding:"required"`
	To     day.Day `json:"to" binding:"required"`
}

// CreateGrant ủy quyền từ 00:00 ngày From đến hết ngày To, giờ Việt Nam.
func (s *Service) CreateGrant(ctx context.Context, actor *Actor, userID int64, in GrantInput) error {
	switch {
	case in.To < in.From:
		return apperr.Field("to", "Phải bằng hoặc sau ngày bắt đầu.")
	case in.To < day.Today():
		return apperr.Field("to", "Ngày kết thúc đã qua.")
	case day.Between(in.From, in.To) >= maxGrantDays:
		return apperr.Field("to", fmt.Sprintf("Tối đa %d ngày mỗi lần.", maxGrantDays))
	case userID == actor.ID:
		return apperr.Bad("Bạn không thể tự ủy quyền cho mình.")
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		role, err := q.GetRole(ctx, in.RoleID)
		if err != nil {
			return Log{}, err
		}
		if role.Code == constants.RoleOwner {
			return Log{}, apperr.Bad("Không ủy quyền tạm thời vai trò Quản lý. Hãy dùng vai trò Vận hành.")
		}
		if err := s.assertCoversRole(ctx, q, actor, role.ID); err != nil {
			return Log{}, err
		}
		u, err := q.GetUser(ctx, userID)
		if err != nil {
			return Log{}, err
		}
		id, err := q.CreateGrant(ctx, repo.CreateGrantParams{UserID: userID, RoleID: role.ID, StartsAt: in.From.Start(), EndsAt: in.To.Add(1).Start(), GrantedBy: actor.ID})
		return Log{Action: "GRANT", Entity: "role_grants", EntityID: id,
			Summary: fmt.Sprintf("Ủy quyền %s cho %s từ %s đến hết %s", role.Name, u.FullName, in.From.VN(), in.To.VN())}, err
	})
}

func (s *Service) RevokeGrant(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		userID, err := q.RevokeGrant(ctx, id)
		if err != nil {
			return Log{}, err
		}
		u, err := q.GetUser(ctx, userID)
		return Log{Action: "REVOKE", Entity: "role_grants", EntityID: id, Summary: "Thu lại ủy quyền của " + u.FullName}, err
	})
}

type AuditQuery struct {
	Query
	Range
}

func (s *Service) ListAudit(ctx context.Context, _ *Actor, in AuditQuery) (List[repo.ListAuditRow], error) {
	from, to, err := in.times()
	if err != nil {
		return List[repo.ListAuditRow]{}, err
	}
	limit, offset := in.bounds()
	rows, err := s.q.ListAudit(ctx, repo.ListAuditParams{FromAt: from, ToAt: to, Search: in.Search, Lim: limit, Off: offset})
	return listOf(rows, err, func(r repo.ListAuditRow) int64 { return r.TotalCount })
}

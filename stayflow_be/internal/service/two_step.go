package service

import (
	"context"
	"fmt"
	"strings"
	"time"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/cryptox"
)

// ───────────── Đăng nhập hai bước ─────────────

const recoveryCodes = 8

func totpContext(userID int64) string { return fmt.Sprintf("totp:%d", userID) }

// secondStep kiểm tra mã của app điện thoại, hoặc một mã dự phòng. Tài khoản chưa bật thì cho qua.
func (s *Service) secondStep(ctx context.Context, u repo.User, code string) error {
	if u.TotpEnc == nil {
		return nil
	}
	code = strings.ToUpper(strings.NewReplacer(" ", "", "-", "").Replace(code))
	if code == "" {
		return &apperr.Error{Status: 401, Code: "NEED_CODE", Message: "Hãy nhập mã 6 số trong app trên điện thoại."}
	}
	secret, err := s.pii.Open(u.TotpEnc, totpContext(u.ID))
	if err != nil {
		return err
	}
	// Câu lệnh UPDATE tự kiểm tra lại, nên gửi cùng một mã hai lần song song thì chỉ một lần được.
	used := int64(0)
	if step, ok := cryptox.TOTPMatch(secret, code, time.Now(), u.TotpStep); ok {
		used, err = s.q.UseTotpStep(ctx, repo.UseTotpStepParams{ID: u.ID, TotpStep: step})
	} else {
		used, err = s.q.UseRecoveryCode(ctx, repo.UseRecoveryCodeParams{ID: u.ID, Hash: cryptox.HashToken(code)})
	}
	if err != nil {
		return err
	}
	if used == 0 {
		return &apperr.Error{Status: 401, Code: "WRONG_CODE", Message: "Mã không đúng hoặc đã dùng rồi. Hãy chờ app hiện mã mới."}
	}
	return nil
}

type TwoStepStart struct {
	Secret string `json:"secret"`
	Link   string `json:"link"`
}

type PasswordInput struct {
	Password string `json:"current_password" binding:"required,max=200"`
}

// StartTwoStep tạo khóa mới. Chưa có hiệu lực cho tới khi nhập đúng mã lần đầu, nên quét hỏng thì không bị khóa ngoài.
func (s *Service) StartTwoStep(ctx context.Context, actor *Actor, in PasswordInput) (*TwoStepStart, error) {
	if err := s.CheckPassword(ctx, actor, in.Password, "current_password"); err != nil {
		return nil, err
	}
	c, err := s.q.GetSettings(ctx)
	if err != nil {
		return nil, err
	}
	secret := cryptox.TOTPSecret()
	if err := s.q.SetTotpPending(ctx, repo.SetTotpPendingParams{ID: actor.ID, TotpPending: s.pii.Seal(secret, totpContext(actor.ID))}); err != nil {
		return nil, err
	}
	return &TwoStepStart{Secret: cryptox.TOTPText(secret), Link: cryptox.TOTPLink(secret, c.PropertyName, actor.Username)}, nil
}

type CodeInput struct {
	Code string `json:"code" binding:"required,max=20"`
}

// ConfirmTwoStep bật hai bước và trả về mã dự phòng, chỉ hiện một lần. Các thiết bị khác bị đăng xuất.
func (s *Service) ConfirmTwoStep(ctx context.Context, actor *Actor, in CodeInput, token string) ([]string, error) {
	if err := s.hit(ctx, fmt.Sprintf("confirm:%d", actor.ID), s.cfg.Security.MaxLoginAttempts); err != nil {
		return nil, err
	}
	var codes, hashes []string
	for range recoveryCodes {
		c := strings.ToUpper(cryptox.TempPassword())
		codes = append(codes, c)
		hashes = append(hashes, cryptox.HashToken(strings.ReplaceAll(c, "-", "")))
	}
	return codes, s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		u, err := q.GetUser(ctx, actor.ID)
		if err != nil {
			return Log{}, err
		}
		if u.TotpPending == nil {
			return Log{}, apperr.Bad("Hãy bắt đầu lại từ bước nhập mật khẩu.")
		}
		secret, err := s.pii.Open(u.TotpPending, totpContext(u.ID))
		if err != nil {
			return Log{}, err
		}
		step, ok := cryptox.TOTPMatch(secret, strings.ReplaceAll(in.Code, " ", ""), time.Now(), 0)
		if !ok {
			return Log{}, apperr.Field("code", "Mã không đúng. Xem lại giờ trên điện thoại có đúng không, rồi nhập mã mới.")
		}
		if err := q.EnableTotp(ctx, repo.EnableTotpParams{ID: u.ID, TotpStep: step, RecoveryHashes: hashes}); err != nil {
			return Log{}, err
		}
		return Log{Action: "TWO_STEP_ON", Entity: "users", EntityID: u.ID, Summary: actor.FullName + " bật đăng nhập hai bước"},
			q.DeleteSessionsOfUser(ctx, repo.DeleteSessionsOfUserParams{UserID: u.ID, ExceptHash: cryptox.HashToken(token)})
	})
}

func (s *Service) StopTwoStep(ctx context.Context, actor *Actor, in PasswordInput) error {
	if err := s.CheckPassword(ctx, actor, in.Password, "current_password"); err != nil {
		return err
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "TWO_STEP_OFF", Entity: "users", EntityID: actor.ID, Summary: actor.FullName + " tắt đăng nhập hai bước"}, q.ClearTotp(ctx, actor.ID)
	})
}

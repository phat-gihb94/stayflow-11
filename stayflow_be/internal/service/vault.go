package service

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/google/uuid"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
)

// Vault cho công cụ chuyển dữ liệu mã hóa số giấy tờ và cất ảnh đúng như khi nhập trên màn hình. Undo xóa các file đã cất khi việc chuyển bị hủy.
type Vault struct {
	s      *Service
	stored []string
}

func (s *Service) Vault() *Vault { return &Vault{s: s} }

func (v *Vault) seal(number, context string) (enc []byte, hash string) {
	if number = normalizeID(number); number == "" {
		return nil, ""
	}
	return v.s.pii.Seal([]byte(number), context), v.s.pii.Index(number)
}

func (v *Vault) GuestID(number string) ([]byte, string) { return v.seal(number, idContext) }
func (v *Vault) VisitorID(number string) ([]byte, string) {
	return v.seal(visitorNumber(number), visitorContext)
}
func (v *Vault) OwnerID(number string) []byte { enc, _ := v.seal(number, ownerContext); return enc }
func (v *Vault) DoorCode(roomID int64, code string) []byte {
	if code = strings.TrimSpace(code); code == "" {
		return nil
	}
	return v.s.pii.Seal([]byte(code), doorContext(roomID))
}

// Put cất một ảnh giấy tờ, ảnh đồng hồ hoặc hợp đồng, giữ nguyên từng byte.
func (v *Vault) Put(ctx context.Context, data []byte) (id, mime string, err error) {
	mime = http.DetectContentType(data)
	if mime != "application/pdf" && !strings.HasPrefix(mime, "image/") {
		return "", "", errors.New("không phải ảnh hay PDF")
	}
	id = uuid.NewString()
	v.stored = append(v.stored, id)
	return id, mime, v.s.store.Put(ctx, id, v.s.files.Seal(data, id))
}

// PutSlipPicture thay logo hoặc ảnh bìa của phiếu xác nhận. Ảnh được thu nhỏ như khi tải lên trên màn hình.
func (v *Vault) PutSlipPicture(ctx context.Context, q *repo.Queries, slot string, data []byte) error {
	p, _, err := v.s.storePicture(ctx, bytes.NewReader(data), 1, 1)
	if err != nil {
		return err
	}
	v.stored = append(v.stored, p.id, p.smallID)
	return errors.Join(insertSiteFiles(ctx, q, slot, &p),
		q.SetSitePhoto(ctx, repo.SetSitePhotoParams{Slot: slot, PhotoID: &p.id, SmallID: &p.smallID, Width: int32(p.size.X), Height: int32(p.size.Y)}))
}

func (v *Vault) Get(ctx context.Context, id string) ([]byte, error) {
	sealed, err := v.s.store.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	return v.s.files.Open(sealed, id)
}

func (v *Vault) Undo(ctx context.Context) error {
	var errs []error
	for _, id := range v.stored {
		errs = append(errs, v.s.store.Delete(ctx, id))
	}
	v.stored = nil
	return errors.Join(errs...)
}

// StayItems gộp tiền các đêm thành dòng hóa đơn, giống lúc đặt phòng.
func StayItems(nights []repo.BookingNight) []repo.AddInvoiceItemParams {
	var out []repo.AddInvoiceItemParams
	for _, i := range stayItems(nights) {
		out = append(out, itemParams(0, i))
	}
	return out
}

// DamageText là tên khoản bồi thường, viết theo cách mà phiếu tiếng nước ngoài dịch được.
func DamageText(kind, name, nameEn string, quantity int32) string {
	return damageText(kind, name, nameEn, quantity)
}

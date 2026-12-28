package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// ───────────── Gia hạn hợp đồng bằng phụ lục ─────────────

// billedMonths là các tháng đã có phiếu còn hiệu lực, kèm lúc lập phiếu.
func billedMonths(ctx context.Context, q *repo.Queries, bookingID int64) (map[day.Day]time.Time, error) {
	list, err := q.ListInvoicesOfBooking(ctx, bookingID)
	out := map[day.Day]time.Time{}
	for _, i := range list {
		if i.Kind == "MONTHLY" && i.Status != "VOID" {
			out[i.PeriodStart] = i.CreatedAt
		}
	}
	return out, err
}

// priceMonths: các tháng được chọn để bắt đầu giá mới. Hết hạn giữa tháng thì tháng đó nửa cũ nửa mới, hai bên tự chọn.
// Tháng đã lập phiếu thì giữ giá trên phiếu nên không chọn được.
func priceMonths(checkOut day.Day, billed map[day.Day]time.Time) (out []day.Day) {
	month := checkOut.MonthStart()
	free := func(m day.Day) bool { _, ok := billed[m]; return !ok }
	if free(month) {
		out = append(out, month)
	}
	if next := month.NextMonth(); checkOut != month && free(next) {
		out = append(out, next)
	}
	if len(out) == 0 {
		out = append(out, month.NextMonth())
	}
	return
}

type RenewalOptions struct {
	Version     int32     `json:"version"`
	CheckOut    day.Day   `json:"check_out"`
	MinCheckOut day.Day   `json:"min_check_out"`
	NewCheckOut day.Day   `json:"new_check_out"` // gợi ý: thêm 6 tháng
	Price       int64     `json:"price"`
	Deposit     int64     `json:"deposit"`
	PriceMonths []day.Day `json:"price_months"` // tháng cuối là mặc định: hết trọn thời hạn cũ mới đổi giá
}

func (s *Service) RenewalOptions(ctx context.Context, _ *Actor, id int64) (*RenewalOptions, error) {
	b, err := s.q.GetBooking(ctx, id)
	if err != nil {
		return nil, err
	}
	if b.Type != "LONG_TERM" || b.Status != "CHECKED_IN" {
		return nil, apperr.Bad("Chỉ lập phụ lục gia hạn cho khách thuê theo tháng đang ở.")
	}
	billed, err := billedMonths(ctx, s.q, id)
	latest := day.Max(b.CheckOut, day.Today())
	return &RenewalOptions{Version: b.Version, CheckOut: b.CheckOut, MinCheckOut: latest.Add(1), NewCheckOut: latest.AddMonths(6), Price: *b.MonthlyPrice, Deposit: b.DepositRequired, PriceMonths: priceMonths(b.CheckOut, billed)}, err
}

type RenewalInput struct {
	CheckOut  day.Day `json:"check_out" binding:"required"`
	Price     int64   `json:"price" binding:"required,min=1,max=1000000000"`
	PriceFrom day.Day `json:"price_from"`
	Deposit   int64   `json:"deposit" binding:"min=0,max=10000000000"`
	Sign      day.Day `json:"sign_date" binding:"required"`
	Version   int32   `json:"version"`
	Confirm   bool    `json:"confirm"`
}

func (s *Service) CreateRenewal(ctx context.Context, actor *Actor, id int64, in RenewalInput) (int64, error) {
	var renewal int64
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		b, err := q.LockBooking(ctx, id)
		if err != nil {
			return Log{}, err
		}
		oldPrice := int64(0)
		if b.MonthlyPrice != nil {
			oldPrice = *b.MonthlyPrice
		}
		switch {
		case b.Type != "LONG_TERM" || b.Status != "CHECKED_IN":
			return Log{}, apperr.Bad("Chỉ lập phụ lục gia hạn cho khách thuê theo tháng đang ở.")
		case b.Version != in.Version:
			return Log{}, apperr.Stale
		case in.CheckOut <= b.CheckOut:
			return Log{}, apperr.Field("check_out", "Ngày trả mới phải sau ngày "+b.CheckOut.VN()+".")
		case in.CheckOut <= day.Today():
			return Log{}, apperr.Field("check_out", "Ngày trả mới phải sau hôm nay.")
		case in.Deposit < b.DepositRequired:
			return Log{}, apperr.Field("deposit", "Phụ lục chỉ giữ nguyên hoặc tăng tiền cọc. Cọc hiện tại là "+vnd(b.DepositRequired)+".")
		}
		if err := checkRange(b.Type, b.CheckIn, in.CheckOut); err != nil {
			return Log{}, err
		}
		billed, err := billedMonths(ctx, q, id)
		if err != nil {
			return Log{}, err
		}
		changed, months := in.Price != oldPrice, priceMonths(b.CheckOut, billed)
		if !changed {
			in.PriceFrom = months[len(months)-1]
		} else if !slices.Contains(months, in.PriceFrom) {
			return Log{}, apperr.Field("price_from", "Tháng này đã lập phiếu hoặc không hợp lệ. Hãy tải lại trang rồi chọn lại.")
		}
		room, err := s.assertRoomFree(ctx, q, b.RoomID, b.ID, b.CheckOut, in.CheckOut)
		if err != nil {
			return Log{}, err
		}
		if !in.Confirm {
			permit, err := permitWarning(ctx, q, b, in.CheckOut)
			if err != nil {
				return Log{}, err
			}
			warnings := filled(permit)
			// Cọc giữ nguyên thì không hỏi lại, kể cả khi giá mới cao hơn tiền cọc.
			if in.Deposit != b.DepositRequired && in.Deposit < in.Price {
				warnings = append(warnings, "Tiền cọc mới thấp hơn 1 tháng tiền phòng.")
			}
			if len(warnings) > 0 {
				return Log{}, apperr.Confirm("confirm", strings.Join(warnings, " ")+" Vẫn lập phụ lục?")
			}
		}
		renewals, err := q.ListRenewals(ctx, id)
		if err != nil {
			return Log{}, err
		}
		number := int32(1)
		if len(renewals) > 0 {
			number = renewals[0].Number + 1
		}
		if renewal, err = q.InsertRenewal(ctx, repo.InsertRenewalParams{BookingID: id, Number: number, SignDate: in.Sign, RoomNumber: room.RoomNumber, OldCheckOut: b.CheckOut, NewCheckOut: in.CheckOut,
			OldPrice: oldPrice, NewPrice: in.Price, PriceFrom: in.PriceFrom, OldDeposit: b.DepositRequired, NewDeposit: in.Deposit, CreatedBy: &actor.ID}); err != nil {
			return Log{}, err
		}
		note := fmt.Sprintf("Phụ lục số %d", number)
		if err := q.SetBookingTerms(ctx, repo.SetBookingTermsParams{ID: id, CheckOut: in.CheckOut, MonthlyPrice: &in.Price, DepositRequired: in.Deposit}); err != nil {
			return Log{}, err
		}
		if err := q.InsertBookingChange(ctx, repo.InsertBookingChangeParams{BookingID: id, Type: "EXTEND", OldValue: string(b.CheckOut), NewValue: string(in.CheckOut), Notes: note}); err != nil {
			return Log{}, err
		}
		summary := fmt.Sprintf("Lập phụ lục số %d, booking %s: gia hạn đến %s", number, b.Code, in.CheckOut.VN())
		if changed {
			since := "từ tháng " + in.PriceFrom.VN()[3:]
			summary += ", giá " + vnd(oldPrice) + " → " + vnd(in.Price) + " " + since
			note += ", giá mới " + since
		}
		if changed || in.Deposit != b.DepositRequired {
			err = q.InsertBookingChange(ctx, repo.InsertBookingChangeParams{BookingID: id, Type: "PRICE", OldValue: terms(oldPrice, b.DepositRequired), NewValue: terms(in.Price, in.Deposit), Notes: note})
		}
		return Log{Action: "EXTEND", Entity: "bookings", EntityID: id, Summary: summary}, err
	})
	return renewal, err
}

func terms(price, deposit int64) string { return vnd(price) + "/tháng, cọc " + vnd(deposit) }

// CancelRenewal: khách đổi ý hoặc lập nhầm. Trả đặt phòng về như trước phụ lục cuối cùng.
func (s *Service) CancelRenewal(ctx context.Context, actor *Actor, renewalID int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		r, err := q.GetRenewal(ctx, renewalID)
		if err != nil {
			return Log{}, err
		}
		b, err := q.LockBooking(ctx, r.BookingID)
		if err != nil {
			return Log{}, err
		}
		renewals, e1 := q.ListRenewals(ctx, b.ID) // đọc lại sau khi khóa
		billed, e2 := billedMonths(ctx, q, b.ID)
		if e1 != nil || e2 != nil {
			return Log{}, errors.Join(e1, e2)
		}
		last := slices.IndexFunc(renewals, func(x repo.BookingRenewal) bool { return x.CancelledAt == nil })
		switch {
		case b.Status != "CHECKED_IN":
			return Log{}, apperr.Bad("Khách không còn ở nên không hủy phụ lục được.")
		case last < 0 || renewals[last].ID != renewalID:
			return Log{}, apperr.Bad("Chỉ hủy được phụ lục mới nhất.")
		case b.CheckOut != r.NewCheckOut || b.MonthlyPrice == nil || *b.MonthlyPrice != r.NewPrice || b.DepositRequired != r.NewDeposit:
			return Log{}, apperr.Bad("Ngày trả, giá hoặc tiền cọc đã được sửa sau khi lập phụ lục, nên không tự trả về như cũ được.")
		case r.OldCheckOut < day.Today():
			return Log{}, apperr.Bad("Đã qua ngày trả cũ " + r.OldCheckOut.VN() + ". Khách muốn đi thì hãy làm trả phòng.")
		}
		for m, at := range billed {
			// Tháng trả phòng cũ mà lập phiếu sau phụ lục thì đã tính theo ngày trả mới.
			if m >= r.OldCheckOut || (m == r.OldCheckOut.MonthStart() && at.After(r.CreatedAt)) || (r.NewPrice != r.OldPrice && m >= r.PriceFrom) {
				return Log{}, apperr.Bad("Đã lập phiếu tháng " + m.VN()[3:] + " theo phụ lục này. Hãy hủy phiếu đó trước.")
			}
		}
		note := fmt.Sprintf("Hủy phụ lục số %d", r.Number)
		if err := q.CancelRenewal(ctx, r.ID); err != nil {
			return Log{}, err
		}
		if err := q.SetBookingTerms(ctx, repo.SetBookingTermsParams{ID: b.ID, CheckOut: r.OldCheckOut, MonthlyPrice: &r.OldPrice, DepositRequired: r.OldDeposit}); err != nil {
			return Log{}, err
		}
		if err := q.InsertBookingChange(ctx, repo.InsertBookingChangeParams{BookingID: b.ID, Type: "SHORTEN", OldValue: string(b.CheckOut), NewValue: string(r.OldCheckOut), Notes: note}); err != nil {
			return Log{}, err
		}
		if r.NewPrice != r.OldPrice || r.NewDeposit != r.OldDeposit {
			err = q.InsertBookingChange(ctx, repo.InsertBookingChangeParams{BookingID: b.ID, Type: "PRICE", OldValue: terms(r.NewPrice, r.NewDeposit), NewValue: terms(r.OldPrice, r.OldDeposit), Notes: note})
		}
		return Log{Action: "SHORTEN", Entity: "bookings", EntityID: b.ID, Summary: note + ", booking " + b.Code + ", ngày trả về lại " + r.OldCheckOut.VN()}, err
	})
}

// UploadRenewal lưu bản phụ lục đã ký, thay bản cũ nếu có.
func (s *Service) UploadRenewal(ctx context.Context, actor *Actor, renewalID int64, body io.Reader) error {
	data, mime, isImage, err := s.readUpload(body)
	if err != nil {
		return err
	}
	if !isImage && mime != "application/pdf" {
		return apperr.Bad("Bản đã ký phải là PDF hoặc ảnh.")
	}
	id := uuid.NewString()
	if err := s.store.Put(ctx, id, s.files.Seal(data, id)); err != nil {
		return err
	}
	var old *string
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		r, err := q.GetRenewal(ctx, renewalID)
		if err != nil {
			return Log{}, err
		}
		if r.CancelledAt != nil {
			return Log{}, apperr.Bad("Phụ lục này đã hủy.")
		}
		if err := q.InsertFile(ctx, repo.InsertFileParams{ID: id, BookingID: &r.BookingID, Kind: "ADDENDUM", Mime: mime, Size: int64(len(data))}); err != nil {
			return Log{}, err
		}
		if err := q.SetSignedRenewal(ctx, repo.SetSignedRenewalParams{ID: r.ID, SignedFileID: &id}); err != nil {
			return Log{}, err
		}
		if old = r.SignedFileID; old != nil {
			err = q.DeleteFile(ctx, *old)
		}
		return Log{Action: "UPLOAD", Entity: "bookings", EntityID: r.BookingID, Summary: fmt.Sprintf("Tải lên phụ lục số %d đã ký", r.Number)}, err
	})
	if err != nil {
		_ = s.store.Delete(context.WithoutCancel(ctx), id)
		return err
	}
	if old != nil {
		return s.store.Delete(ctx, *old)
	}
	return nil
}

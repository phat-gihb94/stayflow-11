package service

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/constants"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

func (s *Service) Settings(ctx context.Context) (*SettingsView, error) {
	row, err := s.q.GetSettings(ctx)
	if err != nil {
		return nil, err
	}
	tiers, err := parseTiers(row.OddMonthTiers)
	return &SettingsView{Setting: row, OddMonthTiers: tiers, Banks: constants.Banks}, err
}

func (s *Service) SaveSettings(ctx context.Context, actor *Actor, in SettingsInput) error {
	emails, err := emailList(in.RequestEmails)
	if err != nil {
		return err
	}
	if !validTime(in.CheckInTime) || !validTime(in.CheckOutTime) {
		return apperr.Field("check_in_time", "Giờ không hợp lệ, VD: 14:00.")
	}
	for i, t := range in.OddMonthTiers {
		if t.MaxNights < 1 || t.MaxNights > 30 || t.Percent < 0 || t.Percent > 100 ||
			(i > 0 && (t.MaxNights <= in.OddMonthTiers[i-1].MaxNights || t.Percent < in.OddMonthTiers[i-1].Percent)) {
			return apperr.Field("odd_month_tiers", "Số đêm và phần trăm của mỗi bậc phải lớn hơn bậc trước.")
		}
	}
	// Điền dở dang sẽ tạo mã QR sai nên phải đủ cả ba, hoặc để trống cả ba.
	filled := 0
	for _, v := range []string{in.BankBin, in.BankAccountNo, in.BankAccountName} {
		if v != "" {
			filled++
		}
	}
	if filled != 0 && filled != 3 {
		return apperr.Field("bank_account_no", "Cần điền đủ ngân hàng, số tài khoản và tên chủ tài khoản.")
	}
	if _, ok := constants.Banks[in.BankBin]; in.BankBin != "" && !ok {
		return apperr.Field("bank_bin", "Hãy chọn ngân hàng trong danh sách.")
	}
	tiers, err := json.Marshal(in.OddMonthTiers)
	if err != nil {
		return err
	}
	if in.WeekendDays == nil {
		in.WeekendDays = []int32{}
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		before, err := q.GetSettings(ctx)
		if err != nil {
			return Log{}, err
		}
		summary := "Sửa cấu hình"
		if before.BankAccountNo != in.BankAccountNo || before.BankBin != in.BankBin {
			summary += ", ĐỔI TÀI KHOẢN NHẬN TIỀN"
		}
		return Log{Action: "UPDATE", Entity: "settings", EntityID: 1, Summary: summary}, stale(q.UpdateSettings(ctx, repo.UpdateSettingsParams{
			PropertyName: in.PropertyName, PropertyAddress: in.PropertyAddress, ContactPhone: in.ContactPhone,
			ContactZalo: in.ContactZalo, ContactEmail: in.ContactEmail, RequestEmails: strings.Join(emails, ", "), CheckInTime: in.CheckInTime, CheckOutTime: in.CheckOutTime,
			WeekendDays: in.WeekendDays, OddMonthTiers: tiers, BankBin: in.BankBin, BankAccountNo: in.BankAccountNo, BankAccountName: in.BankAccountName,
			ElectricUnitPrice: in.ElectricUnitPrice, WaterUnitPrice: in.WaterUnitPrice, IDPhotoRetentionMonths: in.IDPhotoRetentionMonths, Version: in.Version}))
	})
}

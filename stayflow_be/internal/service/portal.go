package service

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/forms"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/day"
)

// maxPortalGuests: đủ cho nhiều tuần của tòa nhà, và danh sách chọn còn đọc được trên màn hình.
const maxPortalGuests = 500

// portalReasons nối lý do lưu trú ghi lúc đặt phòng với danh mục của cổng. Lý do khác thì người khai phải chọn.
var portalReasons = map[string]int{"Du lịch": 1, "Công tác": 2, "Học tập": 3, "Thăm thân": 6, "Khám chữa bệnh": 18}

type PortalQuery struct {
	Who string `form:"who" binding:"required,oneof=VN FOREIGN"`
	// Pick: các lượt ở được chọn, dạng "12:1,15:3". Số sau dấu hai chấm là lý do cư trú, chỉ cần với khách Việt Nam.
	Pick string `form:"pick" binding:"max=6000"`
}

func (q PortalQuery) FileSuffix() string {
	if q.Who == "VN" {
		return "-khach-viet"
	}
	return "-khach-nuoc-ngoai"
}

type PortalGuest struct {
	ID         int64    `json:"id"`
	GuestID    int64    `json:"guest_id"`
	FullName   string   `json:"full_name"`
	RoomNumber string   `json:"room_number"`
	From       day.Day  `json:"from"`
	To         day.Day  `json:"to"`
	Reason     int      `json:"reason"`   // lý do gợi ý, 0 là phải chọn
	Problems   []string `json:"problems"` // còn mục nào thì cổng không nhận khách này
}

type PortalList struct {
	Items   []PortalGuest `json:"items"`
	Reasons []string      `json:"reasons"`
}

func (s *Service) portalProblems(g repo.Guest) (number string, problems []string, err error) {
	if number, err = s.unseal(g.IDNumberEnc, idContext); err != nil {
		return
	}
	number = normalizeID(number)
	return number, append(missingFields(g), forms.PortalProblems(g.Gender, g.Nationality, g.IDType, number)...), nil
}

func portalReason(r repo.PortalStaysRow) int {
	if r.StayPurpose == "" && r.Type == "SHORT_TERM" {
		return portalReasons["Du lịch"]
	}
	return portalReasons[r.StayPurpose]
}

// PortalGuests là khách đã đến mà chưa khai báo, để chọn người đưa vào file.
func (s *Service) PortalGuests(ctx context.Context, _ *Actor, in PortalQuery) (*PortalList, error) {
	rows, err := s.q.PortalStays(ctx, repo.PortalStaysParams{Vietnamese: in.Who == "VN", Pending: true, Ids: []int64{}, Lim: maxPortalGuests})
	if err != nil {
		return nil, err
	}
	out := &PortalList{Items: make([]PortalGuest, len(rows)), Reasons: forms.PortalReasons}
	for i, r := range rows {
		_, problems, err := s.portalProblems(r.Guest)
		if err != nil {
			return nil, err
		}
		out.Items[i] = PortalGuest{ID: r.ID, GuestID: r.GuestID, FullName: r.Guest.FullName, RoomNumber: r.RoomNumber, From: day.Of(*r.ArrivedAt), To: r.CheckOut, Reason: portalReason(r), Problems: problems}
	}
	return out, nil
}

func (q PortalQuery) picked() (ids []int64, reasons map[int64]int, err error) {
	reasons = map[int64]int{}
	for _, part := range strings.FieldsFunc(q.Pick, func(r rune) bool { return r == ',' }) {
		id, reason, _ := strings.Cut(part, ":")
		n, e1 := strconv.ParseInt(id, 10, 64)
		var why int
		var e2 error
		if reason != "" {
			why, e2 = strconv.Atoi(reason)
		}
		if e1 != nil || e2 != nil || slices.Contains(ids, n) {
			return nil, nil, apperr.Bad("Danh sách khách không hợp lệ. Hãy tải lại trang rồi chọn lại.")
		}
		ids, reasons[n] = append(ids, n), why
	}
	if len(ids) == 0 {
		return nil, nil, apperr.Bad("Chưa chọn khách nào.")
	}
	if len(ids) > maxPortalGuests {
		return nil, nil, apperr.Bad(fmt.Sprintf("Mỗi file tối đa %d khách.", maxPortalGuests))
	}
	return ids, reasons, nil
}

// ExportPortal tạo file đúng mẫu tải lên của cổng Bộ Công an. Một khách chưa đủ thông tin thì không tạo file, vì cổng sẽ từ chối.
func (s *Service) ExportPortal(ctx context.Context, actor *Actor, in PortalQuery) ([]byte, error) {
	if !actor.Can("guests:sensitive") || !actor.Can("guests:declare") {
		return nil, apperr.Forbidden
	}
	ids, reasons, err := in.picked()
	if err != nil {
		return nil, err
	}
	vietnamese, who := in.Who == "VN", "khách nước ngoài"
	if vietnamese {
		who = "khách Việt Nam"
	}
	rows, err := s.q.PortalStays(ctx, repo.PortalStaysParams{Vietnamese: vietnamese, Ids: ids, Lim: maxPortalGuests})
	if err != nil {
		return nil, err
	}
	if len(rows) != len(ids) {
		return nil, apperr.Bad("Danh sách khách đã thay đổi. Hãy tải lại trang rồi chọn lại.")
	}
	guests := make([]forms.PortalGuest, len(rows))
	for i, r := range rows {
		g := r.Guest
		number, problems, err := s.portalProblems(g)
		if err != nil {
			return nil, err
		}
		if len(problems) > 0 {
			return nil, apperr.Bad(g.FullName + " cần bổ sung " + strings.Join(problems, ", ") + ".")
		}
		if why := reasons[r.ID]; vietnamese && (why < 1 || why > len(forms.PortalReasons)) {
			return nil, apperr.Bad("Hãy chọn lý do cư trú của " + g.FullName + ".")
		}
		guests[i] = forms.PortalGuest{Name: g.FullName, Born: vnDay(g.DateOfBirth), Gender: g.Gender, Nationality: g.Nationality, IDType: g.IDType, IDNumber: number, Phone: g.Phone,
			Room: r.RoomNumber, From: day.Of(*r.ArrivedAt).VN(), To: r.CheckOut.VN(), PermitUntil: vnDay(g.ResidencePermitExpiry), Reason: reasons[r.ID]}
		if r.LeftAt != nil {
			guests[i].Left = day.Of(*r.LeftAt).VN()
		}
	}
	data, err := forms.PortalFile(vietnamese, guests)
	if err != nil {
		return nil, err
	}
	return data, s.write(ctx, actor, func(*repo.Queries) (Log, error) {
		return Log{Action: "EXPORT", Entity: "booking_guests", Summary: fmt.Sprintf("Tải file cho cổng Bộ Công an: %d %s", len(rows), who)}, nil
	})
}

// DeclareMany đánh dấu cả nhóm sau khi tải file lên cổng thành công. Một người không hợp lệ thì không đánh dấu ai.
func (s *Service) DeclareMany(ctx context.Context, actor *Actor, ids []int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		n, err := q.MarkManyDeclared(ctx, repo.MarkManyDeclaredParams{DeclaredBy: &actor.ID, Ids: ids})
		if err == nil && n != int64(len(ids)) {
			err = apperr.Bad("Có khách đã được đánh dấu khai báo trước đó. Hãy tải lại trang rồi chọn lại.")
		}
		return Log{Action: "DECLARE", Entity: "booking_guests", Summary: fmt.Sprintf("Đã khai báo lưu trú cho %d khách bằng file tải lên cổng", n)}, err
	})
}

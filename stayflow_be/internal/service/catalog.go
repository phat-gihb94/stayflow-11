package service

import (
	"cmp"
	"context"
	"regexp"
	"strings"

	"github.com/google/uuid"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// Danh mục là các danh sách người quản lý tự sửa được: tình trạng phòng, tiện ích, thông số, kênh đặt, loại chi...

func (s *Service) ListLookups(ctx context.Context, _ *Actor) ([]repo.Lookup, error) {
	return s.q.ListLookups(ctx)
}

type LookupInput struct {
	Kind         string `json:"kind" binding:"required,oneof=ROOM_STATUS ROOM_TYPE SPEC AMENITY_GROUP AMENITY PHOTO_TAG SOURCE PURPOSE EXPENSE CHANNEL SOCIAL LANGUAGE CONTACT ASSET"`
	ParentID     *int64 `json:"parent_id"`
	NameVi       string `json:"name_vi" binding:"required,max=100"`
	NameEn       string `json:"name_en" binding:"max=100"`
	URL          string `json:"url" binding:"omitempty,http_url,max=300"`
	Unit         string `json:"unit" binding:"max=20"`
	Icon         string `json:"icon" binding:"max=30"`
	Color        string `json:"color" binding:"omitempty,oneof=green blue amber red violet teal gray"`
	Input        string `json:"input" binding:"omitempty,oneof=PHONE EMAIL ACCOUNT"` // chỉ dùng cho kênh liên lạc
	Quantity     int32  `json:"quantity" binding:"min=0,max=999"`                    // số lượng gợi ý, chỉ dùng cho tài sản
	Position     int32  `json:"position" binding:"min=0,max=10000"`
	IsActive     bool   `json:"is_active"`
	IsPublic     bool   `json:"is_public"`
	WarnCheckIn  bool   `json:"warn_check_in"`
	ClearOnClean bool   `json:"clear_on_clean"`
	CodePrefix   string `json:"code_prefix" binding:"max=10"` // chỉ dùng cho kênh đặt phòng
	AsksCode     bool   `json:"asks_code"`
}

func (s *Service) SaveLookup(ctx context.Context, actor *Actor, id int64, in LookupInput) error {
	in.NameVi = strings.TrimSpace(in.NameVi)
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		if in.Kind != "AMENITY" {
			in.ParentID = nil
		} else if in.ParentID == nil {
			return Log{}, apperr.Field("parent_id", "Hãy chọn nhóm tiện ích.")
		} else if g, err := q.GetLookup(ctx, *in.ParentID); err != nil || g.Kind != "AMENITY_GROUP" {
			return Log{}, apperr.Field("parent_id", "Nhóm tiện ích không đúng.")
		}
		if in.Kind != "ASSET" || in.Quantity == 0 {
			in.Quantity = 1
		}
		if in.Kind != "SOURCE" {
			in.CodePrefix, in.AsksCode = "", false
		} else if err := checkPrefix(&in.CodePrefix); err != nil {
			return Log{}, err
		}
		if in.Kind != "CONTACT" {
			in.Input = ""
		} else if in.Input == "" {
			return Log{}, apperr.Field("input", "Hãy chọn khách cần điền gì.")
		}
		all, err := q.ListLookups(ctx)
		if err != nil {
			return Log{}, err
		}
		for _, l := range all {
			if l.Kind == in.Kind && l.ID != id && strings.EqualFold(l.NameVi, in.NameVi) {
				return Log{}, apperr.Field("name_vi", "Tên này đã có trong danh sách.")
			}
		}
		if id == 0 && in.Kind == "LANGUAGE" {
			return Log{}, apperr.Bad("Thêm thứ tiếng mới cần dịch cả các nút trên trang, nên phải làm trong code. Ở đây bật, tắt và xếp thứ tự được.")
		}
		if id == 0 {
			id, err = q.CreateLookup(ctx, repo.CreateLookupParams{Kind: in.Kind, Code: strings.ToUpper(uuid.NewString()[:8]), ParentID: in.ParentID, NameVi: in.NameVi, NameEn: in.NameEn,
				Unit: in.Unit, Icon: in.Icon, Color: in.Color, Position: in.Position, IsActive: in.IsActive, IsPublic: in.IsPublic, WarnCheckIn: in.WarnCheckIn, ClearOnClean: in.ClearOnClean, Url: in.URL, Input: in.Input, Quantity: in.Quantity,
				CodePrefix: in.CodePrefix, AsksCode: in.AsksCode})
			return Log{Action: "CREATE", Entity: "lookups", EntityID: id, Summary: "Thêm vào danh mục: " + in.NameVi}, err
		}
		old, err := q.GetLookup(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if old.Kind != in.Kind {
			return Log{}, apperr.Bad("Không đổi được một mục sang danh sách khác.")
		}
		if old.IsSystem && !in.IsActive {
			return Log{}, apperr.Bad("Mục này app cần để chạy nên không tắt được. Bạn vẫn đổi được tên và màu.")
		}
		if old.Kind == "ROOM_TYPE" && old.NameVi != in.NameVi {
			if err := q.RenameRoomType(ctx, repo.RenameRoomTypeParams{OldName: old.NameVi, NewName: in.NameVi}); err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "UPDATE", Entity: "lookups", EntityID: id, Summary: "Sửa danh mục: " + in.NameVi}, q.UpdateLookup(ctx, repo.UpdateLookupParams{ID: id, ParentID: in.ParentID,
			NameVi: in.NameVi, NameEn: in.NameEn, Unit: in.Unit, Icon: in.Icon, Color: in.Color, Position: in.Position, IsActive: in.IsActive, IsPublic: in.IsPublic, WarnCheckIn: in.WarnCheckIn, ClearOnClean: in.ClearOnClean, Url: in.URL, Input: in.Input, Quantity: in.Quantity,
			CodePrefix: in.CodePrefix, AsksCode: in.AsksCode})
	})
}

// defaultPrefix dùng khi kênh chưa đặt ký tự đầu riêng.
const defaultPrefix = "BK"

var codePrefix = regexp.MustCompile("^[A-Z]{2,4}$")

func checkPrefix(p *string) error {
	*p = cmp.Or(strings.ToUpper(strings.TrimSpace(*p)), defaultPrefix)
	if !codePrefix.MatchString(*p) {
		return apperr.Field("code_prefix", "Từ 2 đến 4 chữ cái không dấu.")
	}
	if *p == "MAU" { // lệnh xóa dữ liệu mẫu tìm theo chữ này
		return apperr.Field("code_prefix", "MAU dành cho dữ liệu mẫu. Hãy chọn chữ khác.")
	}
	return nil
}

func (s *Service) DeleteLookup(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		l, err := q.GetLookup(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if l.IsSystem {
			return Log{}, apperr.Bad("Mục này app cần để chạy nên không xóa được.")
		}
		used, err := q.LookupUsed(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if used {
			return Log{}, apperr.Conflict("“" + l.NameVi + "” đang được dùng nên không xóa được. Hãy tắt để không chọn mới được nữa.")
		}
		return Log{Action: "DELETE", Entity: "lookups", EntityID: id, Summary: "Xóa khỏi danh mục: " + l.NameVi}, q.DeleteLookup(ctx, id)
	})
}

// useLookup kiểm tra một mã người dùng gửi lên có trong danh mục và đang được dùng.
func useLookup(ctx context.Context, q *repo.Queries, kind, code, field string) error {
	l, err := q.GetLookupByCode(ctx, repo.GetLookupByCodeParams{Kind: kind, Code: code})
	if err != nil || !l.IsActive {
		return apperr.Field(field, "Mục này không có trong danh mục hoặc đã tắt.")
	}
	return nil
}

func roomTypeExists(ctx context.Context, q *repo.Queries, name string) bool {
	all, _ := q.ListLookups(ctx)
	for _, l := range all {
		if l.Kind == "ROOM_TYPE" && l.NameVi == name {
			return true
		}
	}
	return false
}

// lookupNames trả về tên theo mã, và các mục theo đúng thứ tự trong danh mục (kể cả mục đã tắt, vì sổ cũ còn dùng).
func (s *Service) lookupNames(ctx context.Context, kind string) (map[string]string, []repo.Lookup, error) {
	all, err := s.q.ListLookups(ctx)
	names, list := map[string]string{}, []repo.Lookup{}
	for _, l := range all {
		if l.Kind == kind {
			names[l.Code] = l.NameVi
			list = append(list, l)
		}
	}
	return names, list, err
}

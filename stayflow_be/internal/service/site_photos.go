package service

import (
	"context"
	"errors"
	"fmt"
	"io"

	"github.com/google/uuid"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// ───────────── Ảnh chung của trang giới thiệu ─────────────

const maxSitePhotos = 5 // ảnh mỗi vị trí, tính cả ảnh đầu

// Hai vị trí này dùng cho phiếu in và thư, không hiện trên trang giới thiệu.
const logoSlot, slipCoverSlot = "LOGO", "SLIP_COVER"

type SitePhotoView struct {
	repo.SitePhoto
	More []repo.SiteSlide `json:"more"`
}

func (s *Service) ListSitePhotos(ctx context.Context, _ *Actor) ([]SitePhotoView, error) {
	rows, e1 := s.q.ListSitePhotos(ctx)
	slides, e2 := s.q.ListSiteSlides(ctx)
	out := make([]SitePhotoView, len(rows))
	for i, r := range rows {
		out[i] = SitePhotoView{r, []repo.SiteSlide{}}
		for _, x := range slides {
			if x.Slot == r.Slot {
				out[i].More = append(out[i].More, x)
			}
		}
	}
	return out, errors.Join(e1, e2)
}

func insertSiteFiles(ctx context.Context, q *repo.Queries, slot string, p *sitePicture) error {
	add := func(id, kind string, data []byte) error {
		return q.InsertSiteFile(ctx, repo.InsertSiteFileParams{ID: id, SiteSlot: &slot, Kind: kind, Mime: "image/jpeg", Size: int64(len(data))})
	}
	return errors.Join(add(p.id, "SITE", p.large), add(p.smallID, "SITE_SMALL", p.small))
}

// AddSiteSlide thêm một ảnh nữa vào vị trí đã có ảnh thật, trang sẽ tự đổi qua lại.
func (s *Service) AddSiteSlide(ctx context.Context, actor *Actor, slot string, body io.Reader) error {
	p, undo, err := s.storePicture(ctx, body, minPhotoWidth, minPhotoHeight)
	if err != nil {
		return err
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		old, err := q.LockSitePhoto(ctx, slot)
		if err != nil {
			return Log{}, err
		}
		slides, err := q.ListSiteSlides(ctx)
		if err != nil {
			return Log{}, err
		}
		n := 1
		for _, x := range slides {
			if x.Slot == slot {
				n++
			}
		}
		if old.PhotoID == nil {
			return Log{}, apperr.Bad("Hãy thay ảnh minh họa bằng ảnh thật trước, rồi thêm ảnh.")
		}
		if n >= maxSitePhotos {
			return Log{}, apperr.Bad(fmt.Sprintf("Mỗi vị trí tối đa %d ảnh. Hãy bỏ bớt ảnh cũ.", maxSitePhotos))
		}
		if err := insertSiteFiles(ctx, q, slot, &p); err != nil {
			return Log{}, err
		}
		return Log{Action: "UPLOAD", Entity: "site_photos", Summary: "Thêm ảnh trang giới thiệu: " + old.Name}, q.InsertSiteSlide(ctx, repo.InsertSiteSlideParams{ID: p.id, SmallID: p.smallID, Slot: slot})
	})
	if err != nil {
		undo()
	}
	return err
}

func (s *Service) DeleteSiteSlide(ctx context.Context, actor *Actor, id string) error {
	if uuid.Validate(id) != nil {
		return apperr.NotFound
	}
	var x repo.GetSiteSlideRow
	err := s.write(ctx, actor, func(q *repo.Queries) (_ Log, err error) {
		if x, err = q.GetSiteSlide(ctx, id); err != nil {
			return Log{}, err
		}
		return Log{Action: "DELETE", Entity: "site_photos", Summary: "Bỏ một ảnh trang giới thiệu: " + x.Name}, q.DeleteRoomFiles(ctx, repo.DeleteRoomFilesParams{ID: x.ID, SmallID: x.SmallID})
	})
	if err != nil {
		return err
	}
	return errors.Join(s.store.Delete(ctx, x.ID), s.store.Delete(ctx, x.SmallID))
}

func (s *Service) SetSitePhoto(ctx context.Context, actor *Actor, slot string, body io.Reader) error {
	w, h := minPhotoWidth, minPhotoHeight
	if slot == logoSlot {
		w, h = 200, 60
	}
	p, undo, err := s.storePicture(ctx, body, w, h)
	if err != nil {
		return err
	}
	if err = s.replaceSitePhoto(ctx, actor, slot, &p); err != nil {
		undo()
	}
	return err
}

// ResetSitePhoto bỏ ảnh đã tải, trang quay về ảnh minh họa.
func (s *Service) ResetSitePhoto(ctx context.Context, actor *Actor, slot string) error {
	return s.replaceSitePhoto(ctx, actor, slot, nil)
}

func (s *Service) replaceSitePhoto(ctx context.Context, actor *Actor, slot string, p *sitePicture) error {
	var old repo.SitePhoto
	var gone []string // file phải xóa khỏi kho sau khi database đã ghi xong
	err := s.write(ctx, actor, func(q *repo.Queries) (_ Log, err error) {
		if old, err = q.LockSitePhoto(ctx, slot); err != nil {
			return Log{}, err
		}
		set, log := repo.SetSitePhotoParams{Slot: slot}, Log{Action: "DELETE", Entity: "site_photos", Summary: "Bỏ ảnh trang giới thiệu: " + old.Name}
		if p != nil {
			if err := insertSiteFiles(ctx, q, slot, p); err != nil {
				return Log{}, err
			}
			set.PhotoID, set.SmallID, set.Width, set.Height = &p.id, &p.smallID, int32(p.size.X), int32(p.size.Y)
			log.Action, log.Summary = "UPLOAD", "Đổi ảnh trang giới thiệu: "+old.Name
		} else if old.PhotoID == nil {
			return Log{}, apperr.Bad("Vị trí này chưa có ảnh nào để bỏ.")
		} else {
			slides, err := q.ListSiteSlides(ctx)
			if err != nil {
				return Log{}, err
			}
			for _, x := range slides {
				if x.Slot != slot {
					continue
				}
				if err := q.DeleteRoomFiles(ctx, repo.DeleteRoomFilesParams{ID: x.ID, SmallID: x.SmallID}); err != nil {
					return Log{}, err
				}
				gone = append(gone, x.ID, x.SmallID)
			}
		}
		if err := q.SetSitePhoto(ctx, set); err != nil {
			return Log{}, err
		}
		if old.PhotoID != nil && old.SmallID != nil {
			err = q.DeleteRoomFiles(ctx, repo.DeleteRoomFilesParams{ID: *old.PhotoID, SmallID: *old.SmallID})
		}
		return log, err
	})
	if err != nil {
		return err
	}
	if old.PhotoID != nil && old.SmallID != nil {
		gone = append(gone, *old.PhotoID, *old.SmallID)
	}
	for _, id := range gone {
		err = errors.Join(err, s.store.Delete(ctx, id))
	}
	return err
}

type ShowSitePhotoInput struct {
	Slot    string `json:"slot" binding:"required,max=40"`
	IsShown bool   `json:"is_shown"`
}

func (s *Service) ShowSitePhoto(ctx context.Context, actor *Actor, in ShowSitePhotoInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		p, err := q.LockSitePhoto(ctx, in.Slot)
		if err != nil {
			return Log{}, err
		}
		verb := "Ẩn"
		if in.IsShown {
			verb = "Hiện"
		}
		return Log{Action: "UPDATE", Entity: "site_photos", Summary: verb + " ảnh trang giới thiệu: " + p.Name}, q.ShowSitePhoto(ctx, repo.ShowSitePhotoParams{Slot: in.Slot, IsShown: in.IsShown})
	})
}

func (s *Service) OpenSitePhoto(ctx context.Context, id string) ([]byte, string, error) {
	if uuid.Validate(id) != nil {
		return nil, "", apperr.NotFound
	}
	f, err := s.q.GetSiteFile(ctx, id)
	if err != nil {
		return nil, "", err
	}
	return s.openPicture(ctx, f.ID, f.Mime)
}

// PublicSitePhoto: photo_id trống nghĩa là trang dùng ảnh minh họa của app.
type PublicSitePhoto struct {
	Slot    string        `json:"slot"`
	PhotoID string        `json:"photo_id,omitempty"`
	SmallID string        `json:"small_id,omitempty"`
	More    []PublicSlide `json:"more,omitempty"`
}

type PublicSlide struct {
	ID      string `json:"id"`
	SmallID string `json:"small_id"`
}

func publicSitePhotos(rows []repo.SitePhoto, slides []repo.SiteSlide) []PublicSitePhoto {
	out := []PublicSitePhoto{}
	for _, r := range rows {
		if !r.IsShown || r.Slot == logoSlot || r.Slot == slipCoverSlot {
			continue
		}
		p := PublicSitePhoto{Slot: r.Slot}
		if r.PhotoID != nil && r.SmallID != nil {
			p.PhotoID, p.SmallID = *r.PhotoID, *r.SmallID
			for _, x := range slides {
				if x.Slot == r.Slot {
					p.More = append(p.More, PublicSlide{x.ID, x.SmallID})
				}
			}
		}
		out = append(out, p)
	}
	return out
}

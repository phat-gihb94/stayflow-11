package service

import (
	"context"
	"strings"

	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// Ghi chú chung ở Tổng quan: người có quyền thì viết, mọi người dùng app đều đọc được.

type NoteBoard struct {
	Open []repo.ListNotesRow `json:"open"`
	Done []repo.ListNotesRow `json:"done"` // 10 ghi chú xong gần nhất
}

func (s *Service) ListNotes(ctx context.Context, _ *Actor) (*NoteBoard, error) {
	rows, err := s.q.ListNotes(ctx)
	out := &NoteBoard{Open: []repo.ListNotesRow{}, Done: []repo.ListNotesRow{}}
	for _, n := range rows {
		if n.DoneAt == nil {
			out.Open = append(out.Open, n)
		} else {
			out.Done = append(out.Done, n)
		}
	}
	return out, err
}

type NoteInput struct {
	Content string `json:"content" binding:"required,max=500"`
	Version int32  `json:"version"`
}

func (in *NoteInput) clean() error {
	in.Content = strings.TrimSpace(strings.ReplaceAll(in.Content, "\r\n", "\n"))
	if in.Content == "" {
		return apperr.Field("content", "Hãy nhập ghi chú.")
	}
	return nil
}

// brief là phần đầu của ghi chú, đủ để nhận ra trong nhật ký.
func brief(text string) string {
	text = strings.Join(strings.Fields(text), " ")
	if r := []rune(text); len(r) > 60 {
		return string(r[:59]) + "…"
	}
	return text
}

func (s *Service) CreateNote(ctx context.Context, actor *Actor, in NoteInput) error {
	if err := in.clean(); err != nil {
		return err
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		id, err := q.CreateNote(ctx, repo.CreateNoteParams{Content: in.Content, CreatedBy: actor.ID})
		return Log{Action: "CREATE", Entity: "shared_notes", EntityID: id, Summary: "Thêm ghi chú: " + brief(in.Content)}, err
	})
}

func (s *Service) UpdateNote(ctx context.Context, actor *Actor, id int64, in NoteInput) error {
	if err := in.clean(); err != nil {
		return err
	}
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		return Log{Action: "UPDATE", Entity: "shared_notes", EntityID: id, Summary: "Sửa ghi chú: " + brief(in.Content)},
			stale(q.UpdateNote(ctx, repo.UpdateNoteParams{ID: id, Content: in.Content, Version: in.Version}))
	})
}

type NoteDoneInput struct {
	Done bool `json:"done"`
}

// FinishNote đánh dấu xong hoặc mở lại. Hai người cùng bấm thì người sau không ghi đè tên người trước.
func (s *Service) FinishNote(ctx context.Context, actor *Actor, id int64, in NoteDoneInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		n, err := q.GetNote(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if (n.DoneAt != nil) == in.Done {
			return Log{}, apperr.Stale
		}
		by, word := int64(0), "Mở lại ghi chú: "
		if in.Done {
			by, word = actor.ID, "Xong ghi chú: "
		}
		return Log{Action: "UPDATE", Entity: "shared_notes", EntityID: id, Summary: word + brief(n.Content)}, q.SetNoteDone(ctx, repo.SetNoteDoneParams{ID: id, DoneBy: by})
	})
}

func (s *Service) DeleteNote(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		n, err := q.GetNote(ctx, id)
		if err != nil {
			return Log{}, err
		}
		return Log{Action: "DELETE", Entity: "shared_notes", EntityID: id, Summary: "Xóa ghi chú: " + brief(n.Content)}, q.DeleteNote(ctx, id)
	})
}

package service

import (
	"context"
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/cache"
	repo "github.com/thinhldh-skyf/stayflow-11/stayflow_be/internal/repository"
	"github.com/thinhldh-skyf/stayflow-11/stayflow_be/pkg/apperr"
)

// ───────────── Câu hỏi hay gặp ─────────────

func (s *Service) ListFaqs(ctx context.Context, _ *Actor, in Query) (List[repo.SearchFaqsRow], error) {
	limit, offset := in.bounds()
	rows, err := s.q.SearchFaqs(ctx, repo.SearchFaqsParams{Search: strings.TrimSpace(in.Search), Status: in.Status, Lim: limit, Off: offset})
	return listOf(rows, err, func(r repo.SearchFaqsRow) int64 { return r.TotalCount })
}

type FaqInput struct {
	QuestionVi string `json:"question_vi" binding:"required,max=300"`
	QuestionEn string `json:"question_en" binding:"max=300"`
	AnswerVi   string `json:"answer_vi" binding:"required,max=3000"`
	AnswerEn   string `json:"answer_en" binding:"max=3000"`
	IsShown    bool   `json:"is_shown"`
}

func (s *Service) SaveFaq(ctx context.Context, actor *Actor, id int64, in FaqInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (_ Log, err error) {
		log := Log{Action: "UPDATE", Entity: "faqs", EntityID: id, Summary: "Sửa câu hỏi hay gặp: " + in.QuestionVi}
		if id == 0 {
			log.Action, log.Summary = "CREATE", "Thêm câu hỏi hay gặp: "+in.QuestionVi
			log.EntityID, err = q.CreateFaq(ctx, repo.CreateFaqParams(in))
			return log, err
		}
		n, err := q.UpdateFaq(ctx, repo.UpdateFaqParams{ID: id, QuestionVi: in.QuestionVi, QuestionEn: in.QuestionEn, AnswerVi: in.AnswerVi, AnswerEn: in.AnswerEn, IsShown: in.IsShown})
		if err == nil && n == 0 {
			err = apperr.NotFound
		}
		return log, err
	})
}

type MoveFaqInput struct {
	Up bool `json:"up"`
}

// MoveFaq đổi chỗ với câu liền trước hoặc liền sau, rồi đánh số lại từ 1.
func (s *Service) MoveFaq(ctx context.Context, actor *Actor, id int64, in MoveFaqInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		list, err := q.ListFaqs(ctx)
		if err != nil {
			return Log{}, err
		}
		at := -1
		for i, f := range list {
			if f.ID == id {
				at = i
			}
		}
		if at < 0 {
			return Log{}, apperr.NotFound
		}
		log, to := Log{Action: "UPDATE", Entity: "faqs", EntityID: id, Summary: "Xếp lại câu hỏi hay gặp: " + list[at].QuestionVi}, at+1
		if in.Up {
			to = at - 1
		}
		if to < 0 || to >= len(list) {
			return Log{}, apperr.Bad("Câu này đã ở đầu hoặc cuối danh sách.")
		}
		list[at], list[to] = list[to], list[at]
		for i, f := range list {
			if f.Position != int32(i+1) {
				if err := q.SetFaqPosition(ctx, repo.SetFaqPositionParams{ID: f.ID, Position: int32(i + 1)}); err != nil {
					return Log{}, err
				}
			}
		}
		return log, nil
	})
}

func (s *Service) DeleteFaq(ctx context.Context, actor *Actor, id int64) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		question, err := q.DeleteFaq(ctx, id)
		if err != nil {
			return Log{}, err
		}
		return Log{Action: "DELETE", Entity: "faqs", EntityID: id, Summary: "Xóa câu hỏi hay gặp: " + question},
			q.DeleteTranslationsOf(ctx, repo.DeleteTranslationsOfParams{Entity: "faqs", EntityID: strconv.FormatInt(id, 10)})
	})
}

type PublicFaq struct {
	Question PublicName `json:"question"`
	Answer   PublicName `json:"answer"`
}

func publicFaqs(rows []repo.Faq, tr translations) []PublicFaq {
	out := []PublicFaq{}
	for _, f := range rows {
		if id := strconv.FormatInt(f.ID, 10); f.IsShown {
			out = append(out, PublicFaq{PublicName{Vi: f.QuestionVi, En: f.QuestionEn, I18n: tr.of("faqs", id, "question")}, PublicName{Vi: f.AnswerVi, En: f.AnswerEn, I18n: tr.of("faqs", id, "answer")}})
		}
	}
	return out
}

// ───────────── Bài viết ─────────────

const (
	maxPostPhotos               = 30
	minPostWidth, minPostHeight = 600, 300 // ảnh giữa bài hiện đúng cỡ thật nên nhận ảnh nhỏ hơn ảnh phòng
)

func (s *Service) ListPosts(ctx context.Context, _ *Actor, in Query) (List[repo.SearchPostsRow], error) {
	limit, offset := in.bounds()
	rows, err := s.q.SearchPosts(ctx, repo.SearchPostsParams{Search: strings.TrimSpace(in.Search), Status: in.Status, Lim: limit, Off: offset})
	return listOf(rows, err, func(r repo.SearchPostsRow) int64 { return r.TotalCount })
}

type PostDetail struct {
	repo.Post
	Photos []repo.PostPhoto `json:"photos"`
}

func (s *Service) GetPost(ctx context.Context, _ *Actor, id int64) (*PostDetail, error) {
	p, e1 := s.q.GetPost(ctx, id)
	photos, e2 := s.q.ListPostPhotos(ctx, id)
	return &PostDetail{p, photos}, errors.Join(e1, e2)
}

var notSlug = regexp.MustCompile(`[^a-z0-9]+`)

func slugify(text string) string {
	x := strings.Trim(notSlug.ReplaceAllString(fold(text), "-"), "-")
	if len(x) > 80 {
		x = strings.Trim(x[:80], "-")
	}
	return x
}

// freeSlug thêm số vào cuối nếu địa chỉ đã có bài khác dùng.
func freeSlug(ctx context.Context, q *repo.Queries, id int64, text string) (string, error) {
	base := slugify(text)
	if base == "" {
		base = "bai-viet"
	}
	for i, slug := 2, base; ; i++ {
		taken, err := q.SlugTaken(ctx, repo.SlugTakenParams{Slug: slug, ID: id})
		if err != nil || !taken {
			return slug, err
		}
		slug = base + "-" + strconv.Itoa(i)
	}
}

type NewPostInput struct {
	TitleVi string `json:"title_vi" binding:"required,max=200"`
}

// CreatePost tạo bản nháp chỉ có tên. Có bài rồi mới tải ảnh vào được.
func (s *Service) CreatePost(ctx context.Context, actor *Actor, in NewPostInput) (id int64, err error) {
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		slug, err := freeSlug(ctx, q, 0, in.TitleVi)
		if err != nil {
			return Log{}, err
		}
		id, err = q.CreatePost(ctx, repo.CreatePostParams{Slug: slug, TitleVi: in.TitleVi})
		return Log{Action: "CREATE", Entity: "posts", EntityID: id, Summary: "Viết bài mới: " + in.TitleVi}, err
	})
	return
}

type PostInput struct {
	Slug         string  `json:"slug" binding:"max=100"` // để trống thì lấy theo tên bài
	TitleVi      string  `json:"title_vi" binding:"required,max=200"`
	TitleEn      string  `json:"title_en" binding:"max=200"`
	ExcerptVi    string  `json:"excerpt_vi" binding:"max=300"`
	ExcerptEn    string  `json:"excerpt_en" binding:"max=300"`
	BodyVi       string  `json:"body_vi" binding:"max=20000"`
	BodyEn       string  `json:"body_en" binding:"max=20000"`
	CoverPhotoID *string `json:"cover_photo_id" binding:"omitempty,uuid"`
	IsPublished  bool    `json:"is_published"`
	Version      int32   `json:"version" binding:"required"`
}

func (s *Service) SavePost(ctx context.Context, actor *Actor, id int64, in PostInput) error {
	return s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		old, err := q.GetPost(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if in.IsPublished && strings.TrimSpace(in.BodyVi) == "" {
			return Log{}, apperr.Field("body_vi", "Bài chưa có nội dung nên chưa đăng được.")
		}
		if in.CoverPhotoID != nil {
			if p, err := q.GetPostPhoto(ctx, *in.CoverPhotoID); err != nil || p.PostID != id || p.ID != *in.CoverPhotoID {
				return Log{}, apperr.Field("cover_photo_id", "Ảnh này không còn. Hãy chọn ảnh khác.")
			}
		}
		slug := old.Slug
		if strings.TrimSpace(in.Slug) == "" {
			slug, err = freeSlug(ctx, q, id, in.TitleVi)
		} else if in.Slug != old.Slug {
			slug = slugify(in.Slug)
			taken, e := q.SlugTaken(ctx, repo.SlugTakenParams{Slug: slug, ID: id})
			if err = e; slug == "" || taken {
				return Log{}, apperr.Field("slug", "Địa chỉ này không dùng được hoặc đã có bài khác dùng.")
			}
		}
		if err != nil {
			return Log{}, err
		}
		log := Log{Action: "UPDATE", Entity: "posts", EntityID: id, Summary: "Sửa bài viết: " + in.TitleVi}
		if in.IsPublished != old.IsPublished {
			log.Summary = map[bool]string{true: "Đăng bài viết: ", false: "Gỡ bài viết: "}[in.IsPublished] + in.TitleVi
		}
		return log, stale(q.UpdatePost(ctx, repo.UpdatePostParams{ID: id, Version: in.Version, Slug: slug, TitleVi: in.TitleVi, TitleEn: in.TitleEn, ExcerptVi: in.ExcerptVi, ExcerptEn: in.ExcerptEn,
			BodyVi: in.BodyVi, BodyEn: in.BodyEn, CoverPhotoID: in.CoverPhotoID, IsPublished: in.IsPublished}))
	})
}

func (s *Service) DeletePost(ctx context.Context, actor *Actor, id int64) error {
	var photos []repo.PostPhoto
	err := s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		p, err := q.GetPost(ctx, id)
		if err != nil {
			return Log{}, err
		}
		if photos, err = q.ListPostPhotos(ctx, id); err != nil {
			return Log{}, err
		}
		for _, f := range photos {
			if err := q.DeleteRoomFiles(ctx, repo.DeleteRoomFilesParams{ID: f.ID, SmallID: f.SmallID}); err != nil {
				return Log{}, err
			}
		}
		return Log{Action: "DELETE", Entity: "posts", EntityID: id, Summary: "Xóa bài viết: " + p.TitleVi},
			errors.Join(q.DeleteTranslationsOf(ctx, repo.DeleteTranslationsOfParams{Entity: "posts", EntityID: strconv.FormatInt(id, 10)}), q.DeletePost(ctx, id))
	})
	if err != nil {
		return err
	}
	for _, f := range photos {
		err = errors.Join(err, s.store.Delete(ctx, f.ID), s.store.Delete(ctx, f.SmallID))
	}
	return err
}

// AddPostPhoto trả về mã ảnh để chèn vào bài.
func (s *Service) AddPostPhoto(ctx context.Context, actor *Actor, postID int64, body io.Reader) (string, error) {
	post, e1 := s.q.GetPost(ctx, postID)
	photos, e2 := s.q.ListPostPhotos(ctx, postID)
	if err := errors.Join(e1, e2); err != nil {
		return "", err
	}
	if len(photos) >= maxPostPhotos {
		return "", apperr.Bad(fmt.Sprintf("Mỗi bài tối đa %d ảnh. Hãy xóa bớt ảnh không dùng.", maxPostPhotos))
	}
	p, undo, err := s.storePicture(ctx, body, minPostWidth, minPostHeight)
	if err != nil {
		return "", err
	}
	err = s.write(ctx, actor, func(q *repo.Queries) (Log, error) {
		add := func(id, kind string, data []byte) error {
			return q.InsertPostFile(ctx, repo.InsertPostFileParams{ID: id, PostID: &postID, Kind: kind, Mime: "image/jpeg", Size: int64(len(data))})
		}
		if err := errors.Join(add(p.id, "POST", p.large), add(p.smallID, "POST_SMALL", p.small)); err != nil {
			return Log{}, err
		}
		return Log{Action: "UPLOAD", Entity: "posts", EntityID: postID, Summary: "Thêm ảnh vào bài viết: " + post.TitleVi},
			q.InsertPostPhoto(ctx, repo.InsertPostPhotoParams{ID: p.id, SmallID: p.smallID, PostID: postID, Width: int32(p.size.X), Height: int32(p.size.Y)})
	})
	if err != nil {
		undo()
		return "", err
	}
	return p.id, nil
}

func (s *Service) DeletePostPhoto(ctx context.Context, actor *Actor, id string) error {
	if uuid.Validate(id) != nil {
		return apperr.NotFound
	}
	var p repo.GetPostPhotoRow
	err := s.write(ctx, actor, func(q *repo.Queries) (_ Log, err error) {
		if p, err = q.GetPostPhoto(ctx, id); err != nil {
			return Log{}, err
		}
		post, err := q.GetPost(ctx, p.PostID)
		if err != nil {
			return Log{}, err
		}
		if strings.Contains(post.BodyVi+post.BodyEn, p.ID) {
			return Log{}, apperr.Bad("Ảnh đang nằm trong bài. Hãy bỏ ảnh khỏi nội dung và lưu bài trước.")
		}
		return Log{Action: "DELETE", Entity: "posts", EntityID: p.PostID, Summary: "Xóa ảnh của bài viết: " + post.TitleVi},
			errors.Join(q.ClearPostCover(ctx, &p.ID), q.DeleteRoomFiles(ctx, repo.DeleteRoomFilesParams{ID: p.ID, SmallID: p.SmallID}))
	})
	if err != nil {
		return err
	}
	return errors.Join(s.store.Delete(ctx, p.ID), s.store.Delete(ctx, p.SmallID))
}

// OpenPostPhoto: khách chỉ xem được ảnh của bài đã đăng.
func (s *Service) OpenPostPhoto(ctx context.Context, id string, public bool) ([]byte, string, error) {
	if uuid.Validate(id) != nil {
		return nil, "", apperr.NotFound
	}
	p, err := s.q.GetPostPhoto(ctx, id)
	if err != nil {
		return nil, "", err
	}
	if public && !p.IsPublished {
		return nil, "", apperr.NotFound
	}
	return s.openPicture(ctx, id, "image/jpeg")
}

type PublicPostCard struct {
	Slug        string       `json:"slug"`
	Title       PublicName   `json:"title"`
	Excerpt     PublicName   `json:"excerpt"`
	Cover       *PublicPhoto `json:"cover"`
	PublishedAt *time.Time   `json:"published_at"`
	UpdatedAt   time.Time    `json:"updated_at"`
}

type PostPicture struct {
	ID      string `json:"id"`
	SmallID string `json:"small_id"`
	Width   int32  `json:"width"`
	Height  int32  `json:"height"`
}

type PublicPost struct {
	PublicPostCard
	Body   PublicName    `json:"body"`
	Photos []PostPicture `json:"photos"` // chỉ ảnh có trong bài, kèm kích thước để trang giữ sẵn chỗ
}

func (s *Service) PublicPosts(ctx context.Context, in Query) (List[PublicPostCard], error) {
	limit, offset := in.bounds()
	if strings.TrimSpace(in.Search) != "" || offset > 1000 { // người lạ gõ gì cũng được, cất lại thì đầy bộ nhớ
		return s.loadPublicPosts(ctx, in)
	}
	return cache.Get(ctx, s.Cache, fmt.Sprintf("public-posts:%d:%d", limit, offset), func() (List[PublicPostCard], error) { return s.loadPublicPosts(ctx, in) })
}

func (s *Service) loadPublicPosts(ctx context.Context, in Query) (List[PublicPostCard], error) {
	limit, offset := in.bounds()
	rows, e1 := s.q.SearchPosts(ctx, repo.SearchPostsParams{Search: strings.TrimSpace(in.Search), Status: "PUBLISHED", Lim: limit, Off: offset})
	tr, e2 := s.translations(ctx)
	out := List[PublicPostCard]{Items: []PublicPostCard{}}
	for _, r := range rows {
		id, c := strconv.FormatInt(r.ID, 10), PublicPostCard{Slug: r.Slug, PublishedAt: r.PublishedAt, UpdatedAt: r.UpdatedAt}
		c.Title, c.Excerpt = PublicName{Vi: r.TitleVi, En: r.TitleEn, I18n: tr.of("posts", id, "title")}, PublicName{Vi: r.ExcerptVi, En: r.ExcerptEn, I18n: tr.of("posts", id, "excerpt")}
		if r.CoverID != nil && r.CoverSmallID != nil {
			c.Cover = &PublicPhoto{ID: *r.CoverID, SmallID: *r.CoverSmallID, Width: r.Width, Height: r.Height}
		}
		out.Items, out.Total = append(out.Items, c), r.TotalCount
	}
	return out, errors.Join(e1, e2)
}

func (s *Service) PublicPost(ctx context.Context, slug string) (*PublicPost, error) {
	// Địa chỉ sai trả lỗi nên không được cất: số khóa không vượt quá số bài đã đăng.
	return cache.Get(ctx, s.Cache, "public-post:"+slug, func() (*PublicPost, error) { return s.loadPublicPost(ctx, slug) })
}

func (s *Service) loadPublicPost(ctx context.Context, slug string) (*PublicPost, error) {
	r, err := s.q.GetPublishedPost(ctx, slug)
	if err != nil {
		return nil, err
	}
	tr, err := s.translations(ctx)
	if err != nil {
		return nil, err
	}
	id := strconv.FormatInt(r.ID, 10)
	p := &PublicPost{PublicPostCard{Slug: r.Slug, PublishedAt: r.PublishedAt, UpdatedAt: r.UpdatedAt, Title: PublicName{Vi: r.TitleVi, En: r.TitleEn, I18n: tr.of("posts", id, "title")},
		Excerpt: PublicName{Vi: r.ExcerptVi, En: r.ExcerptEn, I18n: tr.of("posts", id, "excerpt")}}, PublicName{Vi: r.BodyVi, En: r.BodyEn, I18n: tr.of("posts", id, "body")}, []PostPicture{}}
	photos, err := s.q.ListPostPhotos(ctx, r.ID)
	if err != nil {
		return nil, err
	}
	first := len(r.BodyVi)
	for _, f := range photos {
		if strings.Contains(r.BodyVi+r.BodyEn, f.ID) {
			p.Photos = append(p.Photos, PostPicture{f.ID, f.SmallID, f.Width, f.Height})
		}
		at := strings.Index(r.BodyVi, f.ID)
		// Chưa chọn ảnh bìa thì lấy ảnh đầu tiên trong bài, giống SearchPosts.
		if r.CoverPhotoID != nil && *r.CoverPhotoID == f.ID || r.CoverPhotoID == nil && at >= 0 && at < first {
			p.Cover = &PublicPhoto{ID: f.ID, SmallID: f.SmallID, Width: f.Width, Height: f.Height}
			first = at
		}
	}
	return p, nil
}

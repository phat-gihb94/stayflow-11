-- name: ListFaqs :many
SELECT * FROM faqs ORDER BY position, id;

-- name: SearchFaqs :many
SELECT f.*, count(*) OVER () AS total_count FROM faqs f
WHERE strpos(fold_text(concat_ws(' ', f.question_vi, f.question_en, f.answer_vi, f.answer_en)), fold_text(@search::text)) > 0
  AND (@status::text = '' OR f.is_shown = (@status::text = 'SHOWN'))
ORDER BY f.position, f.id LIMIT @lim OFFSET @off;

-- name: CreateFaq :one
INSERT INTO faqs (position, question_vi, question_en, answer_vi, answer_en, is_shown)
VALUES ((SELECT COALESCE(max(position), 0) + 1 FROM faqs), $1, $2, $3, $4, $5) RETURNING id;

-- name: UpdateFaq :execrows
UPDATE faqs SET question_vi = @question_vi, question_en = @question_en, answer_vi = @answer_vi, answer_en = @answer_en, is_shown = @is_shown WHERE id = @id;

-- name: SetFaqPosition :exec
UPDATE faqs SET position = @position WHERE id = @id;

-- name: DeleteFaq :one
DELETE FROM faqs WHERE id = $1 RETURNING question_vi;

-- name: DeleteTranslationsOf :exec
DELETE FROM translations WHERE entity = $1 AND entity_id = $2;

-- name: SearchPosts :many
SELECT p.id, p.slug, p.title_vi, p.title_en, p.excerpt_vi, p.excerpt_en, p.is_published, p.published_at, p.updated_at, f.id AS cover_id, f.small_id AS cover_small_id, COALESCE(f.width, 0)::int AS width, COALESCE(f.height, 0)::int AS height, count(*) OVER () AS total_count
FROM posts p LEFT JOIN post_photos f ON f.id = COALESCE(p.cover_photo_id,
  (SELECT x.id FROM post_photos x WHERE x.post_id = p.id AND strpos(p.body_vi, x.id::text) > 0 ORDER BY strpos(p.body_vi, x.id::text) LIMIT 1))
WHERE strpos(fold_text(concat_ws(' ', p.title_vi, p.title_en, p.excerpt_vi, p.excerpt_en)), fold_text(@search::text)) > 0
  AND (@status::text = '' OR p.is_published = (@status::text = 'PUBLISHED'))
ORDER BY p.is_published, p.published_at DESC, p.id DESC LIMIT @lim OFFSET @off;

-- name: AllPosts :many
SELECT * FROM posts ORDER BY id;

-- name: CountPublishedPosts :one
SELECT count(*) FROM posts WHERE is_published;

-- name: GetPost :one
SELECT * FROM posts WHERE id = $1;

-- name: GetPublishedPost :one
SELECT * FROM posts WHERE slug = $1 AND is_published;

-- name: SlugTaken :one
SELECT EXISTS (SELECT 1 FROM posts WHERE slug = @slug AND id <> @id)::boolean AS taken;

-- name: CreatePost :one
INSERT INTO posts (slug, title_vi) VALUES ($1, $2) RETURNING id;

-- name: UpdatePost :execrows
UPDATE posts SET slug = @slug, title_vi = @title_vi, title_en = @title_en, excerpt_vi = @excerpt_vi, excerpt_en = @excerpt_en, body_vi = @body_vi, body_en = @body_en, cover_photo_id = @cover_photo_id,
  is_published = @is_published, published_at = CASE WHEN @is_published THEN COALESCE(published_at, now()) ELSE published_at END, version = version + 1, updated_at = now()
WHERE id = @id AND version = @version;

-- name: DeletePost :exec
DELETE FROM posts WHERE id = $1;

-- name: ListPostPhotos :many
SELECT * FROM post_photos WHERE post_id = $1 ORDER BY created_at, id;

-- name: GetPostPhoto :one
SELECT p.*, b.is_published FROM post_photos p JOIN posts b ON b.id = p.post_id WHERE p.id = @id OR p.small_id = @id;

-- name: InsertPostFile :exec
INSERT INTO files (id, post_id, kind, mime, size) VALUES ($1, $2, $3, $4, $5);

-- name: InsertPostPhoto :exec
INSERT INTO post_photos (id, small_id, post_id, width, height) VALUES ($1, $2, $3, $4, $5);

-- name: ClearPostCover :exec
UPDATE posts SET cover_photo_id = NULL WHERE cover_photo_id = $1;

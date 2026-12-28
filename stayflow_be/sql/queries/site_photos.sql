-- name: ListSitePhotos :many
SELECT * FROM site_photos ORDER BY position;

-- name: LockSitePhoto :one
SELECT * FROM site_photos WHERE slot = $1 FOR UPDATE;

-- name: InsertSiteFile :exec
INSERT INTO files (id, site_slot, kind, mime, size) VALUES ($1, $2, $3, $4, $5);

-- name: SetSitePhoto :exec
UPDATE site_photos SET photo_id = @photo_id, small_id = @small_id, width = @width, height = @height WHERE slot = @slot;

-- name: ShowSitePhoto :exec
UPDATE site_photos SET is_shown = @is_shown WHERE slot = @slot;

-- name: GetSiteFile :one
SELECT f.id, f.mime, p.is_shown FROM files f JOIN site_photos p ON p.slot = f.site_slot WHERE f.id = $1;

-- name: ListSiteSlides :many
SELECT * FROM site_slides ORDER BY created_at, id;

-- name: InsertSiteSlide :exec
INSERT INTO site_slides (id, small_id, slot) VALUES ($1, $2, $3);

-- name: GetSiteSlide :one
SELECT s.*, p.name FROM site_slides s JOIN site_photos p ON p.slot = s.slot WHERE s.id = $1;

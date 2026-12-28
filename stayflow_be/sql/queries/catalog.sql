-- name: ListLookups :many
SELECT * FROM lookups ORDER BY kind, position, id;

-- name: GetLookup :one
SELECT * FROM lookups WHERE id = $1;

-- name: GetLookupByCode :one
SELECT * FROM lookups WHERE kind = $1 AND code = $2;

-- name: CreateLookup :one
INSERT INTO lookups (kind, code, parent_id, name_vi, name_en, unit, icon, color, position, is_active, is_public, warn_check_in, clear_on_clean, url, input, quantity, code_prefix, asks_code)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING id;

-- name: UpdateLookup :exec
UPDATE lookups SET parent_id = @parent_id, name_vi = @name_vi, name_en = @name_en, unit = @unit, icon = @icon, color = @color, position = @position,
  is_active = @is_active, is_public = @is_public, warn_check_in = @warn_check_in, clear_on_clean = @clear_on_clean, url = @url, input = @input, quantity = @quantity,
  code_prefix = @code_prefix, asks_code = @asks_code WHERE id = @id;

-- name: DeleteLookup :exec
DELETE FROM lookups WHERE id = $1;

-- name: LookupUsed :one
SELECT (EXISTS (SELECT 1 FROM room_amenities x WHERE x.lookup_id = l.id) OR EXISTS (SELECT 1 FROM room_specs x WHERE x.lookup_id = l.id)
  OR EXISTS (SELECT 1 FROM room_photos x WHERE x.tag_id = l.id) OR EXISTS (SELECT 1 FROM rooms x WHERE x.status_id = l.id)
  OR EXISTS (SELECT 1 FROM lookups x WHERE x.parent_id = l.id)
  OR (l.kind = 'ROOM_TYPE' AND EXISTS (SELECT 1 FROM rooms x WHERE x.room_type = l.name_vi))
  OR (l.kind = 'SOURCE' AND EXISTS (SELECT 1 FROM bookings x WHERE x.source = l.code))
  OR (l.kind = 'EXPENSE' AND EXISTS (SELECT 1 FROM expenses x WHERE x.category = l.code))
  OR (l.kind = 'CONTACT' AND EXISTS (SELECT 1 FROM booking_requests x WHERE x.contact_via = l.code)))::boolean AS used
FROM lookups l WHERE l.id = $1;

-- name: RenameRoomType :exec
UPDATE rooms SET room_type = @new_name WHERE room_type = @old_name;

-- name: SetRoomStatus :exec
UPDATE rooms SET status_id = @status_id, status_note = @status_note, status_at = CASE WHEN @status_id::bigint IS NULL THEN NULL ELSE now() END, updated_at = now() WHERE id = @id;

-- name: ClearStatusOnClean :exec
UPDATE rooms r SET status_id = NULL, status_note = '', status_at = NULL FROM lookups l WHERE l.id = r.status_id AND l.clear_on_clean AND r.id = $1;

-- name: UpdateRoomDetails :exec
UPDATE rooms SET description_vi = @description_vi, description_en = @description_en, is_public = @is_public,
  seo_title_vi = @seo_title_vi, seo_title_en = @seo_title_en, seo_description_vi = @seo_description_vi, seo_description_en = @seo_description_en, updated_at = now() WHERE id = @id;

-- name: ClearRoomAmenities :exec
DELETE FROM room_amenities WHERE room_id = $1;

-- name: AddRoomAmenities :exec
INSERT INTO room_amenities (room_id, lookup_id) SELECT @room_id, l.id FROM lookups l WHERE l.kind = 'AMENITY' AND l.id = ANY(@ids::bigint[]);

-- name: ListRoomAmenities :many
SELECT a.* FROM room_amenities a JOIN lookups l ON l.id = a.lookup_id ORDER BY a.room_id, l.parent_id, l.position;

-- name: ClearRoomSpecs :exec
DELETE FROM room_specs WHERE room_id = $1;

-- name: AddRoomSpec :execrows
INSERT INTO room_specs (room_id, lookup_id, value_vi, value_en) SELECT @room_id, l.id, @value_vi::text, @value_en::text FROM lookups l WHERE l.kind = 'SPEC' AND l.id = @lookup_id;

-- name: ListRoomSpecs :many
SELECT s.* FROM room_specs s JOIN lookups l ON l.id = s.lookup_id WHERE s.room_id = $1 ORDER BY l.position;

-- name: InsertRoomFile :exec
INSERT INTO files (id, room_id, kind, mime, size) VALUES ($1, $2, $3, $4, $5);

-- name: InsertRoomPhoto :exec
INSERT INTO room_photos (id, small_id, room_id, width, height, position)
SELECT @id, @small_id, @room_id::bigint, @width, @height, COALESCE(max(position), 0) + 1 FROM room_photos WHERE room_id = @room_id::bigint;

-- name: ListRoomPhotos :many
SELECT * FROM room_photos WHERE room_id = $1 ORDER BY position;

-- name: ListCovers :many
SELECT DISTINCT ON (room_id) * FROM room_photos ORDER BY room_id, position;

-- name: UpdateRoomPhoto :execrows
UPDATE room_photos SET position = @position, caption_vi = @caption_vi, caption_en = @caption_en, tag_id = @tag_id WHERE id = @id AND room_id = @room_id;

-- name: GetRoomPhoto :one
SELECT p.*, r.room_number FROM room_photos p JOIN rooms r ON r.id = p.room_id WHERE p.id = $1;

-- name: GetRoomFile :one
SELECT f.id, f.mime, r.is_public FROM files f JOIN rooms r ON r.id = f.room_id WHERE f.id = $1;

-- name: DeleteRoomFiles :exec
DELETE FROM files WHERE id = @id OR id = @small_id;

-- name: RoomUpcoming :many
SELECT b.id, b.code, b.type, b.status, b.check_in, b.check_out, g.full_name AS guest_name FROM bookings b JOIN guests g ON g.id = b.primary_guest_id
WHERE b.room_id = $1 AND b.status IN ('CONFIRMED','CHECKED_IN') ORDER BY b.check_in LIMIT 20;

-- name: RoomMaintenances :many
SELECT m.*, COALESCE((SELECT sum(e.amount) FROM expenses e WHERE e.maintenance_id = m.id), 0)::bigint AS cost
FROM maintenances m WHERE m.room_id = $1 ORDER BY m.status DESC, COALESCE(m.performed_date, m.due_date) DESC NULLS FIRST, m.id DESC LIMIT 20;

-- name: GetSite :one
SELECT * FROM site_content WHERE id = 1;

-- name: UpdateSite :exec
UPDATE site_content SET title_vi = @title_vi, title_en = @title_en, intro_vi = @intro_vi, intro_en = @intro_en, daily_terms_vi = @daily_terms_vi, daily_terms_en = @daily_terms_en,
  monthly_terms_vi = @monthly_terms_vi, monthly_terms_en = @monthly_terms_en, house_rules_vi = @house_rules_vi, house_rules_en = @house_rules_en,
  seo_title_vi = @seo_title_vi, seo_title_en = @seo_title_en, seo_description_vi = @seo_description_vi, seo_description_en = @seo_description_en,
  cover_photo_id = @cover_photo_id, site_url = @site_url, google_code = @google_code, allow_index = @allow_index,
  nearby_vi = @nearby_vi, nearby_en = @nearby_en,
  about_title_vi = @about_title_vi, about_title_en = @about_title_en, about_vi = @about_vi, about_en = @about_en WHERE id = 1;

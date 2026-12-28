-- name: GetGuestInfo :one
SELECT * FROM guest_info WHERE id = 1;

-- name: SaveGuestInfo :exec
UPDATE guest_info SET wifi_name = $1, wifi_password = $2, map_url = $3, emergency = $4, guide_vi = $5, guide_en = $6 WHERE id = 1;

-- name: ListTemplates :many
SELECT * FROM message_templates ORDER BY position, id;

-- name: CreateTemplate :one
INSERT INTO message_templates (name, body_vi, body_en, used_for, position) VALUES ($1, $2, $3, $4, (SELECT COALESCE(max(position), 0) + 1 FROM message_templates)) RETURNING id;

-- name: UpdateTemplate :one
UPDATE message_templates SET name = $2, body_vi = $3, body_en = $4, used_for = $5 WHERE id = $1 RETURNING id;

-- name: DeleteTemplate :one
DELETE FROM message_templates WHERE id = $1 RETURNING name;

-- name: ListServices :many
SELECT * FROM services ORDER BY is_active DESC, billing DESC, name_vi, id;

-- name: CreateService :one
INSERT INTO services (name_vi, name_en, unit, price, provider, is_active, is_public, billing, count_by, auto_add, room_ids, icon) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id;

-- name: UpdateService :one
UPDATE services SET name_vi = $2, name_en = $3, unit = $4, price = $5, provider = $6, is_active = $7, is_public = $8, billing = $9, count_by = $10, auto_add = $11, room_ids = $12, icon = $13 WHERE id = $1 RETURNING id;

-- name: GetGuestLink :one
SELECT * FROM guest_links WHERE booking_id = $1;

-- name: SaveGuestLink :exec
INSERT INTO guest_links (booking_id, token_hash, token_enc) VALUES ($1, $2, $3)
ON CONFLICT (booking_id) DO UPDATE SET token_hash = excluded.token_hash, token_enc = excluded.token_enc, created_at = now();

-- name: DeleteGuestLink :one
DELETE FROM guest_links WHERE booking_id = $1 RETURNING booking_id;

-- name: BookingByGuestLink :one
SELECT b.id, b.room_id, b.status, b.check_in, b.check_out, r.room_number, g.full_name AS guest_name
FROM guest_links l JOIN bookings b ON b.id = l.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE l.token_hash = @token_hash AND (b.status = 'CHECKED_IN' OR (b.status IN ('CONFIRMED','CHECKED_OUT') AND b.check_out + 1 >= @today::date));

-- name: CreateBookingRequest :one
INSERT INTO booking_requests (full_name, contact, type, check_in, check_out, guests, note, lang, contact_via) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id;

-- name: SameBookingRequest :one
SELECT count(*) FROM booking_requests WHERE contact = $1 AND check_in = $2 AND check_out = $3 AND status = 'NEW';

-- name: PurgeBookingRequests :exec
DELETE FROM booking_requests WHERE status <> 'CONVERTED' AND created_at < @before::timestamptz;

-- name: ListBookingRequests :many
-- Chi tim theo lien he khi nguoi xem co quyen thay lien he.
SELECT q.*, b.code AS booking_code, COALESCE(l.name_vi, '')::text AS contact_name, COALESCE(l.input, '')::text AS contact_input, count(*) OVER () AS total_count
FROM booking_requests q LEFT JOIN bookings b ON b.id = q.booking_id LEFT JOIN lookups l ON l.kind = 'CONTACT' AND l.code = q.contact_via
WHERE (@id::bigint = 0 OR q.id = @id::bigint) AND (@status::text = '' OR q.status = @status::text OR (@status::text = 'OPEN' AND q.status IN ('NEW','CONTACTED')))
  AND strpos(fold_text(concat_ws(' ', q.full_name, b.code, CASE WHEN @sensitive::bool THEN q.contact END)), fold_text(@search::text)) > 0
ORDER BY q.status <> 'NEW', q.created_at DESC, q.id DESC LIMIT @lim OFFSET @off;

-- name: CountNewRequests :one
SELECT count(*) FROM booking_requests WHERE status = 'NEW';

-- name: SetRequestStatus :one
UPDATE booking_requests SET status = @status, booking_id = COALESCE(sqlc.narg(booking_id), booking_id) WHERE id = @id AND status <> 'CONVERTED' RETURNING full_name;

-- name: RequestsToNotify :many
SELECT * FROM booking_requests
WHERE status = 'NEW' AND notified_at IS NULL AND notify_tries < 12 AND created_at > now() - interval '2 days'
  AND now() >= created_at + notify_tries * notify_tries * interval '2 minutes'
ORDER BY id LIMIT 20;

-- name: MarkRequestNotified :exec
UPDATE booking_requests SET notify_tries = notify_tries + 1, notified_at = CASE WHEN @sent::boolean THEN now() ELSE notified_at END WHERE id = @id;

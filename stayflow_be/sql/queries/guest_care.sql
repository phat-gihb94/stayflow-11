-- name: PermitStays :many
-- Khach nuoc ngoai dang o hoac sap den, de nhac han tam tru.
SELECT bg.id, bg.guest_id, bg.booking_id, bg.permit_reminded_at, bg.permit_reminded_for, u.full_name AS reminded_by_name,
  g.full_name, g.nationality, g.residence_permit_type, g.residence_permit_expiry, b.status, b.check_in, b.check_out, r.room_number
FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = bg.guest_id
LEFT JOIN users u ON u.id = bg.permit_reminded_by
WHERE bg.left_at IS NULL AND g.nationality <> 'VN' AND b.status IN ('CONFIRMED','CHECKED_IN')
ORDER BY b.status, g.residence_permit_expiry NULLS FIRST, b.check_in, bg.id;

-- name: MarkPermitReminded :one
UPDATE booking_guests bg SET permit_reminded_at = now(), permit_reminded_for = g.residence_permit_expiry, permit_reminded_by = @user_id
FROM guests g WHERE g.id = bg.guest_id AND bg.id = @id AND bg.left_at IS NULL AND g.residence_permit_expiry IS NOT NULL
RETURNING g.id, g.full_name;

-- name: CreateVisitor :one
INSERT INTO visitors (booking_id, room_id, full_name, id_type, id_number_enc, id_number_hash, phone, notes, recorded_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id;

-- name: GetVisitor :one
SELECT v.*, r.room_number FROM visitors v JOIN rooms r ON r.id = v.room_id WHERE v.id = $1;

-- name: VisitorLeft :execrows
UPDATE visitors SET left_at = now() WHERE id = $1 AND left_at IS NULL;

-- name: LeaveVisitors :exec
UPDATE visitors SET left_at = now() WHERE booking_id = $1 AND left_at IS NULL;

-- name: ListVisitors :many
SELECT v.*, r.room_number, b.code, g.full_name AS host_name, u.full_name AS recorded_by_name, count(*) OVER () AS total_count
FROM visitors v JOIN rooms r ON r.id = v.room_id JOIN bookings b ON b.id = v.booking_id JOIN guests g ON g.id = b.primary_guest_id LEFT JOIN users u ON u.id = v.recorded_by
WHERE (@status::text = '' OR (v.left_at IS NULL) = (@status::text = 'INSIDE'))
  AND (v.id_number_hash = @id_hash::text OR strpos(fold_text(concat_ws(' ', v.full_name, v.phone, r.room_number, g.full_name, b.code)), fold_text(@search::text)) > 0)
ORDER BY v.left_at IS NOT NULL, v.arrived_at DESC, v.id DESC LIMIT @lim OFFSET @off;

-- name: KnownVisitors :many
SELECT DISTINCT ON (id_type, id_number_hash) id, full_name, id_type, id_number_enc, phone
FROM visitors ORDER BY id_type, id_number_hash, id DESC LIMIT 1000;

-- name: VisitorFiles :many
-- Anh giay to cua nguoi nay, ke ca anh chup o cac lan den truoc.
SELECT f.* FROM files f JOIN visitors x ON x.id = f.visitor_id JOIN visitors v ON v.id_type = x.id_type AND v.id_number_hash = x.id_number_hash
WHERE v.id = $1 ORDER BY f.created_at;

-- name: StayHistory :many
-- Moi dong la mot nguoi o mot phong; chuyen phong giua ky thi co nhieu dong. Lan chuyen phong truoc khi nhan phong thi khong tinh.
WITH moves AS (
  SELECT c.booking_id, c.old_value, c.created_at, lag(c.created_at) OVER (PARTITION BY c.booking_id ORDER BY c.id) AS previous
  FROM booking_changes c JOIN bookings b ON b.id = c.booking_id
  WHERE c.type = 'MOVE_ROOM' AND b.actual_check_in_at IS NOT NULL AND c.created_at >= b.actual_check_in_at
), places AS (
  SELECT m.booking_id, m.old_value AS room, COALESCE(m.previous, '-infinity'::timestamptz) AS from_at, m.created_at AS to_at FROM moves m
  UNION ALL
  SELECT b.id, r.room_number, COALESCE((SELECT max(m.created_at) FROM moves m WHERE m.booking_id = b.id), '-infinity'::timestamptz), 'infinity'::timestamptz
  FROM bookings b JOIN rooms r ON r.id = b.room_id
), people AS (
  SELECT 'GUEST'::text AS kind, bg.booking_id, bg.guest_id::bigint AS guest_id, p.room, g.full_name, g.nationality, g.id_type, g.id_number_enc, g.id_number_hash,
    GREATEST(bg.arrived_at, p.from_at) AS from_at, NULLIF(LEAST(COALESCE(bg.left_at, 'infinity'::timestamptz), p.to_at), 'infinity'::timestamptz) AS to_at
  FROM booking_guests bg JOIN places p ON p.booking_id = bg.booking_id JOIN guests g ON g.id = bg.guest_id
  WHERE bg.arrived_at IS NOT NULL AND bg.arrived_at < p.to_at AND COALESCE(bg.left_at, 'infinity'::timestamptz) > p.from_at
  UNION ALL
  SELECT 'VISITOR'::text, v.booking_id, 0::bigint, r.room_number, v.full_name, '', v.id_type, v.id_number_enc, v.id_number_hash, v.arrived_at, v.left_at
  FROM visitors v JOIN rooms r ON r.id = v.room_id
)
SELECT x.kind::text AS kind, x.booking_id::bigint AS booking_id, x.guest_id::bigint AS guest_id, x.room::text AS room_number, x.full_name::text AS full_name, x.nationality::text AS nationality, x.id_type::text AS id_type,
  x.id_number_enc, x.from_at::timestamptz AS from_at, COALESCE(x.to_at, now())::timestamptz AS to_at, (x.to_at IS NULL)::bool AS current, b.code, b.type, b.source, b.check_out, h.full_name AS host_name, count(*) OVER () AS total_count
FROM people x JOIN bookings b ON b.id = x.booking_id JOIN guests h ON h.id = b.primary_guest_id
WHERE (@who::text = '' OR x.kind = @who::text) AND (@visitors::bool OR x.kind = 'GUEST')
  AND (@room::text = '' OR x.room = @room::text) AND (NOT @current::bool OR x.to_at IS NULL)
  AND x.from_at < @to_day::timestamptz AND COALESCE(x.to_at, 'infinity'::timestamptz) >= @from_day::timestamptz
  AND ((@id_hash::text <> '' AND x.id_number_hash = @id_hash::text) OR strpos(fold_text(concat_ws(' ', x.full_name, x.room, b.code)), fold_text(@search::text)) > 0)
ORDER BY CASE WHEN @current::bool THEN x.room END, CASE WHEN @current::bool THEN x.kind END, x.from_at DESC, x.booking_id DESC, x.full_name LIMIT @lim OFFSET @off;

-- name: CreateDataRequest :one
INSERT INTO data_requests (guest_id, person_name, contact, kind, received_date, note) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id;

-- name: LockDataRequest :one
SELECT * FROM data_requests WHERE id = @id AND version = @version AND done_at IS NULL FOR UPDATE;

-- name: SaveDataRequest :execrows
UPDATE data_requests SET acked_at = @acked_at, extended = @extended, done_at = @done_at, done_by = @done_by, result = @result, version = version + 1
WHERE id = @id AND version = @version AND done_at IS NULL;

-- name: OpenDataRequests :many
SELECT * FROM data_requests WHERE done_at IS NULL ORDER BY received_date, id;

-- name: ListDataRequests :many
SELECT d.*, u.full_name AS done_by_name, count(*) OVER () AS total_count FROM data_requests d LEFT JOIN users u ON u.id = d.done_by
WHERE (d.done_at IS NOT NULL) = (@status::text = 'DONE') AND strpos(fold_text(concat_ws(' ', d.person_name, d.contact)), fold_text(@search::text)) > 0
ORDER BY d.done_at DESC NULLS LAST, d.received_date, d.id LIMIT @lim OFFSET @off;

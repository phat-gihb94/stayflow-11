-- name: ListUtilityBills :many
SELECT * FROM utility_bills ORDER BY month DESC, type LIMIT 120;

-- name: CreateUtilityBill :one
INSERT INTO utility_bills (month, type, usage, amount, expense_id) VALUES ($1, $2, $3, $4, $5) RETURNING id;

-- name: DeleteUtilityBill :one
DELETE FROM utility_bills WHERE id = $1 RETURNING *;

-- name: ListLostItems :many
SELECT l.*, r.room_number, g.full_name AS guest_name, b.code AS booking_code, count(*) OVER () AS total_count
FROM lost_items l JOIN rooms r ON r.id = l.room_id LEFT JOIN bookings b ON b.id = l.booking_id LEFT JOIN guests g ON g.id = b.primary_guest_id
WHERE (@status::text = '' OR (l.returned_at IS NULL) = (@status::text = 'KEPT')) AND strpos(fold_text(concat_ws(' ', l.description, r.room_number, CASE WHEN @names::bool THEN g.full_name END, b.code)), fold_text(@search::text)) > 0
ORDER BY l.returned_at IS NOT NULL, l.found_date DESC, l.id DESC LIMIT @lim OFFSET @off;

-- name: CreateLostItem :one
INSERT INTO lost_items (room_id, description, found_date, booking_id) VALUES (@room_id, @description, @found_date,
  (SELECT b.id FROM bookings b WHERE b.room_id = @room_id AND b.status IN ('CHECKED_IN','CHECKED_OUT') AND b.check_in <= @found_date ORDER BY b.check_in DESC LIMIT 1)) RETURNING id;

-- name: ReturnLostItem :one
UPDATE lost_items SET returned_at = now(), return_note = $2 WHERE id = $1 AND returned_at IS NULL RETURNING description;

-- name: ListCleaningLogs :many
SELECT c.id, c.cleaned_at, r.room_number, u.full_name AS user_name, count(*) OVER () AS total_count FROM cleaning_logs c JOIN rooms r ON r.id = c.room_id LEFT JOIN users u ON u.id = c.user_id
WHERE strpos(fold_text(concat_ws(' ', r.room_number, u.full_name)), fold_text(@search::text)) > 0 ORDER BY c.id DESC LIMIT @lim OFFSET @off;

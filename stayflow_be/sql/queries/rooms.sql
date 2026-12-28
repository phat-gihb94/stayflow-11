-- name: ListRooms :many
SELECT * FROM rooms ORDER BY floor, position;

-- name: GetRoom :one
SELECT * FROM rooms WHERE id = $1;

-- name: LockRoom :one
SELECT * FROM rooms WHERE id = $1 FOR UPDATE;

-- name: CreateRoom :one
INSERT INTO rooms (room_number, floor, position, room_type, area_m2, max_guests, daily_price, weekend_price, monthly_price, notes)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id;

-- name: UpdateRoom :execrows
UPDATE rooms SET room_type = @room_type, area_m2 = @area_m2, max_guests = @max_guests, daily_price = @daily_price,
  weekend_price = @weekend_price, monthly_price = @monthly_price, notes = @notes, version = version + 1, updated_at = now()
WHERE id = @id AND version = @version;

-- name: SetDoorCode :exec
UPDATE rooms SET door_code_enc = $2, updated_at = now() WHERE id = $1;

-- name: SetCleanStatus :exec
UPDATE rooms SET clean_status = $2, updated_at = now() WHERE id = $1;

-- name: InsertCleaningLog :exec
INSERT INTO cleaning_logs (room_id, user_id) VALUES ($1, $2);

-- name: ListRates :many
SELECT * FROM room_rates WHERE date >= @from_date AND date < @to_date AND (@room_id::bigint = 0 OR room_id = @room_id::bigint) ORDER BY date, room_id;

-- name: UpsertRate :exec
INSERT INTO room_rates (room_id, date, price, label) VALUES ($1, $2, $3, $4)
ON CONFLICT (room_id, date) DO UPDATE SET price = excluded.price, label = excluded.label, event_id = NULL;

-- name: DeleteRates :execrows
DELETE FROM room_rates WHERE room_id = ANY(@room_ids::bigint[]) AND date >= @from_date AND date < @to_date;

-- name: ListBlocks :many
SELECT b.*, r.room_number FROM room_blocks b JOIN rooms r ON r.id = b.room_id
WHERE b.end_date > @from_date AND b.start_date < @to_date ORDER BY b.start_date;

-- name: CountBlocksOverlap :one
SELECT count(*) FROM room_blocks WHERE room_id = @room_id AND start_date < @to_date AND end_date > @from_date;

-- name: CreateBlock :one
INSERT INTO room_blocks (room_id, start_date, end_date, reason) VALUES ($1, $2, $3, $4) RETURNING id;

-- name: DeleteBlock :one
DELETE FROM room_blocks WHERE id = $1 RETURNING room_id;

-- name: ActiveStays :many
SELECT b.id, b.code, b.room_id, b.type, b.check_in, b.check_out, b.monthly_price, g.full_name AS guest_name, g.nationality,
  -- Gia dem nay; o qua ngay tra thi lay dem cuoi.
  COALESCE((SELECT n.price FROM booking_nights n WHERE n.booking_id = b.id AND n.date <= @today ORDER BY n.date DESC LIMIT 1), 0)::bigint AS night_price,
  (SELECT count(*) FROM booking_guests bg WHERE bg.booking_id = b.id AND bg.left_at IS NULL) AS guest_count,
  (SELECT count(*) FROM booking_guests bg WHERE bg.booking_id = b.id AND bg.left_at IS NULL AND bg.declared_at IS NULL) AS undeclared,
  COALESCE((SELECT sum(i.total - i.paid) FROM invoices i WHERE i.booking_id = b.id AND i.status IN ('UNPAID','PARTIAL')), 0)::bigint AS debt
FROM bookings b JOIN guests g ON g.id = b.primary_guest_id WHERE b.status = 'CHECKED_IN';

-- name: NextArrivals :many
SELECT DISTINCT ON (b.room_id) b.id, b.code, b.type, b.room_id, b.check_in, b.check_out, g.full_name AS guest_name
FROM bookings b JOIN guests g ON g.id = b.primary_guest_id
WHERE b.status = 'CONFIRMED' ORDER BY b.room_id, b.check_in;

-- name: ListPriceEvents :many
SELECT * FROM price_events ORDER BY to_date DESC, id DESC;

-- name: GetPriceEvent :one
SELECT * FROM price_events WHERE id = $1;

-- name: CreatePriceEvent :one
INSERT INTO price_events (name, from_date, to_date, mode, value, room_ids) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id;

-- name: UpdatePriceEvent :execrows
UPDATE price_events SET name = $2, from_date = $3, to_date = $4, mode = $5, value = $6, room_ids = $7, updated_at = now() WHERE id = $1;

-- name: DeletePriceEvent :execrows
DELETE FROM price_events WHERE id = $1;

-- name: ClearEventRates :exec
DELETE FROM room_rates WHERE event_id = $1;

-- name: SetEventRate :exec
INSERT INTO room_rates (room_id, date, price, label, event_id) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (room_id, date) DO UPDATE SET price = excluded.price, label = excluded.label, event_id = excluded.event_id;

-- name: UpcomingEventPrices :many
SELECT e.name, r.room_id, min(r.date)::date AS from_date, max(r.date)::date AS to_date, min(r.price)::bigint AS min_price, max(r.price)::bigint AS max_price
FROM room_rates r JOIN price_events e ON e.id = r.event_id WHERE r.date >= @from_date AND r.date < @to_date GROUP BY e.id, r.room_id ORDER BY 3, e.id;

-- name: CountBookedNights :many
SELECT b.room_id, count(*) AS nights FROM booking_nights n JOIN bookings b ON b.id = n.booking_id
WHERE b.status IN ('CONFIRMED','CHECKED_IN') AND n.date >= @from_date AND n.date <= @to_date GROUP BY 1;

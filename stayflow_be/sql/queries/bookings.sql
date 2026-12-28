-- name: SearchGuests :many
SELECT g.*, (SELECT count(*) FROM booking_guests bg WHERE bg.guest_id = g.id) AS stay_count, count(*) OVER () AS total_count
FROM guests g
WHERE fold_text(g.full_name) LIKE '%' || fold_text(@search::text) || '%'
  OR (@sensitive::bool AND (g.phone ILIKE '%' || @search::text || '%' OR g.id_number_hash = @id_hash::text))
ORDER BY g.id DESC LIMIT @lim OFFSET @off;

-- name: GetGuest :one
SELECT * FROM guests WHERE id = $1;

-- name: CreateGuest :one
INSERT INTO guests (full_name, gender, date_of_birth, nationality, id_type, id_number_enc, id_number_hash, residence_permit_type,
  residence_permit_expiry, phone, email, license_plate, notes, visa_number_enc, visa_issued_on, visa_issued_by, entry_date, entry_gate,
  id_issued_on, id_issued_by, id_expiry, permanent_address)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22) RETURNING id;

-- name: UpdateGuest :execrows
UPDATE guests SET full_name = @full_name, gender = @gender, date_of_birth = @date_of_birth, nationality = @nationality, id_type = @id_type,
  id_number_enc = @id_number_enc, id_number_hash = @id_number_hash, residence_permit_type = @residence_permit_type,
  residence_permit_expiry = @residence_permit_expiry, phone = @phone, email = @email, license_plate = @license_plate, notes = @notes,
  visa_number_enc = @visa_number_enc, visa_issued_on = @visa_issued_on, visa_issued_by = @visa_issued_by, entry_date = @entry_date, entry_gate = @entry_gate,
  id_issued_on = @id_issued_on, id_issued_by = @id_issued_by, id_expiry = @id_expiry, permanent_address = @permanent_address,
  version = version + 1, updated_at = now()
WHERE id = @id AND version = @version;

-- name: GuestStays :many
SELECT b.id, b.code, b.type, b.status, b.check_in, b.check_out, r.room_number
FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id JOIN rooms r ON r.id = b.room_id
WHERE bg.guest_id = $1 ORDER BY b.check_in DESC;

-- name: CreateBooking :one
INSERT INTO bookings (code, room_id, primary_guest_id, type, source, check_in, check_out, monthly_price, deposit_required, notes, group_code, stay_purpose, external_id)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *;

-- name: LockExternalID :exec
SELECT pg_advisory_xact_lock(hashtext(upper(@source::text || '/' || @external_id::text)));

-- name: BookingByExternalID :one
-- Cac phong cung doan dung chung mot ma. Dat phong da huy thi ma do nhap lai duoc.
SELECT code FROM bookings WHERE source = @source AND external_id <> '' AND upper(external_id) = upper(@external_id::text) AND status NOT IN ('CANCELLED','NO_SHOW')
  AND id <> @except_id AND (group_code = '' OR group_code <> @except_group::text) ORDER BY id LIMIT 1;

-- name: SetExternalID :exec
UPDATE bookings SET external_id = @external_id, version = version + 1, updated_at = now() WHERE id = @id OR (group_code <> '' AND group_code = @group_code::text);

-- name: LockBooking :one
SELECT * FROM bookings WHERE id = $1 FOR UPDATE;

-- name: GetBooking :one
SELECT b.*, r.room_number, r.max_guests, g.full_name AS guest_name, g.nationality
FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id WHERE b.id = $1;

-- name: ListBookings :many
-- ARRIVING: toi ngay nhan ma chua nhan phong. UPCOMING: con cho toi. ENDED: da ket thuc. Con lai la dung mot trang thai.
SELECT b.*, r.room_number, r.clean_status, g.full_name AS guest_name, g.nationality, count(*) OVER () AS total_count,
  (SELECT count(*) FROM booking_guests bg WHERE bg.booking_id = b.id) AS people,
  COALESCE(m.billed, 0)::bigint AS billed, COALESCE(m.paid, 0)::bigint AS paid, COALESCE(m.debt, 0)::bigint AS debt
FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
LEFT JOIN LATERAL (SELECT sum(i.total) FILTER (WHERE i.status <> 'VOID') AS billed, sum(i.paid) FILTER (WHERE i.status <> 'VOID') AS paid,
  sum(i.total - i.paid) FILTER (WHERE i.status IN ('UNPAID','PARTIAL')) AS debt FROM invoices i WHERE i.booking_id = b.id) m ON true
WHERE CASE @status::text WHEN '' THEN true WHEN 'ARRIVING' THEN b.status = 'CONFIRMED' AND b.check_in <= @today WHEN 'UPCOMING' THEN b.status = 'CONFIRMED' AND b.check_in > @today
    WHEN 'ENDED' THEN b.status IN ('CHECKED_OUT','CANCELLED','NO_SHOW') ELSE b.status = @status::text END
  AND (@type::text = '' OR b.type = @type::text) AND b.check_out >= @from_date AND b.check_in <= @to_date
  AND strpos(fold_text(concat_ws(' ', b.code, g.full_name, r.room_number, CASE WHEN @private::bool THEN b.external_id END)), fold_text(@search::text)) > 0
ORDER BY CASE WHEN @status::text IN ('ARRIVING','UPCOMING') THEN b.check_in WHEN @status::text = 'CHECKED_IN' THEN b.check_out END, b.check_in DESC, b.id DESC LIMIT @lim OFFSET @off;

-- name: CalendarBookings :many
SELECT b.id, b.code, b.room_id, b.type, b.status, b.check_in, b.check_out, g.full_name AS guest_name
FROM bookings b JOIN guests g ON g.id = b.primary_guest_id
WHERE b.status IN ('CONFIRMED','CHECKED_IN','CHECKED_OUT') AND b.check_in < @to_date AND b.check_out > @from_date ORDER BY b.check_in;

-- name: CountBookingsOverlap :one
SELECT count(*) FROM bookings WHERE room_id = @room_id AND status IN ('CONFIRMED','CHECKED_IN') AND check_in < @to_date AND check_out > @from_date;

-- name: OverstayInRoom :one
SELECT count(*) FROM bookings WHERE room_id = @room_id AND id <> @except_id AND status = 'CHECKED_IN' AND check_out <= @today;

-- name: SetBookingStatus :exec
UPDATE bookings SET status = @status, version = version + 1, updated_at = now(),
  actual_check_in_at  = CASE WHEN @status = 'CHECKED_IN'  THEN now() ELSE actual_check_in_at END,
  actual_check_out_at = CASE WHEN @status = 'CHECKED_OUT' THEN now() ELSE actual_check_out_at END,
  cancelled_on        = CASE WHEN @status IN ('CANCELLED','NO_SHOW') THEN (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date ELSE cancelled_on END
WHERE id = @id;

-- name: SetBookingDates :exec
UPDATE bookings SET check_in = @check_in, check_out = @check_out, version = version + 1, updated_at = now() WHERE id = @id;

-- name: SetBookingRoom :exec
UPDATE bookings SET room_id = $2, version = version + 1, updated_at = now() WHERE id = $1;

-- name: InsertBookingChange :exec
INSERT INTO booking_changes (booking_id, type, old_value, new_value, notes) VALUES ($1, $2, $3, $4, $5);

-- name: ListBookingChanges :many
SELECT * FROM booking_changes WHERE booking_id = $1 ORDER BY id;

-- name: UpsertNight :exec
INSERT INTO booking_nights (booking_id, date, price) VALUES ($1, $2, $3) ON CONFLICT (booking_id, date) DO UPDATE SET price = excluded.price;

-- name: KeepNights :exec
DELETE FROM booking_nights WHERE booking_id = @booking_id AND (date < @from_date OR date >= @to_date);

-- name: ListNights :many
SELECT * FROM booking_nights WHERE booking_id = $1 ORDER BY date;

-- name: AddFee :exec
INSERT INTO booking_fees (booking_id, name, amount, quantity) VALUES ($1, $2, $3, $4);

-- name: DeleteFees :exec
DELETE FROM booking_fees WHERE booking_id = $1;

-- name: ListFees :many
SELECT * FROM booking_fees WHERE booking_id = $1 ORDER BY id;

-- name: AddBookingGuest :one
INSERT INTO booking_guests (booking_id, guest_id, arrived_at) VALUES ($1, $2, $3) RETURNING id;

-- name: ArriveGuests :exec
UPDATE booking_guests SET arrived_at = now() WHERE booking_id = $1 AND arrived_at IS NULL;

-- name: LeaveGuests :exec
UPDATE booking_guests SET left_at = now() WHERE booking_id = $1 AND left_at IS NULL;

-- name: ListBookingGuests :many
SELECT bg.*, g.full_name, g.nationality, g.id_type FROM booking_guests bg JOIN guests g ON g.id = bg.guest_id WHERE bg.booking_id = $1 ORDER BY bg.id;

-- name: ListDeclarations :many
SELECT bg.id, bg.guest_id, bg.booking_id, bg.arrived_at, bg.declared_at, bg.declaration_ref, u.full_name AS declared_by_name,
  b.code, b.check_in, b.check_out, b.status, b.stay_purpose, r.room_number, sqlc.embed(g), count(*) OVER () AS total_count
FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = bg.guest_id
LEFT JOIN users u ON u.id = bg.declared_by
WHERE (@id::bigint = 0 OR bg.id = @id::bigint) AND bg.arrived_at >= @from_at::timestamptz AND bg.arrived_at < @to_at::timestamptz AND (@state::text = '' OR (bg.declared_at IS NOT NULL) = (@state::text = 'DECLARED'))
  AND (@who::text = '' OR (g.nationality = 'VN') = (@who::text = 'VN')) AND strpos(fold_text(concat_ws(' ', g.full_name, r.room_number, b.code, bg.declaration_ref)), fold_text(@search::text)) > 0
ORDER BY bg.arrived_at DESC, bg.id DESC LIMIT @lim OFFSET @off;

-- name: CountDeclarations :one
SELECT count(*) AS total, count(*) FILTER (WHERE g.nationality <> 'VN') AS foreigners
FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = bg.guest_id
WHERE bg.arrived_at IS NOT NULL AND (bg.declared_at IS NOT NULL) = (@state::text = 'DECLARED') AND strpos(fold_text(concat_ws(' ', g.full_name, r.room_number, b.code, bg.declaration_ref)), fold_text(@search::text)) > 0;

-- name: PortalStays :many
-- Khach dua vao file tai len cong Bo Cong an: moi nguoi chua khai bao, hoac dung nhung luot o duoc chon.
SELECT bg.id, bg.guest_id, bg.arrived_at, bg.left_at, bg.declared_at, b.code, b.type, b.check_out, b.stay_purpose, r.room_number, sqlc.embed(g)
FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = bg.guest_id
WHERE bg.arrived_at IS NOT NULL AND (g.nationality = 'VN') = @vietnamese::bool
  AND CASE WHEN @pending::bool THEN bg.declared_at IS NULL ELSE bg.id = ANY(@ids::bigint[]) END
ORDER BY bg.arrived_at, bg.id LIMIT @lim;

-- name: MarkManyDeclared :execrows
UPDATE booking_guests SET declared_at = now(), declared_by = @declared_by
WHERE id = ANY(@ids::bigint[]) AND arrived_at IS NOT NULL AND declared_at IS NULL;

-- name: MarkDeclared :one
UPDATE booking_guests SET declared_at = COALESCE(declared_at, now()), declared_by = COALESCE(declared_by, @declared_by), declaration_ref = @declaration_ref
WHERE id = @id AND arrived_at IS NOT NULL RETURNING guest_id;

-- name: InsertFile :exec
INSERT INTO files (id, guest_id, booking_id, visitor_id, kind, mime, size) VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: GetFile :one
SELECT * FROM files WHERE id = $1 AND room_id IS NULL AND site_slot IS NULL;

-- name: ListFiles :many
SELECT * FROM files WHERE guest_id = @guest_id OR booking_id = @booking_id ORDER BY created_at;

-- name: ListAllFileIDs :many
SELECT id FROM files;

-- name: DeleteFile :exec
DELETE FROM files WHERE id = $1;

-- name: ExpiredGuestFiles :many
SELECT f.id FROM files f
WHERE f.guest_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id
    WHERE bg.guest_id = f.guest_id AND (b.status IN ('CONFIRMED','CHECKED_IN') OR b.check_out > @cutoff::date))
  AND f.created_at < @cutoff::date
UNION ALL
SELECT f.id FROM files f WHERE f.visitor_id IS NOT NULL AND f.created_at < @cutoff::date;

-- name: SetGroupCode :exec
UPDATE bookings SET group_code = $2 WHERE id = $1;

-- name: ThanksInfo :one
SELECT b.id, b.code, b.status, b.actual_check_in_at, b.actual_check_out_at, b.check_in, b.check_out, g.id AS guest_id, g.full_name, g.email, g.nationality,
  COALESCE((SELECT r.lang FROM booking_requests r WHERE r.booking_id = b.id ORDER BY r.id DESC LIMIT 1), '')::text AS asked_lang,
  EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id = b.id AND i.status <> 'VOID' AND i.total > i.paid)::boolean AS owing
FROM bookings b JOIN guests g ON g.id = b.primary_guest_id WHERE b.id = $1;

-- name: ThanksDue :many
SELECT b.id, lower(g.email)::text AS email FROM bookings b JOIN guests g ON g.id = b.primary_guest_id
WHERE b.status = 'CHECKED_OUT' AND b.thanked_at IS NULL AND b.thanks_tries < 6 AND g.email <> ''
  AND b.actual_check_out_at > now() - interval '14 days'
  AND b.actual_check_out_at <= @left_before::timestamptz
  AND (b.thanks_tried_at IS NULL OR b.thanks_tried_at < now() - b.thanks_tries * b.thanks_tries * interval '10 minutes')
  AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.booking_id = b.id AND i.status <> 'VOID' AND i.total > i.paid)
  AND NOT EXISTS (SELECT 1 FROM bookings o JOIN guests h ON h.id = o.primary_guest_id
    WHERE lower(h.email) = lower(g.email) AND (o.status = 'CHECKED_IN' OR o.thanked_at > now() - interval '30 days'))
ORDER BY b.id LIMIT 20;

-- name: MarkThanked :exec
UPDATE bookings SET thanked_at = now() WHERE id = $1;

-- name: AddThanksTries :exec
UPDATE bookings SET thanks_tries = thanks_tries + @n, thanks_tried_at = now() WHERE id = @id;

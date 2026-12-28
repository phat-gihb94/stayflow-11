-- name: GetContractSettings :one
SELECT * FROM contract_settings WHERE id = 1;

-- name: SaveContractSettings :execrows
UPDATE contract_settings SET owner_name = @owner_name, owner_id_enc = @owner_id_enc, owner_id_issued_on = @owner_id_issued_on, owner_id_issued_by = @owner_id_issued_by,
  owner_address = @owner_address, terms_vi = @terms_vi, terms_en = @terms_en, version = version + 1
WHERE id = 1 AND version = @version;

-- name: ListRenewals :many
-- Moi nhat dung dau.
SELECT * FROM booking_renewals WHERE booking_id = $1 ORDER BY number DESC;

-- name: GetRenewal :one
SELECT * FROM booking_renewals WHERE id = $1;

-- name: StayingRenewals :many
SELECT r.* FROM booking_renewals r JOIN bookings b ON b.id = r.booking_id WHERE b.status = 'CHECKED_IN' ORDER BY r.booking_id, r.number DESC;

-- name: InsertRenewal :one
INSERT INTO booking_renewals (booking_id, number, sign_date, room_number, old_check_out, new_check_out, old_price, new_price, price_from, old_deposit, new_deposit, created_by)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id;

-- name: CancelRenewal :exec
UPDATE booking_renewals SET cancelled_at = now() WHERE id = $1;

-- name: SetSignedRenewal :exec
UPDATE booking_renewals SET signed_file_id = $2 WHERE id = $1;

-- name: SetBookingTerms :exec
UPDATE bookings SET check_out = @check_out, monthly_price = @monthly_price, deposit_required = @deposit_required, version = version + 1, updated_at = now() WHERE id = @id;

-- name: GetConfirmTemplate :one
SELECT * FROM confirm_template WHERE id = 1;

-- name: SaveConfirmTemplate :execrows
UPDATE confirm_template SET title_vi = @title_vi, title_en = @title_en, greeting_vi = @greeting_vi, greeting_en = @greeting_en, closing_vi = @closing_vi, closing_en = @closing_en,
  cancel_vi = @cancel_vi, cancel_en = @cancel_en, version = version + 1
WHERE id = 1 AND version = @version;

-- name: MarkConfirmSent :exec
UPDATE bookings SET confirm_sent_at = now(), confirm_sent_via = @via, confirm_sent_by = @by::bigint WHERE id = @id;

-- name: BilledRent :many
-- Cac dong tien phong da nam tren phieu con hieu luc.
SELECT i.description, i.amount, i.invoice_id, v.created_at, v.total FROM invoice_items i JOIN invoices v ON v.id = i.invoice_id WHERE v.booking_id = $1 AND v.status <> 'VOID' AND i.type = 'ROOM' ORDER BY i.id;

-- name: UserName :one
SELECT full_name FROM users WHERE id = $1;

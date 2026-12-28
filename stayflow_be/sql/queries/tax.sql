-- name: GetTaxProfile :one
SELECT * FROM tax_profile WHERE id = 1;

-- name: SaveTaxProfile :execrows
UPDATE tax_profile SET address = @address, ward_code = @ward_code, ward_name = @ward_name, province_code = @province_code, province_name = @province_name,
  office_code = @office_code, office_name = @office_name, place_code = @place_code, place_name = @place_name, start_date = @start_date, long_term_as = @long_term_as, version = version + 1
WHERE id = 1 AND version = @version;

-- name: ListTaxForms :many
SELECT * FROM tax_forms WHERE year = $1;

-- name: InsertTaxForm :execrows
INSERT INTO tax_forms (year, period, lodging, goods, platform_self, platform_paid, rental, withheld_vat, withheld_pit, amend, note)
VALUES (@year, @period, @lodging, @goods, @platform_self, @platform_paid, @rental, @withheld_vat, @withheld_pit, @amend, @note) ON CONFLICT DO NOTHING;

-- name: UpdateTaxForm :execrows
UPDATE tax_forms SET lodging = @lodging, goods = @goods, platform_self = @platform_self, platform_paid = @platform_paid, rental = @rental,
  withheld_vat = @withheld_vat, withheld_pit = @withheld_pit, amend = @amend, note = @note, version = version + 1, updated_at = now()
WHERE year = @year AND period = @period AND version = @version;

-- name: TaxStays :many
-- Khach theo dem da tra phong, va moi dat phong bi huy ma van con giu tien.
SELECT b.id, b.code, b.type, b.status, b.source, r.room_number, g.full_name AS guest_name, x.date::date AS date,
  COALESCE((SELECT sum(i.total) FROM invoices i WHERE i.booking_id = b.id AND i.status <> 'VOID'), 0)::bigint AS total,
  COALESCE((SELECT sum(it.amount + CASE i.tax_mode WHEN 'ADDED' THEN round((it.amount * it.tax_rate / 100)::numeric) ELSE 0 END)
            FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id WHERE i.booking_id = b.id AND i.status <> 'VOID' AND it.goods), 0)::bigint AS goods,
  COALESCE((SELECT sum(CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END) FROM payments p WHERE p.booking_id = b.id AND p.voided_at IS NULL), 0)::bigint AS paid,
  COALESCE((SELECT sum(CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END) FROM payments p WHERE p.booking_id = b.id AND p.voided_at IS NULL AND p.method = 'OTA'), 0)::bigint AS paid_ota
FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
CROSS JOIN LATERAL (SELECT CASE WHEN b.status = 'CHECKED_OUT' THEN COALESCE((b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, b.check_out)
  ELSE COALESCE(b.cancelled_on, (b.updated_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) END AS date) x
WHERE ((b.type = 'SHORT_TERM' AND b.status = 'CHECKED_OUT') OR b.status IN ('CANCELLED','NO_SHOW')) AND x.date >= @from_date::date AND x.date < @to_date::date
ORDER BY x.date, b.id;

-- name: TaxRentItems :many
-- Tung dong tren phieu cua khach thue thang. Phieu sau co the chua tien phong cua thang truoc nen lay het tu ngay dau ky.
SELECT i.id AS invoice_id, i.number, i.period_end, b.id AS booking_id, b.code, b.type, b.check_in, r.room_number, g.full_name AS guest_name, it.type AS item_type, it.description, it.goods,
  (it.amount + CASE i.tax_mode WHEN 'ADDED' THEN round((it.amount * it.tax_rate / 100)::numeric) ELSE 0 END)::bigint AS amount
FROM invoices i JOIN invoice_items it ON it.invoice_id = i.id JOIN bookings b ON b.id = i.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE b.type = 'LONG_TERM' AND i.status <> 'VOID' AND i.period_end > @from_date::date ORDER BY i.id, it.id;

-- name: TaxKeptDeposits :many
SELECT d.date, d.amount, b.id AS booking_id, b.code, b.type, r.room_number, g.full_name AS guest_name
FROM deposit_entries d JOIN bookings b ON b.id = d.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE d.type = 'FORFEITED' AND d.voided_at IS NULL AND d.date >= @from_date::date AND d.date < @to_date::date ORDER BY d.date, d.id;

-- name: TaxLateStays :many
SELECT b.id, r.room_number, g.full_name AS guest_name FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE b.type = 'SHORT_TERM' AND b.status IN ('CONFIRMED','CHECKED_IN') AND b.check_out >= @from_date::date AND b.check_out < @to_date::date ORDER BY b.check_out, b.id;

-- name: TaxLongStays :many
SELECT b.id, b.check_in, (CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, COALESCE((b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, b.check_out)) ELSE b.check_out END)::date AS leave_on, r.room_number, g.full_name AS guest_name
FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE b.type = 'LONG_TERM' AND b.status IN ('CHECKED_IN','CHECKED_OUT') AND b.check_in < @to_date::date AND b.check_out > @from_date::date ORDER BY r.floor, r.position, b.id;

-- name: TaxCosts :one
SELECT COALESCE(sum(amount), 0)::bigint FROM expenses WHERE date >= @from_date::date AND date < @to_date::date AND category <> 'TAX';

-- name: ElectricItems :many
-- Tien dien da len phieu cua khach, de so voi hoa don ca toa.
SELECT it.description, it.quantity, (it.amount + CASE i.tax_mode WHEN 'ADDED' THEN round((it.amount * it.tax_rate / 100)::numeric) ELSE 0 END)::bigint AS amount
FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id WHERE it.type = 'ELECTRIC' AND i.status <> 'VOID';

-- name: LatestUtilityBill :one
SELECT * FROM utility_bills WHERE type = $1 ORDER BY month DESC LIMIT 1;

-- name: LockSettings :one
SELECT * FROM settings WHERE id = 1 FOR UPDATE;

-- name: SetElectricPrice :exec
UPDATE settings SET electric_unit_price = $1, version = version + 1, updated_at = now() WHERE id = 1;

-- name: GetReading :one
SELECT * FROM meter_readings WHERE id = $1 FOR UPDATE;

-- name: SetElectricPhoto :exec
UPDATE meter_readings SET electric_photo = $2 WHERE id = $1;

-- name: SetWaterPhoto :exec
UPDATE meter_readings SET water_photo = $2 WHERE id = $1;

-- name: InsertReading :one
INSERT INTO meter_readings (room_id, booking_id, read_date, kind, electric, water) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *;

-- name: ListReadings :many
SELECT * FROM meter_readings WHERE booking_id = $1 ORDER BY id;

-- name: LastBilledReading :one
SELECT COALESCE(max(last_reading_id), 0)::bigint FROM invoices WHERE booking_id = $1 AND status <> 'VOID';

-- name: CreateInvoice :one
INSERT INTO invoices (number, booking_id, kind, title, period_start, period_end, total, due_date, last_reading_id, notes, tax_mode)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE((SELECT value FROM config_values WHERE key = 'tax.mode'), 'NONE')) RETURNING *;

-- name: AddInvoiceItem :exec
INSERT INTO invoice_items (invoice_id, type, description, quantity, unit_price, amount, old_reading, new_reading, goods, tax_rate)
VALUES (@invoice_id, @type, @description, @quantity, @unit_price, @amount, @old_reading, @new_reading, @goods,
  CASE WHEN @no_tax::boolean THEN 0 ELSE COALESCE((SELECT value::double precision FROM config_values WHERE key = 'tax.rate.' || CASE WHEN @type::text = 'DISCOUNT' THEN 'ROOM' ELSE @type::text END), 0) END);

-- name: DeleteRoomItems :many
DELETE FROM invoice_items WHERE invoice_id = $1 AND type = 'ROOM' RETURNING tax_rate;

-- name: KeepRoomTax :exec
UPDATE invoice_items SET tax_rate = $2 WHERE invoice_id = $1 AND type = 'ROOM';

-- name: MoveStayPeriod :exec
UPDATE invoices SET period_start = @check_in, due_date = @check_in, period_end = @check_out WHERE id = @id;

-- name: SetStayPeriod :exec
UPDATE invoices SET period_end = $2 WHERE id = $1;

-- name: RefreshInvoice :one
WITH x AS (
  SELECT COALESCE(sum(it.amount), 0)::bigint AS items,
         COALESCE(sum(CASE i.tax_mode WHEN 'ADDED' THEN round((it.amount * it.tax_rate / 100)::numeric) WHEN 'INCLUDED' THEN round((it.amount * it.tax_rate / (100 + it.tax_rate))::numeric) ELSE 0 END), 0)::bigint AS tax,
         COALESCE(bool_or(i.tax_mode = 'ADDED'), false) AS added
  FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id WHERE it.invoice_id = @id
), t AS (
  SELECT (SELECT x.items + CASE WHEN x.added THEN x.tax ELSE 0 END FROM x)::bigint AS total, (SELECT x.tax FROM x)::bigint AS tax,
         COALESCE((SELECT sum(CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END) FROM payments p
                   WHERE p.invoice_id = @id AND p.voided_at IS NULL), 0)::bigint AS paid)
UPDATE invoices SET total = t.total, tax_total = t.tax, paid = t.paid, updated_at = now(),
  status = CASE WHEN invoices.status = 'VOID' THEN 'VOID' WHEN t.paid >= t.total THEN 'PAID' WHEN t.paid > 0 THEN 'PARTIAL' ELSE 'UNPAID' END
FROM t WHERE invoices.id = @id RETURNING invoices.*;

-- name: LockInvoice :one
SELECT * FROM invoices WHERE id = $1 FOR UPDATE;

-- name: GetInvoice :one
SELECT i.*, b.code AS booking_code, b.type AS booking_type, r.room_number, g.full_name AS guest_name
FROM invoices i JOIN bookings b ON b.id = i.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id WHERE i.id = $1;

-- name: ListInvoiceItems :many
SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY id;

-- name: ListInvoicesOfBooking :many
SELECT * FROM invoices WHERE booking_id = $1 ORDER BY id;

-- name: ListInvoices :many
SELECT i.*, b.code AS booking_code, b.type AS booking_type, r.room_number, g.full_name AS guest_name, count(*) OVER () AS total_count
FROM invoices i JOIN bookings b ON b.id = i.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE (@status::text = '' OR i.status = @status::text OR (@status::text = 'OPEN' AND i.status IN ('UNPAID','PARTIAL'))
    OR (@status::text = 'OVERDUE' AND i.status IN ('UNPAID','PARTIAL') AND i.due_date < @today::date))
  AND strpos(fold_text(concat_ws(' ', i.number, g.full_name, r.room_number, b.code)), fold_text(@search::text)) > 0
  AND i.created_at >= @from_at::timestamptz AND i.created_at < @to_at::timestamptz
ORDER BY i.id DESC LIMIT @lim OFFSET @off;

-- name: VoidInvoice :exec
UPDATE invoices SET status = 'VOID', void_reason = $2, updated_at = now() WHERE id = $1;

-- name: CreatePayment :one
INSERT INTO payments (booking_id, invoice_id, direction, amount, method, paid_date, received_by, notes)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id;

-- name: LockPayment :one
SELECT * FROM payments WHERE id = $1 FOR UPDATE;

-- name: VoidPayment :exec
UPDATE payments SET voided_at = now(), void_reason = $2 WHERE id = $1;

-- name: VoidDepositOfPayment :exec
UPDATE deposit_entries SET voided_at = now() WHERE payment_id = $1;

-- name: ListPayments :many
SELECT p.*, i.number AS invoice_number, COALESCE(u.full_name, '')::text AS received_by_name
FROM payments p JOIN invoices i ON i.id = p.invoice_id LEFT JOIN users u ON u.id = p.received_by
WHERE p.booking_id = $1 ORDER BY p.id;

-- name: AddDeposit :one
INSERT INTO deposit_entries (booking_id, type, amount, date, method, payment_id, notes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id;

-- name: ListDeposits :many
SELECT * FROM deposit_entries WHERE booking_id = $1 ORDER BY id;

-- name: DepositHeld :one
SELECT COALESCE(sum(CASE type WHEN 'RECEIVED' THEN amount ELSE -amount END), 0)::bigint FROM deposit_entries
WHERE voided_at IS NULL AND (@booking_id::bigint = 0 OR booking_id = @booking_id::bigint);

-- name: LongTermInMonth :many
SELECT b.*, r.room_number, g.full_name AS guest_name FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE b.type = 'LONG_TERM' AND b.status = 'CHECKED_IN' AND b.check_in < @month_end AND b.check_out > @month_start ORDER BY r.floor, r.position;

-- name: ListExpenses :many
SELECT e.*, r.room_number, count(*) OVER () AS total_count FROM expenses e LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN lookups l ON l.kind = 'EXPENSE' AND l.code = e.category
WHERE e.date >= @from_date AND e.date < @to_date AND (@category::text = '' OR e.category = @category::text)
  AND strpos(fold_text(concat_ws(' ', e.description, r.room_number, l.name_vi)), fold_text(@search::text)) > 0 ORDER BY e.date DESC, e.id DESC LIMIT @lim OFFSET @off;

-- name: ExpenseTotals :many
SELECT e.category, sum(e.amount)::bigint AS amount FROM expenses e LEFT JOIN rooms r ON r.id = e.room_id LEFT JOIN lookups l ON l.kind = 'EXPENSE' AND l.code = e.category
WHERE e.date >= @from_date AND e.date < @to_date AND (@category::text = '' OR e.category = @category::text)
  AND strpos(fold_text(concat_ws(' ', e.description, r.room_number, l.name_vi)), fold_text(@search::text)) > 0 GROUP BY 1 ORDER BY 2 DESC;

-- name: CreateExpense :one
INSERT INTO expenses (date, category, amount, room_id, maintenance_id, description) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id;

-- name: DeleteExpense :one
DELETE FROM expenses WHERE id = $1 RETURNING amount, description;

-- name: ListMaintenances :many
SELECT m.*, COALESCE(r.room_number, '')::text AS room_number, COALESCE((SELECT sum(e.amount) FROM expenses e WHERE e.maintenance_id = m.id), 0)::bigint AS cost, count(*) OVER () AS total_count,
  COALESCE(x.kind, '')::text AS issue_kind, COALESCE(x.booking_id, 0)::bigint AS booking_id
FROM maintenances m LEFT JOIN rooms r ON r.id = m.room_id
LEFT JOIN (SELECT i.maintenance_id, i.kind, a.booking_id FROM asset_issues i JOIN booking_assets a ON a.id = i.booking_asset_id) x ON x.maintenance_id = m.id
WHERE (@status::text = '' OR m.status = @status::text) AND strpos(fold_text(concat_ws(' ', m.equipment, m.description, COALESCE(r.room_number, 'khu vuc chung'))), fold_text(@search::text)) > 0
ORDER BY m.status DESC, CASE WHEN m.status = 'DONE' THEN m.performed_date END DESC, m.due_date NULLS LAST, m.id DESC LIMIT @lim OFFSET @off;

-- name: CreateMaintenance :one
INSERT INTO maintenances (room_id, equipment, description, due_date, interval_days) VALUES ($1, $2, $3, $4, $5) RETURNING id;

-- name: LockMaintenance :one
SELECT * FROM maintenances WHERE id = $1 FOR UPDATE;

-- name: FinishMaintenance :exec
UPDATE maintenances SET status = 'DONE', performed_date = $2, updated_at = now() WHERE id = $1;

-- name: RevenueByMonth :many
SELECT date_trunc('month', x.d)::date AS month, x.type::text AS type, sum(x.amount)::bigint AS amount FROM (
  SELECT p.paid_date AS d, b.type, CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END AS amount
    FROM payments p JOIN bookings b ON b.id = p.booking_id WHERE p.voided_at IS NULL
  UNION ALL
  SELECT d.date, b.type, d.amount FROM deposit_entries d JOIN bookings b ON b.id = d.booking_id WHERE d.type = 'FORFEITED' AND d.voided_at IS NULL
) x WHERE x.d >= @from_date::date AND x.d < @to_date::date GROUP BY 1, 2 ORDER BY 1;

-- name: ExpensesByMonth :many
SELECT date_trunc('month', date)::date AS month, category, sum(amount)::bigint AS amount FROM expenses
WHERE date >= @from_date AND date < @to_date GROUP BY 1, 2 ORDER BY 1;

-- name: OccupiedNights :one
SELECT COALESCE(sum(LEAST(CASE WHEN status = 'CHECKED_OUT' THEN LEAST(check_out, (actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE check_out END, @to_date::date)
  - GREATEST(check_in, @from_date::date)), 0)::bigint
FROM bookings WHERE status IN ('CHECKED_IN','CHECKED_OUT') AND check_in < @to_date::date
  AND CASE WHEN status = 'CHECKED_OUT' THEN LEAST(check_out, (actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE check_out END > @from_date::date;

-- name: BlockedNights :one
SELECT COALESCE(sum(LEAST(end_date, @to_date::date) - GREATEST(start_date, @from_date::date)), 0)::bigint
FROM room_blocks WHERE start_date < @to_date::date AND end_date > @from_date::date;

-- name: Receivables :one
SELECT COALESCE(sum(total - paid), 0)::bigint AS amount, count(*) AS invoices,
  count(*) FILTER (WHERE due_date < @today::date) AS overdue FROM invoices WHERE status IN ('UNPAID','PARTIAL');

-- name: UpcomingBookings :many
SELECT b.id, b.code, b.type, b.status, b.check_in, b.check_out, r.room_number, g.full_name AS guest_name
FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
WHERE (b.status = 'CONFIRMED' AND b.check_in <= @soon::date) OR (b.status = 'CHECKED_IN' AND b.check_out <= @soon::date)
  OR (b.status = 'CHECKED_IN' AND b.type = 'LONG_TERM' AND b.check_out <= @horizon::date) ORDER BY CASE b.status WHEN 'CONFIRMED' THEN b.check_in ELSE b.check_out END;

-- name: PublicRoomTypes :many
SELECT room_type, count(*) AS room_count, min(area_m2)::int AS min_area, max(area_m2)::int AS max_area, max(max_guests)::int AS max_guests,
  min(daily_price)::bigint AS from_daily, min(monthly_price)::bigint AS from_monthly
FROM rooms GROUP BY room_type ORDER BY min(monthly_price);

-- name: RevenueByRoom :many
SELECT r.id, r.room_number, r.room_type, b.source, b.type, sum(x.amount)::bigint AS amount FROM (
  SELECT p.booking_id, p.paid_date AS d, CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END AS amount FROM payments p WHERE p.voided_at IS NULL
  UNION ALL SELECT de.booking_id, de.date, de.amount FROM deposit_entries de WHERE de.type = 'FORFEITED' AND de.voided_at IS NULL
) x JOIN bookings b ON b.id = x.booking_id JOIN rooms r ON r.id = b.room_id
WHERE x.d >= @from_date::date AND x.d < @to_date::date GROUP BY 1, 2, 3, 4, 5 ORDER BY r.room_number;

-- name: NightsByRoom :many
SELECT r.id, r.room_number, r.room_type, COALESCE(sum(LEAST(CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, (b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE b.check_out END, @to_date::date)
  - GREATEST(b.check_in, @from_date::date)) FILTER (WHERE b.id IS NOT NULL), 0)::bigint AS nights
FROM rooms r LEFT JOIN bookings b ON b.room_id = r.id AND b.status IN ('CHECKED_IN','CHECKED_OUT') AND b.check_in < @to_date::date
  AND CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, (b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE b.check_out END > @from_date::date
GROUP BY r.id ORDER BY r.floor, r.position;

-- name: ListProducts :many
SELECT p.*, COALESCE((SELECT sum(m.quantity) FROM stock_movements m WHERE m.product_id = p.id), 0)::bigint AS stock,
  li.created_at AS last_in_at, li.quantity AS last_in_quantity
FROM products p LEFT JOIN stock_movements li ON li.id = (SELECT max(m.id) FROM stock_movements m WHERE m.product_id = p.id AND m.type = 'IN')
ORDER BY p.is_active DESC, p.name;

-- name: LockProduct :one
SELECT * FROM products WHERE id = $1 FOR UPDATE;

-- name: StockOf :one
SELECT COALESCE(sum(quantity), 0)::bigint FROM stock_movements WHERE product_id = $1;

-- name: CreateProduct :one
INSERT INTO products (name, unit, sale_price, min_stock) VALUES ($1, $2, $3, $4) RETURNING id;

-- name: UpdateProduct :execrows
UPDATE products SET name = @name, unit = @unit, sale_price = @sale_price, min_stock = @min_stock, is_active = @is_active, version = version + 1
WHERE id = @id AND version = @version;

-- name: AddStockMovement :exec
INSERT INTO stock_movements (product_id, type, quantity, unit_cost, booking_id, user_id, notes) VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: ListStockMovements :many
SELECT m.*, p.name AS product_name, p.unit, COALESCE(u.full_name, '')::text AS user_name, b.code AS booking_code, count(*) OVER () AS total_count
FROM (SELECT s.*, sum(s.quantity) OVER (PARTITION BY s.product_id ORDER BY s.id)::bigint AS balance FROM stock_movements s) m JOIN products p ON p.id = m.product_id LEFT JOIN users u ON u.id = m.user_id LEFT JOIN bookings b ON b.id = m.booking_id
WHERE (@product_id::bigint = 0 OR m.product_id = @product_id::bigint) AND (@type::text = '' OR m.type = @type::text)
  AND (m.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN @from_date::date AND @to_date::date
  AND strpos(fold_text(concat_ws(' ', p.name, m.notes, b.code, u.full_name)), fold_text(@search::text)) > 0
ORDER BY m.id DESC LIMIT @lim OFFSET @off;

-- name: StockSummary :many
SELECT p.id, p.name, p.unit,
  COALESCE(sum(m.quantity) FILTER (WHERE m.d < @from_date::date), 0)::bigint AS opening,
  COALESCE(sum(m.quantity) FILTER (WHERE m.d >= @from_date::date AND m.type = 'IN'), 0)::bigint AS stock_in,
  COALESCE(-sum(m.quantity) FILTER (WHERE m.d >= @from_date::date AND m.type = 'SALE'), 0)::bigint AS sold,
  COALESCE(-sum(m.quantity) FILTER (WHERE m.d >= @from_date::date AND m.type = 'OUT'), 0)::bigint AS used,
  COALESCE(sum(m.quantity) FILTER (WHERE m.d >= @from_date::date AND m.type = 'ADJUST'), 0)::bigint AS adjusted,
  COALESCE(sum(m.quantity), 0)::bigint AS closing,
  COALESCE(sum(m.quantity * m.unit_cost) FILTER (WHERE m.d >= @from_date::date AND m.type = 'IN'), 0)::bigint AS cost
FROM products p JOIN (SELECT s.*, (s.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS d FROM stock_movements s) m ON m.product_id = p.id AND m.d <= @to_date::date
WHERE @product_id::bigint = 0 OR p.id = @product_id::bigint GROUP BY p.id ORDER BY p.name;

-- name: AddCharge :one
INSERT INTO booking_charges (booking_id, type, description, quantity, unit_price, goods) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *;

-- name: PendingCharges :many
SELECT * FROM booking_charges WHERE booking_id = $1 AND invoice_id IS NULL ORDER BY id;

-- name: BillCharge :exec
UPDATE booking_charges SET invoice_id = $2 WHERE id = $1;

-- name: ReleaseCharges :exec
UPDATE booking_charges SET invoice_id = NULL WHERE invoice_id = $1;

-- name: ExportInvoiceItems :many
SELECT it.* FROM invoice_items it WHERE it.invoice_id = ANY(@invoice_ids::bigint[]) ORDER BY it.invoice_id DESC, it.id LIMIT @lim;

-- name: MonthlyUtilities :many
SELECT i.id, i.number, i.kind, i.status, i.total, b.code, r.room_number, g.full_name AS guest_name,
  it.type, it.quantity, it.unit_price, it.amount, it.old_reading, it.new_reading
FROM invoices i JOIN bookings b ON b.id = i.booking_id JOIN rooms r ON r.id = b.room_id JOIN guests g ON g.id = b.primary_guest_id
LEFT JOIN invoice_items it ON it.invoice_id = i.id AND it.type IN ('ELECTRIC','WATER')
WHERE b.type = 'LONG_TERM' AND i.kind IN ('MONTHLY','FINAL') AND i.status <> 'VOID' AND i.period_start = @month::date
ORDER BY r.floor, r.position, i.id, it.id;

-- name: InvoiceGuest :one
SELECT g.id, g.email, g.nationality, COALESCE((SELECT r.lang FROM booking_requests r WHERE r.booking_id = b.id ORDER BY r.id DESC LIMIT 1), '')::text AS asked_lang FROM invoices i JOIN bookings b ON b.id = i.booking_id JOIN guests g ON g.id = b.primary_guest_id WHERE i.id = $1;

-- name: MarkInvoiceEmailed :exec
UPDATE invoices SET emailed_at = now() WHERE id = $1;

-- name: SetGuestEmail :exec
UPDATE guests SET email = $2, version = version + 1, updated_at = now() WHERE id = $1;

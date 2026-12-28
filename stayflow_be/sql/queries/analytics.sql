-- name: StaysBetween :many
SELECT b.type, GREATEST(b.check_in, @from_date::date)::date AS first, LEAST(CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, (b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE b.check_out END, @to_date::date)::date AS last
FROM bookings b WHERE b.status IN ('CHECKED_IN','CHECKED_OUT') AND b.check_in < @to_date::date AND CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, (b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE b.check_out END > @from_date::date;

-- name: NightPrices :one
SELECT COALESCE(sum(n.price), 0)::bigint FROM booking_nights n JOIN bookings b ON b.id = n.booking_id
WHERE b.status IN ('CHECKED_IN','CHECKED_OUT') AND n.date >= @from_date::date AND n.date < @to_date::date AND n.date >= b.check_in AND n.date < CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, (b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE b.check_out END;

-- name: BookingsMade :many
SELECT source, count(*) AS made, count(*) FILTER (WHERE status = 'CANCELLED') AS cancelled, count(*) FILTER (WHERE status = 'NO_SHOW') AS no_show,
  COALESCE(sum(GREATEST(check_in - (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 0)), 0)::bigint AS lead_days
FROM bookings WHERE created_at >= @from_at::timestamptz AND created_at < @to_at::timestamptz GROUP BY 1 ORDER BY 2 DESC, 1;

-- name: StayLengths :many
SELECT type, count(*) AS stays, sum(CASE WHEN status = 'CHECKED_OUT' THEN GREATEST(LEAST(check_out, (actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) - check_in, 1) ELSE check_out - check_in END)::bigint AS nights
FROM bookings WHERE status IN ('CHECKED_IN','CHECKED_OUT') AND check_in >= @from_date::date AND check_in < @to_date::date GROUP BY 1;

-- name: GuestOrigins :many
WITH s AS (SELECT g.nationality, bg.arrived_at, b.check_in, CASE WHEN b.status = 'CHECKED_OUT' THEN LEAST(b.check_out, (b.actual_check_out_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) ELSE b.check_out END AS out_date
  FROM booking_guests bg JOIN bookings b ON b.id = bg.booking_id JOIN guests g ON g.id = bg.guest_id
  WHERE bg.arrived_at IS NOT NULL AND b.status IN ('CHECKED_IN','CHECKED_OUT') AND b.check_in < @to_date::date)
SELECT nationality, count(*) FILTER (WHERE arrived_at >= @from_at::timestamptz AND arrived_at < @to_at::timestamptz) AS arrivals,
  COALESCE(sum(GREATEST(LEAST(out_date, @to_date::date) - GREATEST(check_in, @from_date::date), 0)), 0)::bigint AS nights
FROM s WHERE out_date > @from_date::date OR (arrived_at >= @from_at::timestamptz AND arrived_at < @to_at::timestamptz) GROUP BY 1 ORDER BY 2 DESC, 3 DESC, 1;

-- name: InvoicedByItem :many
SELECT it.type, sum(it.amount)::bigint AS amount FROM invoice_items it JOIN invoices i ON i.id = it.invoice_id
WHERE i.status <> 'VOID' AND i.created_at >= @from_at::timestamptz AND i.created_at < @to_at::timestamptz GROUP BY 1 ORDER BY 2 DESC;

-- name: DebtByAge :one
SELECT COALESCE(sum(total - paid) FILTER (WHERE due_date >= @today::date), 0)::bigint AS not_due,
  COALESCE(sum(total - paid) FILTER (WHERE due_date < @today::date AND due_date >= @days30::date), 0)::bigint AS late30,
  COALESCE(sum(total - paid) FILTER (WHERE due_date < @days30::date AND due_date >= @days60::date), 0)::bigint AS late60,
  COALESCE(sum(total - paid) FILTER (WHERE due_date < @days60::date), 0)::bigint AS older
FROM invoices WHERE status IN ('UNPAID','PARTIAL');

-- name: RevenueEntries :many
SELECT x.date::date AS date, x.number::text AS number, x.kind::text AS kind, x.method::text AS method, x.amount::bigint AS amount, b.id AS booking_id, b.type, b.source, r.room_number FROM (
  SELECT p.booking_id, p.paid_date AS date, i.number, p.direction AS kind, p.method, CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END AS amount, p.id
    FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.voided_at IS NULL
  UNION ALL
  SELECT d.booking_id, d.date, k.code, d.type, d.method, d.amount, d.id FROM deposit_entries d JOIN bookings k ON k.id = d.booking_id WHERE d.type = 'FORFEITED' AND d.voided_at IS NULL
) x JOIN bookings b ON b.id = x.booking_id JOIN rooms r ON r.id = b.room_id
WHERE x.date >= @from_date::date AND x.date < @to_date::date ORDER BY x.date, x.id;

-- name: ListCashEntries :many
SELECT c.id, c.date, c.kind, c.number, c.method, c.category, c.description, c.amount::bigint AS amount, c.booking_type, COALESCE(c.booking_id, 0)::bigint AS booking_id, COALESCE(r.room_number, '')::text AS room, count(*) OVER () AS total_count
FROM cash_entries c LEFT JOIN rooms r ON r.id = c.room_id LEFT JOIN lookups l ON l.kind = 'EXPENSE' AND l.code = c.category
WHERE c.date >= @from_date::date AND c.date < @to_date::date AND (@flow::text = '' OR (c.kind = 'EXPENSE') = (@flow::text = 'OUT')) AND (@method::text = '' OR c.method = @method::text)
  AND strpos(fold_text(concat_ws(' ', c.number, c.description, r.room_number, l.name_vi)), fold_text(@search::text)) > 0
ORDER BY c.date DESC, c.part, c.id DESC LIMIT @lim OFFSET @off;

-- name: CashTotals :one
SELECT COALESCE(sum(c.amount) FILTER (WHERE c.kind <> 'EXPENSE'), 0)::bigint AS money_in, COALESCE(-sum(c.amount) FILTER (WHERE c.kind = 'EXPENSE'), 0)::bigint AS money_out
FROM cash_entries c LEFT JOIN rooms r ON r.id = c.room_id LEFT JOIN lookups l ON l.kind = 'EXPENSE' AND l.code = c.category
WHERE c.date >= @from_date::date AND c.date < @to_date::date AND (@method::text = '' OR c.method = @method::text)
  AND strpos(fold_text(concat_ws(' ', c.number, c.description, r.room_number, l.name_vi)), fold_text(@search::text)) > 0;

-- name: BookedStays :many
SELECT type, check_in, check_out FROM bookings WHERE status IN ('CONFIRMED','CHECKED_IN') AND check_in < @to_date::date AND check_out > @from_date::date;

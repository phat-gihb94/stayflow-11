-- +goose Up
-- Tìm không phân biệt hoa thường, có dấu hay không dấu.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE FUNCTION fold_text(v text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS 'SELECT lower(public.unaccent(''public.unaccent'', v))';
-- Hai bảng dài nhất có chữ tiếng Việt: đánh chỉ mục trên chữ đã bỏ dấu. Không thêm cột slug, vì cột đó phải giữ khớp tay và làm hỏng bản sao lưu cũ.
CREATE INDEX guests_search_idx ON guests USING gin (fold_text(full_name) gin_trgm_ops);
CREATE INDEX audit_logs_search_idx ON audit_logs USING gin (fold_text(summary) gin_trgm_ops);

-- Sổ thu chi: mọi khoản tiền vào, hoàn, cọc giữ lại và tiền chi. Khoản hoàn và khoản chi là số âm.
CREATE VIEW cash_entries AS
SELECT 1 AS part, p.id, p.paid_date AS date, p.direction::text AS kind, i.number::text AS number, p.method::text AS method, ''::text AS category, ''::text AS description,
  CASE p.direction WHEN 'IN' THEN p.amount ELSE -p.amount END AS amount, p.booking_id, b.type::text AS booking_type, b.room_id
FROM payments p JOIN invoices i ON i.id = p.invoice_id JOIN bookings b ON b.id = p.booking_id WHERE p.voided_at IS NULL
UNION ALL
SELECT 2, d.id, d.date, d.type::text, b.code::text, d.method::text, '', '', d.amount, d.booking_id, b.type::text, b.room_id
FROM deposit_entries d JOIN bookings b ON b.id = d.booking_id WHERE d.type = 'FORFEITED' AND d.voided_at IS NULL
UNION ALL
SELECT 3, e.id, e.date, 'EXPENSE', '', '', e.category::text, e.description::text, -e.amount, NULL, '', e.room_id FROM expenses e;

CREATE INDEX IF NOT EXISTS expenses_date_idx ON expenses (date);

-- +goose Down
DROP VIEW cash_entries;
DROP INDEX guests_search_idx, audit_logs_search_idx;
DROP FUNCTION fold_text(text);

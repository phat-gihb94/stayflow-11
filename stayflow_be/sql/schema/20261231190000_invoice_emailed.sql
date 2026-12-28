-- +goose Up
-- Lần gần nhất hóa đơn được gửi qua email cho khách. Không lưu địa chỉ đã gửi.
ALTER TABLE invoices ADD COLUMN emailed_at TIMESTAMPTZ;

-- +goose Down
ALTER TABLE invoices DROP COLUMN emailed_at;

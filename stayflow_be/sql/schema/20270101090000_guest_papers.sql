-- +goose Up
-- Các mục hợp đồng thuê cần mà hồ sơ khách chưa có: giấy tờ cấp ngày nào, ở đâu, tới khi nào, và địa chỉ thường trú.
ALTER TABLE guests
  ADD COLUMN id_issued_on      DATE,
  ADD COLUMN id_issued_by      TEXT NOT NULL DEFAULT '',
  ADD COLUMN id_expiry         DATE,
  ADD COLUMN permanent_address TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE guests DROP COLUMN id_issued_on, DROP COLUMN id_issued_by, DROP COLUMN id_expiry, DROP COLUMN permanent_address;

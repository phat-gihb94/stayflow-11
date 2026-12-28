-- +goose Up
-- Ảnh đồng hồ của từng lần ghi chỉ số. File thuộc về đặt phòng, xóa file thì lần ghi vẫn còn.
ALTER TABLE files DROP CONSTRAINT files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('ID_FRONT','ID_BACK','CONTRACT','ADDENDUM','METER','ROOM','ROOM_SMALL','SITE','SITE_SMALL','POST','POST_SMALL'));
ALTER TABLE meter_readings ADD COLUMN electric_photo UUID REFERENCES files(id) ON DELETE SET NULL, ADD COLUMN water_photo UUID REFERENCES files(id) ON DELETE SET NULL;

-- Hàng bán từ kho có tỷ lệ thuế khác với dịch vụ, nên khoản bán hàng phải nhận ra được.
ALTER TABLE booking_charges ADD COLUMN goods BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE invoice_items ADD COLUMN goods BOOLEAN NOT NULL DEFAULT false;
UPDATE booking_charges c SET goods = true WHERE c.type = 'EXTRA'
  AND EXISTS (SELECT 1 FROM stock_movements m JOIN products p ON p.id = m.product_id WHERE m.booking_id = c.booking_id AND m.type = 'SALE' AND p.name = c.description);
UPDATE invoice_items i SET goods = true WHERE i.type = 'EXTRA'
  AND EXISTS (SELECT 1 FROM booking_charges c WHERE c.invoice_id = i.invoice_id AND c.goods AND c.description = i.description);

-- Ngày hủy: tiền giữ lại khi hủy là doanh thu của ngày đó.
ALTER TABLE bookings ADD COLUMN cancelled_on DATE;
UPDATE bookings b SET cancelled_on = COALESCE(
  (SELECT max(a.created_at) FROM audit_logs a WHERE a.entity = 'bookings' AND a.entity_id = b.id::text AND a.action IN ('CANCELLED','NO_SHOW')), b.updated_at) AT TIME ZONE 'Asia/Ho_Chi_Minh'
WHERE b.status IN ('CANCELLED','NO_SHOW');

-- Phần đầu tờ khai 01/TKN-CNKD. Tên và mã số thuế nằm ở config_values để chỉ có một chỗ.
CREATE TABLE tax_profile (
  id            INT  PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  address       TEXT NOT NULL DEFAULT '',
  ward_code     TEXT NOT NULL DEFAULT '',
  ward_name     TEXT NOT NULL DEFAULT '',
  province_code TEXT NOT NULL DEFAULT '',
  province_name TEXT NOT NULL DEFAULT '',
  office_code   TEXT NOT NULL DEFAULT '',
  office_name   TEXT NOT NULL DEFAULT '',
  place_code    TEXT NOT NULL DEFAULT '00001',
  place_name    TEXT NOT NULL DEFAULT '',
  start_date    DATE,
  long_term_as  TEXT NOT NULL DEFAULT 'IN_FORM' CHECK (long_term_as IN ('SEPARATE','IN_FORM','LODGING')),
  version       INT  NOT NULL DEFAULT 1
);
INSERT INTO tax_profile DEFAULT VALUES;

-- Số sửa tay trên từng tờ khai. NULL là dùng số app tính.
CREATE TABLE tax_forms (
  year          INT    NOT NULL CHECK (year BETWEEN 2026 AND 2099),
  period        TEXT   NOT NULL CHECK (period IN ('Y','H1','H2')),
  lodging       BIGINT CHECK (lodging >= 0),
  goods         BIGINT CHECK (goods >= 0),
  platform_self BIGINT CHECK (platform_self >= 0),
  platform_paid BIGINT CHECK (platform_paid >= 0),
  rental        BIGINT CHECK (rental >= 0),
  withheld_vat  BIGINT NOT NULL DEFAULT 0 CHECK (withheld_vat >= 0),
  withheld_pit  BIGINT NOT NULL DEFAULT 0 CHECK (withheld_pit >= 0),
  amend         INT    NOT NULL DEFAULT 0 CHECK (amend BETWEEN 0 AND 99),
  note          TEXT   NOT NULL DEFAULT '',
  version       INT    NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (year, period)
);

UPDATE config_values SET effect = 'Đầu trang các sổ S1a-HKD, S2a-HKD và tờ khai thuế.' WHERE key IN ('tax.owner_name', 'tax.code');
UPDATE config_values SET description = 'Mức doanh thu mỗi năm phải bắt đầu nộp thuế. Hỏi cơ quan thuế mức đang áp dụng.', effect = 'Cảnh báo ở Tổng quan, thanh theo dõi trong màn Báo cáo và phần tính của tờ khai thuế.' WHERE key = 'tax.year_threshold';
INSERT INTO config_values (position, key, group_name, name, description, effect, type, value, default_value, choices, min_value, max_value) VALUES
(96, 'tax.ledger.goods.vat', 'Sổ thuế', 'Bán hàng từ kho: thuế GTGT (% doanh thu)', 'Hỏi cơ quan thuế trước khi điền.', 'Sổ S2a-HKD xuất từ lúc này. Không đổi hóa đơn của khách.', 'NUMBER', '0', '0', '', 0, 100),
(96, 'tax.ledger.goods.pit', 'Sổ thuế', 'Bán hàng từ kho: thuế TNCN (% doanh thu)', 'Hỏi cơ quan thuế trước khi điền.', 'Sổ S2a-HKD xuất từ lúc này. Không đổi hóa đơn của khách.', 'NUMBER', '0', '0', '', 0, 100);

-- +goose Down
DELETE FROM config_values WHERE key IN ('tax.ledger.goods.vat', 'tax.ledger.goods.pit');
DROP TABLE tax_forms, tax_profile;
ALTER TABLE bookings DROP COLUMN cancelled_on;
ALTER TABLE invoice_items DROP COLUMN goods;
ALTER TABLE booking_charges DROP COLUMN goods;
ALTER TABLE meter_readings DROP COLUMN electric_photo, DROP COLUMN water_photo;
DELETE FROM files WHERE kind = 'METER';
ALTER TABLE files DROP CONSTRAINT files_kind_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('ID_FRONT','ID_BACK','CONTRACT','ADDENDUM','ROOM','ROOM_SMALL','SITE','SITE_SMALL','POST','POST_SMALL'));

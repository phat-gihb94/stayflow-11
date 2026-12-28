-- +goose Up
-- Các mục của mẫu NA17 (khai báo tạm trú người nước ngoài) mà hồ sơ khách chưa có. Số thị thực được mã hóa như số giấy tờ.
ALTER TABLE guests
  ADD COLUMN visa_number_enc BYTEA,
  ADD COLUMN visa_issued_on  DATE,
  ADD COLUMN visa_issued_by  TEXT NOT NULL DEFAULT '',
  ADD COLUMN entry_date      DATE,
  ADD COLUMN entry_gate      TEXT NOT NULL DEFAULT '';

INSERT INTO config_values (position, key, group_name, name, description, effect, type, value, default_value, choices, min_value, max_value) VALUES
(91, 'tax.owner_name', 'Sổ thuế', 'Tên hộ, cá nhân kinh doanh', 'Tên trên giấy đăng ký hộ kinh doanh. Để trống thì sổ dùng tên nhà.', 'Đầu trang các sổ S1a-HKD và S2a-HKD.', 'TEXT', '', '', '', 0, 120),
(92, 'tax.code', 'Sổ thuế', 'Mã số thuế', 'Của hộ hoặc cá nhân kinh doanh.', 'Đầu trang các sổ S1a-HKD và S2a-HKD.', 'TEXT', '', '', '', 0, 20),
(93, 'tax.ledger.short.vat', 'Sổ thuế', 'Lưu trú theo đêm: thuế GTGT (% doanh thu)', 'Hỏi cơ quan thuế trước khi điền.', 'Sổ S2a-HKD xuất từ lúc này. Không đổi hóa đơn của khách.', 'NUMBER', '0', '0', '', 0, 100),
(94, 'tax.ledger.short.pit', 'Sổ thuế', 'Lưu trú theo đêm: thuế TNCN (% doanh thu)', 'Hỏi cơ quan thuế trước khi điền.', 'Sổ S2a-HKD xuất từ lúc này. Không đổi hóa đơn của khách.', 'NUMBER', '0', '0', '', 0, 100),
(95, 'tax.ledger.long.vat', 'Sổ thuế', 'Cho thuê theo tháng: thuế GTGT (% doanh thu)', 'Hỏi cơ quan thuế trước khi điền.', 'Sổ S2a-HKD xuất từ lúc này. Không đổi hóa đơn của khách.', 'NUMBER', '0', '0', '', 0, 100),
(96, 'tax.ledger.long.pit', 'Sổ thuế', 'Cho thuê theo tháng: thuế TNCN (% doanh thu)', 'Hỏi cơ quan thuế trước khi điền.', 'Sổ S2a-HKD xuất từ lúc này. Không đổi hóa đơn của khách.', 'NUMBER', '0', '0', '', 0, 100),
(97, 'tax.year_threshold', 'Sổ thuế', 'Mức doanh thu năm cần theo dõi (đồng)', 'Mức doanh thu mỗi năm mà bạn muốn app so sánh. Hỏi cơ quan thuế mức đang áp dụng.', 'Thanh theo dõi trong màn Báo cáo.', 'NUMBER', '1000000000', '1000000000', '', 1, 1000000000000);

CREATE INDEX ON booking_guests(guest_id);
CREATE INDEX ON booking_guests(arrived_at);
CREATE INDEX ON booking_nights(date);
CREATE INDEX ON bookings(room_id, check_in);
CREATE INDEX ON bookings(created_at);
CREATE INDEX ON bookings(primary_guest_id);
CREATE INDEX ON invoices(created_at);
CREATE INDEX ON deposit_entries(date);
CREATE INDEX ON stock_movements(created_at);

-- +goose Down
DROP INDEX booking_guests_guest_id_idx, booking_guests_arrived_at_idx, booking_nights_date_idx, bookings_room_id_check_in_idx, bookings_created_at_idx, bookings_primary_guest_id_idx, invoices_created_at_idx, deposit_entries_date_idx, stock_movements_created_at_idx;
DELETE FROM config_values WHERE key LIKE 'tax.ledger.%' OR key IN ('tax.owner_name', 'tax.code', 'tax.year_threshold');
ALTER TABLE guests DROP COLUMN visa_number_enc, DROP COLUMN visa_issued_on, DROP COLUMN visa_issued_by, DROP COLUMN entry_date, DROP COLUMN entry_gate;

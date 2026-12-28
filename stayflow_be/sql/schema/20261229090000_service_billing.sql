-- +goose Up
-- billing: USE là dùng lần nào tính lần đó, MONTHLY là cộng vào mỗi phiếu tháng.
-- count_by: khi thêm vào hợp đồng tháng thì số lượng gợi ý theo phòng, theo số người hay theo cái (xe...).
-- room_ids rỗng là dịch vụ chung cho mọi phòng.
ALTER TABLE services
  ADD COLUMN billing  TEXT NOT NULL DEFAULT 'USE' CHECK (billing IN ('USE','MONTHLY')),
  ADD COLUMN count_by TEXT NOT NULL DEFAULT 'ITEM' CHECK (count_by IN ('ROOM','PERSON','ITEM')),
  ADD COLUMN auto_add BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN room_ids BIGINT[] NOT NULL DEFAULT '{}';
-- amount là đơn giá mỗi tháng.
ALTER TABLE booking_fees ADD COLUMN quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0);

-- Dịch vụ thường gặp, để sẵn ở trạng thái tắt và chưa có giá: chủ nhà điền giá rồi bật.
INSERT INTO services (name_vi, name_en, unit, price, is_active, is_public, billing, count_by, auto_add)
SELECT v.* FROM (VALUES
  ('Internet', 'Internet', 'phòng', 0::bigint, false, false, 'MONTHLY', 'ROOM', true),
  ('Rác sinh hoạt', 'Waste collection', 'phòng', 0, false, false, 'MONTHLY', 'ROOM', true),
  ('Gửi xe máy', 'Motorbike parking', 'xe', 0, false, false, 'MONTHLY', 'ITEM', false),
  ('Dọn phòng định kỳ', 'Regular cleaning', 'phòng', 0, false, false, 'MONTHLY', 'ROOM', false),
  ('Giặt ủi', 'Laundry', 'kg', 0, false, true, 'USE', 'ITEM', false),
  ('Dọn phòng thêm', 'Extra cleaning', 'lượt', 0, false, true, 'USE', 'ITEM', false),
  ('Đưa đón sân bay', 'Airport transfer', 'chuyến', 0, false, true, 'USE', 'ITEM', false)
) v(name_vi, name_en, unit, price, is_active, is_public, billing, count_by, auto_add)
WHERE NOT EXISTS (SELECT 1 FROM services s WHERE lower(s.name_vi) = lower(v.name_vi));

-- +goose Down
ALTER TABLE services DROP COLUMN billing, DROP COLUMN count_by, DROP COLUMN auto_add, DROP COLUMN room_ids;
ALTER TABLE booking_fees DROP COLUMN quantity;

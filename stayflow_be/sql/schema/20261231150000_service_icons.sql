-- +goose Up
-- Hình của dịch vụ, cùng bộ tên hình với danh mục (stayflow_fe/src/lib/icons.tsx). Trống thì hiện hình thẻ.
ALTER TABLE services ADD COLUMN icon TEXT NOT NULL DEFAULT '';
UPDATE services s SET icon = x.icon
FROM (VALUES ('Giặt ủi', 'washer'), ('Dọn phòng thêm', 'spray'), ('Internet', 'wifi'), ('Gửi xe máy', 'motorbike'), ('Rác sinh hoạt', 'trash'), ('Đưa đón sân bay', 'plane'), ('Dọn phòng định kỳ', 'brush')) x(name, icon)
WHERE s.name_vi = x.name;

-- +goose Down
ALTER TABLE services DROP COLUMN icon;

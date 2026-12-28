-- +goose Up
-- Việc bảo trì không thuộc phòng nào: hành lang, thang máy, máy bơm. Để trống là khu vực chung.
ALTER TABLE maintenances ALTER COLUMN room_id DROP NOT NULL;

-- +goose Down
DELETE FROM maintenances WHERE room_id IS NULL;
ALTER TABLE maintenances ALTER COLUMN room_id SET NOT NULL;

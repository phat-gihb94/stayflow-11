-- +goose Up
-- Ảnh chung của trang giới thiệu, mỗi vị trí một ảnh. Chưa tải ảnh thì trang dùng ảnh minh họa có sẵn của app và ghi rõ là minh họa.
ALTER TABLE files ADD COLUMN site_slot TEXT;
ALTER TABLE files DROP CONSTRAINT files_kind_check, DROP CONSTRAINT files_check;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('ID_FRONT','ID_BACK','CONTRACT','ROOM','ROOM_SMALL','SITE','SITE_SMALL')),
  ADD CONSTRAINT files_check CHECK (num_nonnulls(guest_id, booking_id, room_id, site_slot) = 1);
CREATE TABLE site_photos (
  slot     TEXT PRIMARY KEY,
  position INT     NOT NULL,
  name     TEXT    NOT NULL,
  hint     TEXT    NOT NULL DEFAULT '',
  is_shown BOOLEAN NOT NULL DEFAULT true,
  photo_id UUID, -- không khóa ngoại tới files, để khôi phục được bản sao lưu cũ chưa có bảng này
  small_id UUID,
  width    INT NOT NULL DEFAULT 0,
  height   INT NOT NULL DEFAULT 0
);
INSERT INTO site_photos (position, slot, name, hint) VALUES
  (1, 'HERO', 'Ảnh lớn đầu trang', 'Ảnh ngang, chụp mặt tiền lúc chập tối. Bên trái nên thoáng vì có chữ đè lên.'),
  (2, 'DAILY', 'Thuê theo đêm', 'Ảnh ngang, giường ngủ hoặc góc phòng.'),
  (3, 'MONTHLY', 'Thuê theo tháng', 'Ảnh ngang, bếp hoặc bàn làm việc.'),
  (4, 'SHARED', 'Không gian chung', 'Ảnh ngang, sân thượng, sảnh hoặc chỗ phơi đồ.'),
  (5, 'AROUND', 'Xung quanh tòa nhà', 'Ảnh ngang, con đường hoặc quán quen gần nhà.');

-- +goose Down
DROP TABLE site_photos;
DELETE FROM files WHERE site_slot IS NOT NULL;
ALTER TABLE files DROP CONSTRAINT files_kind_check, DROP CONSTRAINT files_check, DROP COLUMN site_slot;
ALTER TABLE files ADD CONSTRAINT files_kind_check CHECK (kind IN ('ID_FRONT','ID_BACK','CONTRACT','ROOM','ROOM_SMALL')),
  ADD CONSTRAINT files_check CHECK (num_nonnulls(guest_id, booking_id, room_id) = 1);

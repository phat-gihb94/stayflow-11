-- +goose Up
-- Thư cảm ơn kèm lời mời đánh giá, gửi một lần sau khi khách trả phòng và trả đủ tiền.
ALTER TABLE bookings ADD COLUMN thanked_at TIMESTAMPTZ, ADD COLUMN thanks_tries INT NOT NULL DEFAULT 0, ADD COLUMN thanks_tried_at TIMESTAMPTZ;
INSERT INTO config_values (position, key, group_name, name, description, effect, type, value, default_value, choices, min_value, max_value) VALUES
(130, 'review.url', 'Thư cảm ơn', 'Link đánh giá trên Google Maps', 'Dán link bắt đầu bằng https://. Trong Google Business Profile, bấm Xin bài đánh giá để lấy link mở thẳng ô viết đánh giá. Để trống thì app không tự gửi thư cảm ơn.', 'Khách trả phòng trong 14 ngày gần đây, đã trả đủ tiền và có email sẽ nhận thư cảm ơn, mỗi khách một thư.', 'TEXT', '', '', '', 0, 500),
(140, 'review.delay_hours', 'Thư cảm ơn', 'Gửi thư cảm ơn sau khi trả phòng (giờ)', 'Chờ một lúc để còn kịp sửa nếu bấm nhầm. Khách trả tiền muộn hơn thì thư đi ngay khi trả đủ.', 'Các thư cảm ơn chưa gửi.', 'NUMBER', '2', '2', '', 0, 168);

-- +goose Down
DELETE FROM config_values WHERE key LIKE 'review.%';
ALTER TABLE bookings DROP COLUMN thanked_at, DROP COLUMN thanks_tries, DROP COLUMN thanks_tried_at;

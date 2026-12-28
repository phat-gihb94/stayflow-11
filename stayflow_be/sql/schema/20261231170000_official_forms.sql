-- +goose Up
-- Phần đầu và phần người khai trên phiếu CT14, NA17. Số định danh của người khai không lưu ở đây, để ghi tay trên phiếu.
INSERT INTO config_values (position, key, group_name, name, description, effect, type, value, default_value, choices, min_value, max_value) VALUES
(141, 'declare.police_parent', 'Phiếu khai báo lưu trú', 'Công an cấp trên', 'Ví dụ: Công an thành phố Đà Nẵng. Ghi ở dòng (1) của mẫu CT14.', 'Phiếu CT14 mở hoặc tải từ lúc này.', 'TEXT', '', '', '', 0, 120),
(142, 'declare.police', 'Phiếu khai báo lưu trú', 'Công an nơi nhận phiếu', 'Ví dụ: Công an phường Hải Châu. Ghi ở dòng (2) của mẫu CT14 và dòng Kính gửi của mẫu NA17.', 'Phiếu CT14 và NA17 mở hoặc tải từ lúc này.', 'TEXT', '', '', '', 0, 120),
(143, 'declare.place', 'Phiếu khai báo lưu trú', 'Nơi lập phiếu', 'Tên tỉnh, thành phố đứng trước ngày tháng. Ví dụ: Đà Nẵng.', 'Phiếu CT14 và NA17 mở hoặc tải từ lúc này.', 'TEXT', '', '', '', 0, 60),
(144, 'declare.reporter', 'Phiếu khai báo lưu trú', 'Họ tên người khai', 'Người đứng tên thông báo lưu trú cho tòa nhà.', 'Phiếu CT14 mở hoặc tải từ lúc này.', 'TEXT', '', '', '', 0, 100),
(145, 'declare.reporter_birth', 'Phiếu khai báo lưu trú', 'Ngày sinh người khai', 'Dạng ngày/tháng/năm. Để trống thì ghi tay trên phiếu.', 'Phiếu CT14 mở hoặc tải từ lúc này.', 'TEXT', '', '', '', 0, 20),
(146, 'declare.reporter_sex', 'Phiếu khai báo lưu trú', 'Giới tính người khai', 'Nam hoặc Nữ. Để trống thì ghi tay trên phiếu.', 'Phiếu CT14 mở hoặc tải từ lúc này.', 'TEXT', '', '', '', 0, 10);

-- +goose Down
DELETE FROM config_values WHERE key LIKE 'declare.%';

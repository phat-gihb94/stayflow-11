-- +goose Up
-- VietQR chỉ quét được bằng app ngân hàng Việt Nam, nên hóa đơn của khách du lịch nước ngoài hiện dòng này thay cho mã QR.
INSERT INTO config_values (position, key, group_name, name, description, effect, type, value, default_value, choices, min_value, max_value) VALUES
(120, 'invoice.pay_foreign_en', 'Hóa đơn', 'Cách trả tiền cho khách nước ngoài', 'Viết bằng tiếng Anh những cách bạn thật sự nhận: tiền mặt, thẻ, Wise, chuyển khoản quốc tế kèm mã SWIFT. Hiện thay mã VietQR khi khách không mang quốc tịch Việt Nam và thuê theo đêm.', 'Hóa đơn còn nợ mở, in hoặc gửi từ lúc này.', 'TEXT', 'Please contact us to arrange your payment.', 'Please contact us to arrange your payment.', '', 1, 400);

-- +goose Down
DELETE FROM config_values WHERE key = 'invoice.pay_foreign_en';

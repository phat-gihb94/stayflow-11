-- +goose Up
-- Kênh liên lạc khách chọn khi gửi yêu cầu đặt phòng. input cho biết ô bên cạnh nhận số điện thoại, email hay tên tài khoản.
ALTER TABLE lookups DROP CONSTRAINT lookups_kind_check;
ALTER TABLE lookups ADD CONSTRAINT lookups_kind_check CHECK (kind IN ('ROOM_STATUS','ROOM_TYPE','SPEC','AMENITY_GROUP','AMENITY','PHOTO_TAG','SOURCE','PURPOSE','EXPENSE','CHANNEL','SOCIAL','LANGUAGE','CONTACT'));
ALTER TABLE lookups ADD COLUMN input TEXT NOT NULL DEFAULT '' CHECK (input IN ('','PHONE','EMAIL','ACCOUNT'));
INSERT INTO lookups (kind, position, code, name_vi, name_en, icon, input, is_system) VALUES
('CONTACT', 1, 'PHONE', 'Điện thoại', 'Phone', 'phone', 'PHONE', true), ('CONTACT', 2, 'ZALO', 'Zalo', 'Zalo', 'zalo', 'PHONE', false),
('CONTACT', 3, 'WHATSAPP', 'WhatsApp', 'WhatsApp', 'whatsapp', 'PHONE', false), ('CONTACT', 4, 'KAKAOTALK', 'KakaoTalk', 'KakaoTalk', 'kakaotalk', 'ACCOUNT', false),
('CONTACT', 5, 'WECHAT', 'WeChat', 'WeChat', 'wechat', 'ACCOUNT', false), ('CONTACT', 6, 'LINE', 'LINE', 'LINE', 'line', 'ACCOUNT', false),
('CONTACT', 7, 'TELEGRAM', 'Telegram', 'Telegram', 'telegram', 'ACCOUNT', false), ('CONTACT', 8, 'EMAIL', 'Email', 'Email', 'mail', 'EMAIL', true);

INSERT INTO translations (entity, entity_id, field, lang, text, source)
SELECT 'lookups', l.id::text, 'name', x.lang, x.text, l.name_en
FROM (VALUES ('PHONE','전화','电话','Teléfono','Телефон'), ('EMAIL','이메일','电子邮件','Correo electrónico','Эл. почта'), ('KAKAOTALK','카카오톡','KakaoTalk','KakaoTalk','KakaoTalk'), ('WECHAT','위챗','微信','WeChat','WeChat')) t(code, ko, zh, es, ru)
JOIN lookups l ON l.kind = 'CONTACT' AND l.code = t.code
CROSS JOIN LATERAL (VALUES ('ko', t.ko), ('zh', t.zh), ('es', t.es), ('ru', t.ru)) x(lang, text);

-- Yêu cầu gửi trước đây không có kênh nên để trống.
ALTER TABLE booking_requests ADD COLUMN contact_via TEXT NOT NULL DEFAULT '';

-- Tên tình trạng phòng dễ hiểu hơn. Tên người dùng đã tự sửa thì giữ nguyên.
UPDATE lookups SET name_vi = 'Đang bảo trì' WHERE kind = 'ROOM_STATUS' AND code = 'MAINTENANCE' AND name_vi = 'Khóa để sửa';
UPDATE lookups SET name_vi = 'Hỏng nhẹ, vẫn cho thuê' WHERE kind = 'ROOM_STATUS' AND code = 'MINOR_FIX' AND name_vi = 'Có lỗi nhỏ, vẫn bán';
-- Phun thuốc là một lý do khóa phòng để bảo trì, không cần tình trạng riêng. Phòng nào đang dùng thì để yên.
UPDATE lookups l SET is_active = false WHERE kind = 'ROOM_STATUS' AND code = 'PEST' AND name_vi = 'Đang phun thuốc' AND NOT EXISTS (SELECT 1 FROM rooms r WHERE r.status_id = l.id);

-- +goose Down
ALTER TABLE booking_requests DROP COLUMN contact_via;
DELETE FROM translations t USING lookups l WHERE t.entity = 'lookups' AND t.entity_id = l.id::text AND l.kind = 'CONTACT';
DELETE FROM lookups WHERE kind = 'CONTACT';
ALTER TABLE lookups DROP COLUMN input;
ALTER TABLE lookups DROP CONSTRAINT lookups_kind_check;
ALTER TABLE lookups ADD CONSTRAINT lookups_kind_check CHECK (kind IN ('ROOM_STATUS','ROOM_TYPE','SPEC','AMENITY_GROUP','AMENITY','PHOTO_TAG','SOURCE','PURPOSE','EXPENSE','CHANNEL','SOCIAL','LANGUAGE'));

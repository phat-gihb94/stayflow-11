-- +goose Up
-- Đăng nhập hai bước. totp_enc: khóa của app tạo mã, đã mã hóa; trống là chưa bật. totp_pending: khóa vừa tạo, chờ nhập đúng mã lần đầu.
-- totp_step: lần đổi mã đã dùng gần nhất, để một mã không dùng được hai lần. recovery_hashes: mã dự phòng chưa dùng.
ALTER TABLE users ADD COLUMN totp_enc BYTEA, ADD COLUMN totp_pending BYTEA, ADD COLUMN totp_step BIGINT NOT NULL DEFAULT 0, ADD COLUMN recovery_hashes TEXT[] NOT NULL DEFAULT '{}';

-- +goose Down
ALTER TABLE users DROP COLUMN totp_enc, DROP COLUMN totp_pending, DROP COLUMN totp_step, DROP COLUMN recovery_hashes;

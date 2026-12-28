-- +goose Up
-- Nơi nhận thư khi khách hỏi phòng, nhiều địa chỉ cách nhau bằng dấu phẩy. Để trống thì gửi tới email liên hệ.
ALTER TABLE settings ADD COLUMN request_emails TEXT NOT NULL DEFAULT '';
ALTER TABLE booking_requests
  ADD COLUMN notified_at  TIMESTAMPTZ,
  ADD COLUMN notify_tries INT NOT NULL DEFAULT 0;
-- Yêu cầu đã có từ trước thì không gửi thư nữa.
UPDATE booking_requests SET notified_at = now();

-- +goose Down
ALTER TABLE booking_requests DROP COLUMN notified_at, DROP COLUMN notify_tries;
ALTER TABLE settings DROP COLUMN request_emails;

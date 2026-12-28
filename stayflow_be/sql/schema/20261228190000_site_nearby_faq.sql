-- +goose Up
-- Mỗi dòng một mục, hai phần cách nhau bằng dấu |, ví dụ "Chợ Bến Thành | 5 phút đi bộ".
ALTER TABLE site_content
  ADD COLUMN nearby_vi TEXT NOT NULL DEFAULT '',
  ADD COLUMN nearby_en TEXT NOT NULL DEFAULT '',
  ADD COLUMN faq_vi    TEXT NOT NULL DEFAULT '',
  ADD COLUMN faq_en    TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE site_content DROP COLUMN nearby_vi, DROP COLUMN nearby_en, DROP COLUMN faq_vi, DROP COLUMN faq_en;

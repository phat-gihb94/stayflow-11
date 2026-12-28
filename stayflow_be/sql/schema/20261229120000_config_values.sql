-- +goose Up
-- Các giá trị có thể đổi theo quy định hoặc theo cách làm việc, sửa trong Cấu hình > Thông số hệ thống.
-- Mật khẩu và khóa KHÔNG để ở đây, chúng nằm trong config/local.yaml.
-- min_value, max_value: với NUMBER là khoảng giá trị, với TEXT là số ký tự.
CREATE TABLE config_values (
  key           TEXT PRIMARY KEY,
  position      INT  NOT NULL DEFAULT 0,
  group_name    TEXT NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  effect        TEXT NOT NULL DEFAULT '',
  type          TEXT NOT NULL CHECK (type IN ('NUMBER','TEXT','CHOICE')),
  value         TEXT NOT NULL,
  default_value TEXT NOT NULL,
  choices       TEXT NOT NULL DEFAULT '',
  min_value     DOUBLE PRECISION,
  max_value     DOUBLE PRECISION,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO config_values (position, key, group_name, name, description, effect, type, value, default_value, choices, min_value, max_value) VALUES
(10, 'tax.mode', 'Thuế', 'Cách ghi thuế trên hóa đơn', 'Không ghi: phiếu chỉ có tổng tiền. Đã gồm: tổng không đổi, phiếu ghi thêm phần thuế nằm trong đó. Cộng thêm: tổng tăng thêm phần thuế.', 'Hóa đơn lập từ lúc này. Hóa đơn cũ giữ nguyên.', 'CHOICE', 'NONE', 'NONE', 'NONE=Không ghi thuế|INCLUDED=Giá đã gồm thuế|ADDED=Cộng thêm thuế', null, null),
(20, 'tax.name_vi', 'Thuế', 'Tên thuế trên phiếu', 'Tiếng Việt.', 'Dòng thuế trên mọi hóa đơn có ghi thuế.', 'TEXT', 'Thuế GTGT', 'Thuế GTGT', '', 1, 40),
(30, 'tax.name_en', 'Thuế', 'Tên thuế trên phiếu, tiếng Anh', 'Hiện cạnh tên tiếng Việt.', 'Dòng thuế trên mọi hóa đơn có ghi thuế.', 'TEXT', 'VAT', 'VAT', '', 1, 40),
(40, 'tax.rate.ROOM', 'Thuế', 'Thuế suất tiền phòng (%)', 'Giảm giá trừ theo thuế suất tiền phòng.', 'Các khoản thêm vào hóa đơn từ lúc này. Khoản đã tính giữ thuế suất cũ.', 'NUMBER', '0', '0', '', 0, 100),
(50, 'tax.rate.ELECTRIC', 'Thuế', 'Thuế suất tiền điện (%)', 'Hỏi cơ quan thuế trước khi điền.', 'Các khoản thêm vào hóa đơn từ lúc này. Khoản đã tính giữ thuế suất cũ.', 'NUMBER', '0', '0', '', 0, 100),
(60, 'tax.rate.WATER', 'Thuế', 'Thuế suất tiền nước (%)', 'Hỏi cơ quan thuế trước khi điền.', 'Các khoản thêm vào hóa đơn từ lúc này. Khoản đã tính giữ thuế suất cũ.', 'NUMBER', '0', '0', '', 0, 100),
(70, 'tax.rate.SERVICE', 'Thuế', 'Thuế suất dịch vụ (%)', 'Hỏi cơ quan thuế trước khi điền.', 'Các khoản thêm vào hóa đơn từ lúc này. Khoản đã tính giữ thuế suất cũ.', 'NUMBER', '0', '0', '', 0, 100),
(80, 'tax.rate.EXTRA', 'Thuế', 'Thuế suất hàng bán và phụ thu (%)', 'Hỏi cơ quan thuế trước khi điền.', 'Các khoản thêm vào hóa đơn từ lúc này. Khoản đã tính giữ thuế suất cũ.', 'NUMBER', '0', '0', '', 0, 100),
(90, 'tax.rate.DAMAGE', 'Thuế', 'Thuế suất bồi thường hư hỏng (%)', 'Hỏi cơ quan thuế trước khi điền.', 'Các khoản thêm vào hóa đơn từ lúc này. Khoản đã tính giữ thuế suất cũ.', 'NUMBER', '0', '0', '', 0, 100),
(100, 'invoice.thanks_vi', 'Hóa đơn', 'Lời cảm ơn cuối phiếu', 'Tiếng Việt.', 'Mọi phiếu báo tiền in hoặc tải từ lúc này.', 'TEXT', 'Cảm ơn quý khách', 'Cảm ơn quý khách', '', 0, 200),
(110, 'invoice.thanks_en', 'Hóa đơn', 'Lời cảm ơn cuối phiếu, tiếng Anh', '', 'Mọi phiếu báo tiền in hoặc tải từ lúc này.', 'TEXT', 'Thank you for staying with us', 'Thank you for staying with us', '', 0, 200),
(120, 'notice.short_days', 'Nhắc việc', 'Báo trước khách theo đêm (ngày)', 'Tổng quan hiện khách sắp đến, sắp đi trong số ngày này.', 'Danh sách Sắp đến và sắp đi ở Tổng quan.', 'NUMBER', '7', '7', '', 1, 60),
(130, 'notice.long_days', 'Nhắc việc', 'Báo trước hết hợp đồng tháng (ngày)', '', 'Danh sách Sắp đến và sắp đi ở Tổng quan.', 'NUMBER', '30', '30', '', 1, 180),
(140, 'notice.permit_days', 'Nhắc việc', 'Báo trước hết hạn tạm trú (ngày)', 'Dùng cho khách nước ngoài.', 'Việc Cần làm ở Tổng quan.', 'NUMBER', '30', '30', '', 1, 180),
(150, 'request.keep_days', 'Dữ liệu khách', 'Giữ yêu cầu hỏi phòng (ngày)', 'Quá số ngày này, yêu cầu không thành đặt phòng bị xóa hẳn.', 'Giảm số ngày thì yêu cầu cũ hơn bị XÓA NGAY, không lấy lại được. Câu xin đồng ý trên trang khách đổi theo.', 'NUMBER', '90', '90', '', 7, 365);

-- Cách ghi thuế và thuế suất chốt lại lúc lập, để đổi thông số không làm sai hóa đơn cũ.
ALTER TABLE invoices ADD COLUMN tax_mode TEXT NOT NULL DEFAULT 'NONE' CHECK (tax_mode IN ('NONE','INCLUDED','ADDED')), ADD COLUMN tax_total BIGINT NOT NULL DEFAULT 0;
ALTER TABLE invoice_items ADD COLUMN tax_rate DOUBLE PRECISION NOT NULL DEFAULT 0;

-- +goose Down
ALTER TABLE invoice_items DROP COLUMN tax_rate;
ALTER TABLE invoices DROP COLUMN tax_mode, DROP COLUMN tax_total;
DROP TABLE config_values;

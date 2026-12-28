---
paths:
  - "stayflow_be/sql/**"
  - "stayflow_be/internal/backup/**"
---
# Quy tắc database
- Migration mới: `sql/schema/YYYYMMDDHHMMSS_ten.sql`, có `-- +goose Up` và `-- +goose Down`. Không sửa file đã có.
- Chỉ thêm bảng hoặc thêm cột có giá trị mặc định. Đổi tên, xóa cột làm bản sao lưu cũ không khôi phục được; nếu buộc phải làm thì nói rõ với người dùng trước.
- Bảng mới: thêm vào `backup.Tables` theo thứ tự khóa ngoại, và vào `seed.ClearSample` nếu có dữ liệu mẫu.
- Tiền `BIGINT`, ngày `DATE`, thời điểm `TIMESTAMPTZ`. Ràng buộc bằng `CHECK`, `UNIQUE`, khóa ngoại.
- Sửa SQL xong chạy `make gen`, rồi `make test`.

---
paths:
  - "stayflow_be/**/*.go"
---
# Quy tắc BE
- `service` không import gin. `controller` không có nghiệp vụ và không gọi `repository`.
- Mọi lỗi trả về phải là `apperr` nếu người dùng tự sửa được; lỗi khác cứ `return err`, hệ thống tự ghi log và trả câu chung.
- Kiểm tra đầu vào bằng tag `binding`: luôn có `max` cho chuỗi, danh sách và số tiền.
- Kiểm tra rồi ghi phải nằm trong cùng một giao dịch, có khóa dòng liên quan.
- Không gọi mạng ra ngoài từ BE nếu chưa được đồng ý.
- Tính năng về tiền phải có test với con số cụ thể.

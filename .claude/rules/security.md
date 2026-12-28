# Quy tắc bảo mật
- Số giấy tờ, ngày sinh, SĐT, email, ảnh giấy tờ, mã cửa là dữ liệu nhạy cảm: chỉ trả về khi có `guests:sensitive` hoặc `rooms:door-code`, kể cả trong file Excel và bản in.
- Người không có `bookings:view` lẫn `guests:view` (như nhân viên dọn phòng) không được thấy tên, quốc tịch khách, và không dò ra bằng ô tìm: kiểm tra bằng `actor.SeesNames()`.
- Không in các dữ liệu này ra log, nhật ký, thông báo lỗi, tên file hay URL.
- Không ghi mật khẩu, khóa, token vào file được git theo dõi, kể cả trong ví dụ.
- Không gửi dữ liệu khách ra dịch vụ bên ngoài. Chỉ có hai ngoại lệ, đều gửi tới email của chính khách: hóa đơn hoặc quyết toán do người dùng bấm gửi (tên, phòng, ngày ở, các khoản tiền), và một thư cảm ơn tự gửi sau khi khách trả phòng, trả đủ tiền (tên, ngày ở, link đánh giá). Địa chỉ nhận không ghi vào nhật ký hay log.
- API công khai mới (không cần đăng nhập) phải giới hạn số lần gọi và không để lộ phòng nào đang trống theo thời gian thực gắn với tên khách.
- Quyền mới: thêm trong `internal/constants/rbac.go`. Người dùng không được cấp quyền mình không có.

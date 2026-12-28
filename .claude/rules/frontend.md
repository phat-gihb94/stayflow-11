---
paths:
  - "stayflow_fe/src/**"
---
# Quy tắc FE
- Không gọi axios trực tiếp, dùng `src/services/api.ts`.
- Nút ghi dữ liệu phải bọc bằng `can("quyền")`.
- Không lưu dữ liệu khách vào localStorage.
- Câu chữ ngắn, đúng việc: nút là động từ ("Thu tiền"), thông báo lặp lại đúng động từ đó ("Đã ghi nhận khoản thu").
- Lỗi nói rõ sai gì và làm gì tiếp. Màn trống chỉ cách bắt đầu.
- Không viết cứng danh sách nghiệp vụ. Lấy qua `useCatalog()`; nội dung trang giới thiệu lấy từ API công khai.
- Dùng `Dropdown`, `DateInput`, `MonthInput`, `TimeInput`, `FieldInput`. Không dùng `<select>`, `type="date"`, bong bóng báo lỗi của trình duyệt.
- Tải file lên phải cho xem trước trước khi gửi.
- Trang công khai có 6 thứ tiếng: câu trong code gọi `t("tiếng Việt", "English")` và thêm bản dịch vào `src/lib/i18n-words.ts`; nội dung từ database dùng `db(...)`, `name(...)`.
- Trang công khai không hiện tình trạng phòng, ghi chú, tên khách, không có nút đăng nhập.
- Biểu đồ: một trục, màu theo thứ tự `--chart-1..4`, có chú thích khi từ hai chuỗi, luôn có số liệu dạng chữ.
- Sửa giao diện xong phải mở xem thật ở 1440px và 375px, sáng và tối.

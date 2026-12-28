---
name: setup-local
description: Dựng và sửa môi trường chạy StayFlow 11 trên máy local. Dùng khi cài lần đầu, đổi máy, hoặc app không khởi động được (thiếu phần mềm, Docker, cổng, cấu hình).
---
Bạn giúp người dùng chạy được StayFlow 11 trên máy của họ. Đọc `documents/SETUP.md` trước, làm đúng theo đó.

## Các bước
1. Chạy `./scripts/stayflow.sh doctor` để biết máy thiếu gì. Lệnh này chỉ đọc.
2. Thiếu phần mềm thì nói thiếu gì, vì sao cần, và đưa lệnh cài cho đúng hệ điều hành. Lệnh cần `sudo` hoặc cài vào hệ thống thì để người dùng tự chạy, hoặc hỏi trước khi chạy.
3. Đủ rồi thì chạy `./scripts/stayflow.sh setup`. Lệnh này không ghi đè khóa và dữ liệu đang có.
4. Chạy `./scripts/stayflow.sh start` ở chế độ nền.
5. Kiểm tra: `./scripts/stayflow.sh status`; `http://127.0.0.1:8080/api/v1/public/property` và `http://127.0.0.1:8080/manage` trả về 200.
6. Báo lại: phần nào chạy, phần nào không, địa chỉ các trang. Nhắc chép `encryption_key` ra nơi khác và đổi mật khẩu `manage`.

## Khi có lỗi
Đọc đúng dòng lỗi rồi tra bảng "Lỗi hay gặp" trong `SETUP.md`. Tìm nguyên nhân trước khi sửa, đừng thử lệnh hàng loạt. Lỗi mới thì sửa xong thêm một dòng vào bảng đó.

## Không được làm
- Không xóa, tạo lại hay sửa `encryption_key` và mật khẩu trong `stayflow_be/config/local.yaml`. Mất khóa là mất ảnh giấy tờ và bản sao lưu.
- Không chạy `docker compose down -v`, `docker volume rm`, `docker system prune`. Không xóa `stayflow_be/data`.
- Không chạy `make sample`, `make clear-sample`, `restore` nếu người dùng chưa yêu cầu.
- Không tắt chương trình đang chiếm cổng nếu không phải do bạn mở. Nói cho người dùng biết đó là chương trình nào rồi hỏi.
- Không in giá trị trong `local.yaml` ra màn hình, log hay câu trả lời. Chỉ nói mục nào có, mục nào thiếu.
- Không tạo file `.env`. Cấu hình BE chỉ nằm trong `config/local.yaml`.
- Không gọi thẳng `docker compose`. Dùng `make -C stayflow_be db`, vì mật khẩu lấy từ `local.yaml`.
- Không commit.

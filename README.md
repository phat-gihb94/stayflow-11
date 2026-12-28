# StayFlow 11

Hệ thống quản lý một tòa căn hộ 11 phòng ở Việt Nam, cho thuê theo đêm và theo tháng. Gồm trang giới thiệu cho khách và trang quản lý cho chủ nhà, nhân viên.

## Chức năng

| Nhóm | Có gì |
|---|---|
| Phòng | Sơ đồ tòa nhà, lịch phòng, đặt phòng, nhận và trả phòng, dọn phòng, giá theo ngày lễ, bảo trì |
| Khách | Hồ sơ khách, ảnh giấy tờ (mã hóa), khai báo lưu trú, hồ sơ cho cơ quan |
| Tiền và hàng | Hóa đơn, thu tiền kèm mã VietQR, tiền cọc, chốt điện nước hằng tháng, thuế, chi phí, kho, dịch vụ |
| Gửi khách qua email | Hóa đơn, quyết toán trả phòng (kèm PDF) và thư cảm ơn, bằng 6 thứ tiếng: Việt, Anh, Hàn, Trung, Tây Ban Nha, Nga |
| Báo cáo | Biểu đồ tổng quan, doanh thu, công suất phòng, xuất Excel, bản in |
| Trang web | Trang giới thiệu, blog, câu hỏi hay gặp, form hỏi phòng; nội dung và bản dịch sửa trong trang quản lý |
| Hệ thống | Tài khoản, vai trò và quyền, danh mục, cấu hình, nhật ký, sao lưu có mã hóa |

**Chưa có:** đồng bộ lịch Booking.com và Airbnb, tự đối chiếu chuyển khoản, hóa đơn điện tử, thuê theo giờ, Momo, gửi tin Zalo hoặc SMS.

## Trong dự án có gì

| Thư mục | Nội dung |
|---|---|
| `StayFlow.cmd` | Windows: bấm đúp để chạy, không cần Docker |
| `scripts/stayflow.sh` | Cài, chạy, sao lưu bằng một lệnh |
| `scripts/open-backup.sh` | Giải mã bản sao lưu ra file Excel, file SQL và ảnh |
| `scripts/README.md` | Giới thiệu từng script |
| `stayflow_be/` | API viết bằng Go, dữ liệu trong PostgreSQL, ảnh và file trong MinIO, bộ nhớ tạm Redis |
| `stayflow_fe/` | Giao diện React: trang giới thiệu và trang quản lý |
| `documents/` | Tài liệu |
| `.claude/`, `CLAUDE.md` | Quy tắc và trợ lý cho Claude Code |

## Chạy trên máy mình

**Windows:** cài Go, Node.js, PostgreSQL 17 rồi bấm đúp `StayFlow.cmd`. Xem [phần 0 của Cài đặt và chạy](documents/SETUP.md).

**macOS, Linux, hoặc sửa code:** cần Go 1.26, Node.js 22 trở lên, make và Docker. Xem máy còn thiếu gì:

```bash
./scripts/stayflow.sh doctor
```

Cách cài từng phần mềm và lỗi hay gặp: [Cài đặt và chạy](documents/SETUP.md). Đủ rồi thì cài một lần:

```bash
./scripts/stayflow.sh setup
```

Rồi chạy:

```bash
./scripts/stayflow.sh start
```

| Địa chỉ | Trang |
|---|---|
| http://127.0.0.1:8080 | Trang giới thiệu cho khách |
| http://127.0.0.1:8080/manage | Trang quản lý, đăng nhập `manage` / `manage@12345` |

App bắt đổi mật khẩu này ở lần đăng nhập đầu. Đang sửa code thì dùng `./scripts/stayflow.sh dev` và mở http://localhost:5173. Các lệnh khác: `./scripts/stayflow.sh help`.

Muốn có dữ liệu để xem thử, chạy `make sample` trong `stayflow_be`. Xóa bằng `make clear-sample`.

## Cấu hình

- **Máy chủ (BE):** mọi thứ nằm trong `stayflow_be/config/local.yaml`, gồm cả mật khẩu PostgreSQL, Redis, MinIO. `setup` tự tạo file này. Không dùng `.env`. File không lên git.
- **Giao diện (FE):** không cần file cấu hình. Khi chạy dev, địa chỉ API đặt trong `stayflow_fe/vite.config.ts`.
- **Bật database và kho ảnh:** `make db` trong `stayflow_be`, hoặc `./scripts/stayflow.sh start`. Đừng gọi thẳng `docker compose`, vì mật khẩu lấy từ `local.yaml`.
- **Email:** điền mục `email` trong `local.yaml`, xem phần dưới. Để trống thì app vẫn chạy, chỉ không gửi thư.
- **Trang quản trị MinIO:** http://127.0.0.1:9101, tên `stayflow`, mật khẩu là `secret_key` ở mục `s3`.

Cất một bản `encryption_key` (mục `security`) ở nơi khác máy này. Mất khóa là không mở được ảnh giấy tờ và bản sao lưu.

## Email

Dùng Gmail thì tạo **mật khẩu ứng dụng**, không dùng mật khẩu đăng nhập. Điền vào mục `email` của `stayflow_be/config/local.yaml` rồi khởi động lại app.

- `test_to`: còn điền địa chỉ ở đây là **chế độ thử**, mọi thư chỉ tới địa chỉ đó và khách không nhận được gì. Để trống khi dùng thật.
- Gửi thử một thư: trang **Cấu hình** trong app.
- Thư cảm ơn chỉ tự gửi khi đã điền link đánh giá trong **Cấu hình → Thông số hệ thống**.

## Sao lưu

App tự sao lưu sau mỗi đợt thay đổi và ít nhất mỗi ngày một bản. Sao lưu ngay: `./scripts/stayflow.sh backup`. Mở bản mới nhất ra xem:

```bash
./scripts/open-backup.sh
```

Mở bản đã tải về, mở ảnh lấy từ MinIO, dùng trên máy khác: xem [Mở bản sao lưu ra xem](documents/BACKUP_GUIDE.md).

## Kiểm tra code

| Phần | Chạy trong thư mục | Lệnh |
|---|---|---|
| BE | `stayflow_be` | `make lint && make test` |
| FE | `stayflow_fe` | `npm run typecheck && npm run lint && npm run build` |

Test BE cần `make db` đang bật. Test dùng database riêng, không đụng dữ liệu thật. Quy tắc viết code nằm trong [CLAUDE.md](CLAUDE.md) và [Hướng dẫn viết code](documents/CODING_GUIDE.md).

## Trước khi dùng thật

1. Đăng nhập `manage` để đặt mật khẩu mới, rồi bật đăng nhập hai bước.
2. Điền tài khoản ngân hàng, địa chỉ, số điện thoại trong **Cấu hình**. Sai tài khoản thì mã QR trong hóa đơn cũng sai.
3. Chọn cách ghi thuế trong **Cấu hình → Thông số hệ thống**.
4. Xóa dữ liệu mẫu nếu đã tạo.
5. Bỏ `test_to` để thư tới được khách.
6. Chạy qua HTTPS và đặt `cookie_secure: true`. Cách đưa lên máy chủ: [Vận hành](documents/OPERATIONS.md).
7. Cất `encryption_key` ở nơi khác và mở thử một bản sao lưu.

## Tài liệu

- [Cài đặt và chạy](documents/SETUP.md)
- [Yêu cầu và quy tắc nghiệp vụ](documents/SPEC.md)
- [Kiến trúc](documents/ARCHITECTURE.md)
- [Hướng dẫn viết code](documents/CODING_GUIDE.md)
- [Vận hành: cài đặt, sao lưu, khôi phục, đưa lên máy chủ](documents/OPERATIONS.md)
- [Mở bản sao lưu ra xem](documents/BACKUP_GUIDE.md)
- [Hướng dẫn sử dụng](documents/USER_GUIDE.md)
- [Đưa trang giới thiệu lên Google và thu hút khách](documents/SEO.md)

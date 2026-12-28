# StayFlow 11

Hệ thống quản lý tòa căn hộ 11 phòng: thuê theo đêm và theo tháng, khách lưu trú và khai báo, hóa đơn, điện nước, thu chi, kho, bảo trì, báo cáo, sao lưu.

| Thư mục | Nội dung |
|---|---|
| `scripts/stayflow.sh` | Cài, chạy, sao lưu bằng một lệnh |
| `scripts/open-backup.sh` | Giải mã bản sao lưu ra file Excel, file SQL và ảnh |
| `scripts/README.md` | Giới thiệu từng script |
| `stayflow_be/` | API viết bằng Go, dữ liệu trong PostgreSQL, ảnh và file trong MinIO, bộ nhớ tạm Redis |
| `stayflow_fe/` | Giao diện React: trang giới thiệu và trang quản lý |
| `documents/` | Tài liệu |
| `.claude/`, `CLAUDE.md` | Quy tắc và trợ lý cho Claude Code |

## Chạy trên máy mình

Cần Go, Node.js 22 trở lên, make và Docker. Xem máy còn thiếu gì:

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

**Đổi mật khẩu này trước khi cho máy khác truy cập.** Đang sửa code thì dùng `./scripts/stayflow.sh dev` và mở http://localhost:5173. Các lệnh khác: `./scripts/stayflow.sh help`.

Muốn có dữ liệu để xem thử, chạy `make sample` trong `stayflow_be`. Xóa bằng `make clear-sample`.

## Cấu hình

- **Máy chủ (BE):** mọi thứ nằm trong `stayflow_be/config/local.yaml`, gồm cả mật khẩu PostgreSQL, Redis, MinIO. `setup` tự tạo file này. Không dùng `.env`. File không lên git.
- **Giao diện (FE):** không cần file cấu hình. Khi chạy dev, địa chỉ API đặt trong `stayflow_fe/vite.config.ts`.
- **Bật database và kho ảnh:** `make db` trong `stayflow_be`, hoặc `./scripts/stayflow.sh start`. Đừng gọi thẳng `docker compose`, vì mật khẩu lấy từ `local.yaml`.
- **Trang quản trị MinIO:** http://127.0.0.1:9101, tên `stayflow`, mật khẩu là `secret_key` ở mục `s3`.

Cất một bản `encryption_key` (mục `security`) ở nơi khác máy này. Mất khóa là không mở được ảnh giấy tờ và bản sao lưu.

## Sao lưu

App tự sao lưu sau mỗi đợt thay đổi và ít nhất mỗi ngày một bản. Sao lưu ngay: `./scripts/stayflow.sh backup`. Mở bản mới nhất ra xem:

```bash
./scripts/open-backup.sh
```

Mở bản đã tải về, mở ảnh lấy từ MinIO, dùng trên máy khác: xem [Mở bản sao lưu ra xem](documents/BACKUP_GUIDE.md).

## Tài liệu

- [Cài đặt và chạy](documents/SETUP.md)
- [Yêu cầu và quy tắc nghiệp vụ](documents/SPEC.md)
- [Kiến trúc](documents/ARCHITECTURE.md)
- [Hướng dẫn viết code](documents/CODING_GUIDE.md)
- [Vận hành: cài đặt, sao lưu, khôi phục, đưa lên máy chủ](documents/OPERATIONS.md)
- [Mở bản sao lưu ra xem](documents/BACKUP_GUIDE.md)
- [Hướng dẫn sử dụng](documents/USER_GUIDE.md)
- [Đưa trang giới thiệu lên Google và thu hút khách](documents/SEO.md)

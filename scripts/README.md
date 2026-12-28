# Các script của StayFlow 11

Chạy từ thư mục gốc của dự án. Đứng ở thư mục khác vẫn chạy được, miễn gọi đúng đường dẫn. Trên Windows thì mở WSL rồi chạy, hoặc dùng `StayFlow.cmd` ở thư mục gốc (gọi `stayflow.ps1`), không cần WSL.

| File | Dùng khi | Có thay đổi dữ liệu không |
|---|---|---|
| `stayflow.sh` | Cài, chạy, cập nhật, sao lưu cả hệ thống | Không xóa hay ghi đè dữ liệu và khóa |
| `open-backup.sh` | Muốn xem bên trong một bản sao lưu `.sfb` | Không. Chỉ đọc bản sao lưu |

## stayflow.sh

```bash
./scripts/stayflow.sh help
```

| Lệnh | Làm gì |
|---|---|
| `doctor` | Kiểm tra máy còn thiếu phần mềm nào, cổng nào đang bận. Không thay đổi gì |
| `setup` | Cài lần đầu: tạo khóa, bật PostgreSQL, Redis, MinIO, tạo tài khoản, build |
| `start` | Chạy ở http://127.0.0.1:8080. Ctrl+C để dừng |
| `dev` | Chạy khi đang sửa code, giao diện ở http://localhost:5173 |
| `update` | Build lại sau khi sửa hoặc lấy code mới |
| `backup` | Sao lưu ngay |
| `status` | Xem phần nào đang chạy |
| `stop` | Tắt PostgreSQL, Redis, MinIO, giữ nguyên dữ liệu |

Lần đầu trên máy mới: `doctor`, rồi `setup`, rồi `start`. Chi tiết: [documents/SETUP.md](../documents/SETUP.md).

## open-backup.sh

```bash
./scripts/open-backup.sh
```

| Cách gọi | Làm gì |
|---|---|
| không kèm gì | Mở bản sao lưu mới nhất trên máy này |
| `'<đường dẫn file .sfb>'` | Mở một bản đã tải về, nhận cả đường dẫn kiểu Windows (đặt trong dấu nháy đơn) |
| `'<đường dẫn file ảnh>'` | Giải mã một ảnh tải từ MinIO |
| `--clean` | Xóa mọi file đã giải mã, bản sao lưu gốc vẫn còn |

Kết quả gồm `du-lieu.xlsx` để xem, `du-lieu.sql` để nạp vào database trống, và thư mục `anh/`. Chúng nằm trong `stayflow_be/data/opened/` và không còn mã hóa, nên xem xong hãy chạy `--clean`. Chi tiết: [documents/BACKUP_GUIDE.md](../documents/BACKUP_GUIDE.md).

## Thêm script mới

Đặt vào thư mục này, tên tiếng Anh, vài dòng đầu file ghi rõ nó làm gì, rồi thêm một dòng vào bảng ở trên.

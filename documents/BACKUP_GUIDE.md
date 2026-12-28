# Mở bản sao lưu ra xem

Bản sao lưu có đuôi `.sfb`. Bên trong là toàn bộ dữ liệu, đã nén và mã hóa, nên Excel hay Notepad không mở được. Script `scripts/open-backup.sh` giải mã nó ra một file Excel để xem, một file SQL để nạp vào database, và các ảnh. Script chỉ đọc bản sao lưu, không đụng dữ liệu đang chạy.

## Cách nhanh nhất
Mở bản mới nhất trên máy này, từ thư mục gốc của dự án:

```bash
./scripts/open-backup.sh
```

Kết quả nằm trong `stayflow_be/data/opened/<tên bản sao lưu>/`:

| File | Nội dung |
|---|---|
| `du-lieu.xlsx` | Mỗi bảng một trang: Khách, Đặt phòng, Hóa đơn, Khoản thu… Trang Mục lục có link tới từng trang |
| `du-lieu.sql` | Toàn bộ dữ liệu để nạp vào một database PostgreSQL trống |
| `anh/` | Ảnh giấy tờ, hợp đồng, ảnh phòng. Ví dụ `khach-17-mat-truoc-4e50405a.jpg` là mặt trước giấy tờ của khách có `id` 17 |

Xem xong thì xóa, vì các file này không còn mã hóa:

```bash
./scripts/open-backup.sh --clean
```

## Đưa dữ liệu trở lại database

**Cách nên dùng:** trong app vào Hệ thống → Sao lưu, chọn bản và bấm Khôi phục. App dùng thẳng file `.sfb`, tự sao lưu dữ liệu hiện tại trước, và lấy lại cả ảnh. Không cần file SQL.

**Dùng file SQL** khi muốn dựng một database riêng để xem hay thử, hoặc chuyển sang máy PostgreSQL khác. File này tự tạo bảng rồi chèn dữ liệu, chỉ chạy trên database trống: database đã có bảng thì nó dừng lại và không ghi gì.

1. Tạo database trống, ví dụ tên `stayflow_moi`:

```bash
docker exec stayflow-postgres-1 createdb -U stayflow stayflow_moi
```

2. Nạp, thay `<tên bản>` bằng tên thư mục đã mở:

```bash
docker exec -i stayflow-postgres-1 psql -q -v ON_ERROR_STOP=1 -U stayflow -d stayflow_moi < 'stayflow_be/data/opened/<tên bản>/du-lieu.sql'
```

DBeaver, pgAdmin cũng mở và chạy được file này, vì nó chỉ gồm câu lệnh SQL thường.

3. Muốn app chạy trên database mới: đổi `postgres.dbname` trong `stayflow_be/config/local.yaml` thành `stayflow_moi`, giữ nguyên `encryption_key`, rồi chạy lại máy chủ. App tự nâng cấp nếu bản sao lưu thuộc phiên bản cũ.

Số giấy tờ và mã cửa trong file SQL vẫn mã hóa, nên phải dùng đúng `encryption_key` lúc sao lưu thì app mới đọc được. Ảnh không nằm trong file SQL.

## Mở bản đã tải về
1. Tải file `.sfb`: trong app vào Hệ thống → Sao lưu, bấm tải; hoặc vào MinIO, bucket `stayflow-backups`, chọn file rồi bấm Download.
2. Chạy script với đường dẫn file. Đường dẫn kiểu Windows thì để trong dấu nháy đơn:

```bash
./scripts/open-backup.sh 'C:\Users\ten-ban\Downloads\stayflow-20261228-054831.sfb'
```

File `.sfb` không chứa ảnh. Trên máy đang chạy app, script tự lấy ảnh trong `stayflow_be/data/backups/files`. Trên máy khác, tải thêm thư mục `files` trong bucket `stayflow-backups` rồi đặt cạnh file `.sfb`.

## Mở một ảnh tải từ MinIO
Ảnh trong bucket `stayflow-files` cũng đã mã hóa. Giữ nguyên tên file khi tải, vì tên là một phần của khóa:

```bash
./scripts/open-backup.sh 'C:\Users\ten-ban\Downloads\701cd60c-9f3b-473f-a1ba-d895501acf84'
```

## Khóa giải mã
- Khóa là `encryption_key`, mục `security` trong `stayflow_be/config/local.yaml`. Trên máy này script tự đọc, bạn không phải làm gì.
- Máy không có file đó thì script hỏi, bạn dán khóa vào. Khóa không hiện trên màn hình và không được lưu lại.
- **Mất khóa là không ai mở được bản sao lưu và ảnh, kể cả người viết app.** Cất một bản trong trình quản lý mật khẩu, đừng để cùng chỗ với bản sao lưu.
- Ai có cả khóa và file `.sfb` thì đọc được toàn bộ dữ liệu khách. Đừng gửi khóa qua chat hay email.

## Khi gặp lỗi

| Báo lỗi | Cách xử lý |
|---|---|
| Không mở được bản sao lưu: file hỏng, hoặc encryption_key khác | Tải lại file. Vẫn lỗi thì khóa đang dùng không phải khóa lúc tạo bản đó |
| Thiếu N ảnh | Tải thư mục `files` đặt cạnh file `.sfb` rồi chạy lại |
| tên file phải còn mã gốc | Đổi tên ảnh về đúng mã ban đầu trong MinIO |

## Không có trong file Excel
Mật khẩu đăng nhập và link riêng gửi khách bị bỏ ra. Số giấy tờ, số thị thực và mã cửa thì có, đã giải mã. File SQL thì có đủ, kể cả mật khẩu đã băm, để nạp lại là đăng nhập được.

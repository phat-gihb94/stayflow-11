# Cài đặt và chạy

Phần 1 làm một lần cho mỗi máy. Phần 2 là việc hằng ngày. **Dùng Windows thì chỉ cần đọc phần 0.**

## 0. Windows: mở bằng StayFlow.cmd

Không cần Docker, WSL hay gõ lệnh. Ảnh và file nằm trên ổ đĩa của máy.

1. Cài [Go](https://go.dev/dl/) và [Node.js](https://nodejs.org/) bản 22 trở lên.
2. Tải [PostgreSQL 17 dạng zip](https://www.enterprisedb.com/download-postgresql-binaries), giải nén vào thư mục `tools` của dự án, sao cho có `tools\pgsql\bin`. Đã cài PostgreSQL 17 ở `Program Files` thì bỏ qua bước này.
3. Bấm đúp **StayFlow.cmd**. Lần đầu mất vài phút để build, tạo khóa và database, rồi trình duyệt tự mở. Các lần sau chỉ vài giây.

Để cửa sổ đen mở trong lúc dùng. Đóng cửa sổ hoặc bấm Ctrl+C là tắt app. Máy tắt ngang thì mở lại như thường, dữ liệu đã lưu vẫn còn.

Dữ liệu nằm trong `stayflow_be\data`, khóa nằm trong `stayflow_be\config\local.yaml`. **Đừng xóa hai chỗ này.** Đường dẫn thư mục phải là chữ không dấu, ví dụ `D:\StayFlow`, vì PostgreSQL không chạy được trong thư mục có dấu.

| Việc | Lệnh, gõ trong thư mục dự án |
|---|---|
| Build lại sau khi lấy mã nguồn mới | `.\StayFlow.cmd cap-nhat` |
| Sao lưu ngay | `.\StayFlow.cmd sao-luu` |
| Quên mật khẩu, không còn ai vào được | `.\StayFlow.cmd dat-lai manage` |
| Chuyển dữ liệu từ bản cũ | Xem [Vận hành](OPERATIONS.md#chuyển-dữ-liệu-từ-bản-cũ) |

## 1. Cài đặt

### Máy cần có gì

| Phần mềm | Bản | Để làm gì |
|---|---|---|
| Go | 1.26. Có bản 1.21 trở lên là được, Go tự tải bản đúng | Chạy máy chủ (BE) |
| Node.js, kèm npm | 22 trở lên | Build giao diện (FE) |
| Docker, kèm Docker Compose v2 | Bản mới | Chạy PostgreSQL, Redis, MinIO |
| make, curl, git | Bản có sẵn của hệ điều hành | Chạy lệnh, tải mã nguồn |

Không cần cài riêng PostgreSQL, Redis hay MinIO: Docker tự tải. Cần mạng Internet trong lần cài đầu và khoảng 3 GB ổ đĩa trống.

### Cài phần mềm

**Windows, khi cần sửa code hoặc dùng Docker:** chạy trong WSL2. Mở PowerShell bằng quyền quản trị, chạy `wsl --install -d Ubuntu`, khởi động lại máy. Cài [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/), vào Settings → Resources → WSL integration và bật Ubuntu. Các bước sau làm trong cửa sổ Ubuntu. Để mã nguồn trong `~/`, đừng để trong `/mnt/c`, vì ở đó chạy rất chậm.

**Ubuntu, WSL:**

```bash
sudo apt update && sudo apt install -y build-essential curl git
```

- Go: làm theo https://go.dev/doc/install. Bản trong `apt` có thể quá cũ.
- Node.js: cài bằng `nvm` theo https://github.com/nvm-sh/nvm, rồi chạy `nvm install 22`.
- Docker: dùng Docker Desktop, hoặc trên Ubuntu thật làm theo https://docs.docker.com/engine/install/ubuntu.

**macOS:** cài [Homebrew](https://brew.sh) và [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/), rồi:

```bash
xcode-select --install
```

```bash
brew install go node
```

### Kiểm tra máy
Trong thư mục gốc của dự án. Lệnh này chỉ xem, không thay đổi gì:

```bash
./scripts/stayflow.sh doctor
```

### Cài StayFlow

```bash
./scripts/stayflow.sh setup
```

Lệnh này tạo `stayflow_be/config/local.yaml` với khóa ngẫu nhiên, bật PostgreSQL, Redis, MinIO, build, rồi tạo 11 phòng và các tài khoản. Chạy lại bao nhiêu lần cũng được, không ghi đè khóa hay dữ liệu.

**Làm ngay sau khi cài:** mở `stayflow_be/config/local.yaml`, chép `encryption_key` ra một nơi khác máy này. Mất khóa là mất ảnh giấy tờ và mọi bản sao lưu. Khóa tạo thế nào và khi nào không được đổi: [OPERATIONS.md](OPERATIONS.md), mục Khóa mã hóa.

Muốn có dữ liệu mẫu để xem thử:

```bash
make -C stayflow_be sample
```

## 2. Chạy

### Dùng bình thường

```bash
./scripts/stayflow.sh start
```

Để cửa sổ này mở. Bấm Ctrl+C là dừng máy chủ.

| Địa chỉ | Trang |
|---|---|
| http://127.0.0.1:8080 | Trang giới thiệu |
| http://127.0.0.1:8080/manage | Trang quản lý. Lần đầu: `manage` / `manage@12345`, app bắt đổi ngay |
| http://127.0.0.1:9101 | Kho ảnh MinIO, tên `stayflow`, mật khẩu là `secret_key` ở mục `s3` trong `local.yaml` |

### Khi đang sửa code

```bash
./scripts/stayflow.sh dev
```

Mở http://localhost:5173. Sửa giao diện thì trang tự cập nhật. Sửa code Go thì dừng rồi chạy lại. Đừng chạy `start` và `dev` cùng lúc, cả hai đều dùng cổng 8080.

### Các lệnh khác

| Việc | Lệnh |
|---|---|
| Xem phần nào đang chạy | `./scripts/stayflow.sh status` |
| Build lại sau khi lấy code mới | `./scripts/stayflow.sh update`, rồi chạy lại `start` |
| Sao lưu ngay | `./scripts/stayflow.sh backup` |
| Mở bản sao lưu ra xem | `./scripts/open-backup.sh` |
| Tắt PostgreSQL, Redis, MinIO, giữ dữ liệu | `./scripts/stayflow.sh stop` |

## 3. Lỗi hay gặp

| Thấy | Cách xử lý |
|---|---|
| `Docker chưa chạy` | Mở Docker Desktop, chờ báo Running. Trong WSL: bật WSL integration cho Ubuntu |
| `permission denied` khi gọi Docker trên Ubuntu | `sudo usermod -aG docker $USER`, đăng xuất rồi đăng nhập lại |
| `port is already allocated`, `address already in use` | Cổng đang bị chương trình khác dùng. Chạy `./scripts/stayflow.sh doctor` để biết cổng nào. Cổng 8080 đổi ở `server.port` trong `local.yaml` |
| `Bat bang make db` | Đã gọi thẳng `docker compose`. Dùng `./scripts/stayflow.sh start` hoặc `make -C stayflow_be db` |
| `password authentication failed` | `local.yaml` không còn khớp database đã tạo. Tìm lại file `local.yaml` cũ. **Đừng xóa volume Docker**, dữ liệu nằm trong đó |
| `Phiên đăng nhập đã hết` ngay sau khi đăng nhập | Đang mở bằng http mà `security.cookie_secure` là `true`. Máy local để `false` |
| Trang quản lý trắng sau khi cập nhật | `./scripts/stayflow.sh update`, chạy lại máy chủ, rồi tải lại trang bằng Ctrl+Shift+R |

**Không bao giờ chạy** `docker compose down -v` hoặc `docker volume rm` với `stayflow_pgdata`, `stayflow_files`: hai chỗ này chứa toàn bộ dữ liệu và ảnh.

Dùng Claude Code thì có thể nhờ agent `setup-local`: "dùng setup-local cài StayFlow trên máy này".

Đưa lên máy chủ thật: xem [Vận hành](OPERATIONS.md).

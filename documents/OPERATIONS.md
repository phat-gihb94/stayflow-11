# Vận hành

## Cài lần đầu trên máy

Windows: bấm đúp `StayFlow.cmd`, xem [phần 0 của SETUP.md](SETUP.md). Các lệnh dưới đây dành cho máy chạy Docker. Chưa có Go, Node.js hay Docker thì xem [SETUP.md](SETUP.md).

Cách nhanh: `./scripts/stayflow.sh setup` rồi `./scripts/stayflow.sh start`. Chạy lại không ghi đè khóa hay dữ liệu. Muốn làm từng bước thì vào `stayflow_be`:

| Lệnh | Việc |
|---|---|
| `make init` | Tạo `config/local.yaml` với mật khẩu, khóa ngẫu nhiên |
| `make db` | Bật PostgreSQL, MinIO và Redis |
| `make seed` | Tạo 11 phòng, tài khoản `manage` và 4 tài khoản khác |
| `make sample` | Thêm dữ liệu mẫu (không bắt buộc) |
| `make dev` | Chạy API |

Mật khẩu của 4 tài khoản kia nằm trong `data/mat-khau-ban-dau.txt`. Phát cho từng người xong thì xóa file này.

## Chuyển dữ liệu từ bản cũ

Dành cho người đang dùng StayFlow bản Next.js (thư mục có `data\stayflow.db`). Công cụ **chỉ đọc** bản cũ, không sửa gì ở đó.

1. Tắt app bản cũ và sao lưu nó một lần.
2. Chạy thử, chưa ghi gì:

```powershell
.\StayFlow.cmd chuyen "D:\thu-muc-ban-cu\data"
```

3. Đọc bảng đối chiếu: số khách, số đặt phòng, tiền phải trả, đã trả, tiền cọc đang giữ, doanh thu và chi phí từng tháng, số file. Có dòng nào ghi **LỆCH** thì dừng lại, đừng chuyển.
4. Chuyển thật: thêm `chay-that` vào cuối lệnh. Lệch một dòng là hủy hết, không chuyển dở dang.

- Chỉ chuyển được vào bản mới còn trống. Đã có khách hoặc đặt phòng thì công cụ từ chối.
- Mọi người đăng nhập bằng tên và mật khẩu của bản cũ. Tài khoản `manage` và các tài khoản tạo sẵn của bản mới bị khóa.
- Mật khẩu email không chuyển sang, phải điền lại nếu dùng.
- Giữ thư mục bản cũ cho tới khi bạn đã đối chiếu xong bằng mắt vài khách.

Không dùng Windows: `go run ./cmd/tool import-old <thư mục data> [chay-that]` trong `stayflow_be`, máy cần có Node.js.

## Khóa mã hóa (encryption_key)

Khóa nằm ở mục `security` trong `stayflow_be/config/local.yaml`. Không phải tự nghĩ ra: `./scripts/stayflow.sh setup` (hoặc `make init`) lấy 32 byte ngẫu nhiên từ hệ điều hành rồi viết ở dạng base64, dài 44 ký tự. Mỗi máy cài mới có một khóa khác nhau. File đã có thì lệnh giữ nguyên khóa cũ.

Muốn tự tạo cho máy hoàn toàn mới, lệnh sau cho ra khóa cùng loại:

```bash
openssl rand -base64 32
```

- **Dùng để:** mã hóa số giấy tờ, ảnh giấy tờ, mã cửa và các bản sao lưu (AES-256-GCM). Mật khẩu đăng nhập không dùng khóa này.
- **Đừng đổi khi đã có dữ liệu.** App chưa có chức năng đổi khóa: thay khóa là số giấy tờ, ảnh và bản sao lưu cũ không mở được nữa.
- **Sang máy mới thì chép khóa cũ,** không tạo khóa mới.
- Cất một bản trong trình quản lý mật khẩu, khác chỗ với bản sao lưu. Đừng chụp màn hình hay gửi khóa cho người khác: ai có khóa và bản sao lưu là đọc được dữ liệu khách.

## Việc phải làm trước khi dùng thật
1. `make clear-sample` để xóa dữ liệu mẫu.
2. Đăng nhập `manage` một lần để đặt mật khẩu mới, app bắt đổi ngay. Mật khẩu ban đầu nằm công khai trong mã nguồn.
3. Chép `encryption_key` trong `config/local.yaml` ra giấy, cất hai nơi khác máy chủ. **Mất khóa là mất số giấy tờ, ảnh và mọi bản sao lưu.** Không lưu khóa chung chỗ với bản sao lưu.
4. Đặt `backup.remote_dir` tới một nơi **ngoài máy này**, ví dụ thư mục Google Drive hoặc ổ cứng khác. MinIO đi kèm nằm cùng máy, máy hỏng là mất cả hai.
5. Điền Cấu hình: tên, địa chỉ, tài khoản ngân hàng, giá điện nước. Quét thử mã QR.
6. Làm theo mục 1 của [SEO.md](SEO.md) trước khi mở trang giới thiệu cho khách.
7. Tạo tài khoản trên cổng khai báo lưu trú của Bộ Công an.

## Sao lưu
- Tự chạy sau 15 phút ngừng sửa, chậm nhất 2 giờ một lần khi có thay đổi, và mỗi ngày một bản. Trước khi nâng cấp database cũng tự sao lưu.
- Mỗi bản được mở lại kiểm tra ngay sau khi tạo.
- Giữ 10 bản mới nhất, cộng bản cuối mỗi ngày: 7 ngày trong máy, 30 ngày ở `remote_dir`.
- Google Drive: máy có Drive for Desktop thì trỏ `remote_dir` vào một thư mục trong Drive. Máy chủ Linux thì dùng `rclone` đẩy thư mục đó lên theo lịch.

## MinIO (kho ảnh và file)
- Ảnh giấy tờ, hợp đồng, ảnh phòng được mã hóa rồi mới đưa vào MinIO. Bản sao lưu cũng được đẩy lên đó.
- Trang quản trị: http://127.0.0.1:9101, tên `stayflow`, mật khẩu là `s3.secret_key` trong `stayflow_be/config/local.yaml`. Chỉ mở được trong máy này.
- Dùng kho S3 khác (Cloudflare R2, AWS): sửa mục `s3` trong `config/local.yaml`, rồi `make move-files` để chép ảnh đang nằm trong máy lên.
- `make pull-backups` tải các bản sao lưu từ kho về `data/backups`.
- MinIO không còn phát hành bản cộng đồng, nên ở đây dùng bản do Chainguard build lại từ mã nguồn (`cgr.dev/chainguard/minio`).

## Redis (bộ nhớ tạm)
- Giúp trang nhanh hơn và đếm số lần gọi. Chỉ mở trong máy này, cổng 6390, mật khẩu là `redis.password` trong `stayflow_be/config/local.yaml`.
- Không cần sao lưu. Tắt hay mất Redis thì app vẫn chạy.
- Không muốn dùng: để trống `redis.addr` trong `config/local.yaml`.
- Máy cài từ trước: chạy `make init` để thêm mục còn thiếu, rồi `make db`.
- Giới hạn mỗi địa chỉ mạng trong một phút: `server.public_reads_per_minute` và `server.public_writes_per_minute`.

## Xem bên trong bản sao lưu
Chạy `./scripts/open-backup.sh`. Chi tiết: [BACKUP_GUIDE.md](BACKUP_GUIDE.md).

## Khôi phục
Trong app: Hệ thống → Sao lưu → Khôi phục. Hoặc bằng lệnh, sau khi tắt API:

```bash
cd stayflow_be && go run ./cmd/tool restore stayflow-20261227-120000.sfb
```

App tự sao lưu dữ liệu hiện tại trước khi thay. Bản cũ hơn phiên bản app vẫn khôi phục được, miễn các lần nâng cấp chỉ thêm bảng hoặc cột. Nên khôi phục thử mỗi tháng trên máy khác.

**Máy hỏng, sang máy mới:** cài như trên nhưng dùng lại `config/local.yaml` cũ (hoặc điền lại đúng `encryption_key`), chép bản `.sfb` và thư mục `files/` vào `data/backups/`, chạy `make db && make seed`, rồi khôi phục.

## Quên mật khẩu
Nhờ một quản lý khác đặt lại trong mục Tài khoản. Nếu không còn ai vào được:

```bash
cd stayflow_be && go run ./cmd/tool reset-password manage
```

Đặt lại mật khẩu cũng tắt đăng nhập hai bước của tài khoản đó, nên mất điện thoại vẫn vào lại được.

## Đưa lên máy chủ (VPS)

1. Build:

```bash
cd stayflow_be && make build
```

```bash
cd stayflow_fe && npm ci && npm run build
```

2. Chép `bin/`, `config/local.yaml`, `docker-compose.yml` và `stayflow_fe/dist` lên máy chủ.
3. Sửa `config/local.yaml`: `app.env: prod`, `server.web_dir: /srv/stayflow/dist`, `security.cookie_secure: true`, `server.trusted_proxies: ["127.0.0.1"]`. API vẫn chỉ nghe ở `127.0.0.1`.
4. Caddy tự lo HTTPS. Go phục vụ cả giao diện lẫn API, nên chỉ cần chuyển tiếp:

```
ten-mien-cua-ban.vn {
	encode zstd gzip
	reverse_proxy 127.0.0.1:8080
}
```

5. Bật PostgreSQL, Redis và MinIO: `./bin/tool compose up -d --wait` (chạy trong thư mục có `config/local.yaml`). Chạy API bằng systemd:

```ini
[Unit]
Description=StayFlow 11
After=docker.service

[Service]
WorkingDirectory=/srv/stayflow
ExecStart=/srv/stayflow/bin/server
User=stayflow
Restart=on-failure
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/srv/stayflow/data

[Install]
WantedBy=multi-user.target
```

6. Tường lửa chỉ mở 22, 80, 443. Không mở 8080, 5440, 9100, 9101, 6390.
7. Mỗi quản lý bật **đăng nhập hai bước** (bấm tên mình ở góc dưới bên trái) trước khi cho tên miền chạy. Từ lúc này ai cũng mở được trang đăng nhập.

Phần này viết theo cấu hình của app, **chưa chạy thử trên một VPS thật**.

## Nâng cấp
Sao lưu, build bản mới, chép đè `bin/` và `dist/`, khởi động lại. Database tự nâng cấp. Có lỗi thì chép lại bản cũ và khôi phục bản sao lưu vừa tạo.

## Dùng từ điện thoại cùng Wi-Fi
Chỉ để thử, vì đường truyền chưa mã hóa. Chạy `npm run dev -- --host` rồi mở địa chỉ Network hiện ra. Chạy trong WSL2 thì cần bật `networkingMode=mirrored` trong `.wslconfig`. Wi-Fi của khách phải tách khỏi Wi-Fi này.

Trên Windows dùng `StayFlow.cmd`: đổi `server.host` trong `stayflow_be\config\local.yaml` thành `0.0.0.0`, mở lại app, cho phép khi tường lửa hỏi (chỉ chọn mạng riêng), rồi vào `http://<địa chỉ IP của máy>:8080` từ điện thoại. Cách này **chưa thử trên điện thoại thật**.

## Thư báo khi có khách hỏi phòng

Điền mục `email` trong `config/local.yaml` (mẫu ở `config.example.yaml`), rồi khởi động lại.

1. Bật xác minh hai bước cho tài khoản Gmail, tạo **mật khẩu ứng dụng** và điền vào `from_email_password`. Không dùng mật khẩu Gmail thật.
2. `test_to` có giá trị thì mọi thư chỉ tới địa chỉ đó. **Khi chạy thật phải để trống.**
3. Địa chỉ nhận đặt trong app, ở **Cấu hình**. Bấm **Gửi thư thử** để kiểm tra.

Gửi lỗi thì app thử lại thưa dần trong 2 ngày. Thư không chứa tên, số liên hệ hay lời nhắn của khách.

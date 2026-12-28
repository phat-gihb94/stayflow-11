# Kiến trúc

```
Trình duyệt ──HTTPS──> Caddy ──> stayflow_be (127.0.0.1:8080)
                                   ├── /api       nghiệp vụ ──> PostgreSQL (127.0.0.1:5440)
                                   ├── /, /phong, /blog… trang có sẵn chữ và thẻ SEO, rồi React chạy tiếp
                                   ├── còn lại    file tĩnh stayflow_fe/dist
                                   ├── kết quả tính sẵn, đếm số lần gọi ──> Redis (127.0.0.1:6390)
                                   └── ảnh, file, bản sao lưu (đã mã hóa) ──> MinIO (127.0.0.1:9100)
```

FE và API cùng một tên miền, nên không cần mở CORS và cookie đăng nhập không đi ra trang khác.

## Công nghệ đang dùng

Phiên bản lấy từ `go.mod`, `package.json` và `docker-compose.yml` ngày 28/12/2026. Khi nâng cấp thư viện thì sửa bảng này.

### Máy chủ (`stayflow_be`)
| Công nghệ | Dùng để |
|---|---|
| Go 1.26 | Ngôn ngữ của toàn bộ API |
| Gin 1.13 | Nhận request, chia đường dẫn, kiểm tra dữ liệu vào |
| pgx 5.14 và sqlc | Nói chuyện với PostgreSQL. Viết SQL thật, sqlc sinh ra hàm Go có kiểu |
| goose 3.30 | Nâng cấp cấu trúc database theo từng file, tự chạy khi mở app |
| go-redis 9.24 | Nói chuyện với Redis |
| minio-go 7.4 | Đưa ảnh, file, bản sao lưu lên MinIO hoặc kho S3 khác |
| excelize 2.11 | Tạo mọi file Excel |
| go-pdf/fpdf 0.12, go-qrcode | File PDF hóa đơn gửi qua email (`internal/pdf`) và mã VietQR trong đó. Phông Be Vietnam Pro và Noto Sans (Nga, Hàn, Trung) đã cắt bớt, nằm trong `internal/pdf/fonts` |
| viper 1.20 | Đọc cấu hình và khóa từ `config/local.yaml` |
| zap 1.27, lumberjack | Ghi log ra file và tự xoay file |
| golang.org/x/crypto | Băm mật khẩu bằng scrypt. Mã hóa AES-256-GCM dùng thư viện chuẩn của Go |

### Giao diện (`stayflow_fe`)
| Công nghệ | Dùng để |
|---|---|
| React 19, TypeScript 5.9 | Viết màn hình |
| Vite 7 | Chạy khi lập trình và build bản thật |
| Tailwind CSS 4, shadcn/ui trên Radix UI | Kiểu dáng, hộp thoại, menu |
| TipTap 3 | Khung soạn bài viết |
| TanStack Query 5, axios | Gọi API, giữ và làm mới dữ liệu trên màn hình |
| React Router 7 | Chuyển trang |
| Recharts 3 | Biểu đồ |
| Tabler Icons | Biểu tượng |
| html-to-image, qrcode.react | Lưu phiếu thành ảnh, vẽ mã QR |
| jsQR, tesseract.js 7 | Đọc mã QR căn cước và mã hộ chiếu ngay trên trình duyệt. Bộ nhận chữ ở `stayflow_fe/public/ocr`, chỉ tải khi có ảnh cần đọc |

### Nơi chứa dữ liệu (Docker)
| Công nghệ | Giữ gì | Mất thì sao |
|---|---|---|
| PostgreSQL 17 | Mọi dữ liệu nghiệp vụ | Phải khôi phục từ bản sao lưu |
| MinIO (chuẩn S3) | Ảnh, file đã mã hóa, bản sao lưu | Mất ảnh và file, trừ khi còn bản sao lưu |
| Redis 7 | Kết quả tính sẵn, bộ đếm số lần gọi | Không mất gì, app tự tính lại |

### Phục vụ và kiểm tra
| Công nghệ | Dùng để |
|---|---|
| Caddy | HTTPS và nén khi đưa lên máy chủ |
| Gmail SMTP | Thư báo khi có khách hỏi phòng |
| VietQR | Mã chuyển khoản, app tự sinh, không gọi ra ngoài |
| go test, go vet, govulncheck, ESLint, tsc | Kiểm tra trước khi giao |
| Playwright | Mở trình duyệt thật để chụp và thử màn hình |
| ComfyUI | Vẽ ảnh minh họa một lần lúc làm app, app chạy không cần |

## Redis giữ gì

- Chỉ giữ kết quả của: thông tin và danh sách phòng công khai, bài viết công khai (không cất kết quả tìm kiếm), báo cáo, phân tích. **Không bao giờ giữ dữ liệu khách, phiên đăng nhập hay quyền.**
- Mỗi lần có thao tác ghi (`s.write`) hoặc khôi phục, số phiên bản của bộ nhớ tăng một, nên kết quả cũ bị bỏ hết. Không có chuyện sửa xong vẫn thấy số cũ.
- Đếm số lần gọi: theo địa chỉ với trang công khai, theo tài khoản với phần quản lý (`server.user_calls_per_minute`, mặc định 600 lần một phút).
- Danh sách trong phần quản lý KHÔNG cất vào Redis: đo được 2 đến 5 ms, trong đó khoảng 2 ms là kiểm tra đăng nhập, cất lại không nhanh hơn mà còn đưa tên khách ra ngoài database.
- Redis tắt thì app vẫn chạy, chỉ chậm hơn. Bộ đếm số lần gọi chuyển sang đếm trong bộ nhớ của app.
- Đo ngày 28/12/2026 trên máy lập trình, dữ liệu mẫu, 8 luồng cùng gọi, thời gian ở giữa (p50):

| API | Không có Redis | Có Redis |
|---|---|---|
| Thông tin công khai | 5,4 ms | 1,6 ms |
| Danh sách phòng công khai | 15,5 ms | 1,8 ms |
| Tổng quan | 34,5 ms | 14,0 ms |
| Báo cáo năm | 22,9 ms | 3,2 ms |
| Phân tích năm | 19,8 ms | 5,0 ms |

## BE

| Thư mục | Việc |
|---|---|
| `cmd/server`, `cmd/tool` | Chạy API; công cụ dòng lệnh (khởi tạo, dữ liệu mẫu, sao lưu, khôi phục, đặt lại mật khẩu, chuyển dữ liệu bản cũ). `cmd/tool/native.go` là phần chạy không cần Docker mà `StayFlow.cmd` gọi |
| `internal/routes` | Danh sách mọi API, mỗi dòng ghi quyền cần có |
| `internal/middleware` | Header bảo mật, chống CSRF, đăng nhập, kiểm tra quyền, ghi log |
| `internal/controller` | Đọc request, gọi service, trả JSON |
| `internal/service` | Toàn bộ nghiệp vụ |
| `internal/repository` | Do sqlc sinh ra từ `sql/queries` |
| `internal/legacy` | Đọc database SQLite của bản cũ (qua Node, chỉ đọc), chuyển sang và đối chiếu |
| `internal/papers` | Soạn hợp đồng, phụ lục hai thứ tiếng và xuất file Word |
| `internal/tax` | Quy tắc thuế hộ kinh doanh: nhóm, ngưỡng, kỳ khai, ước tính, các dòng của mẫu 01/TKN-CNKD và file XML. Không đọc database |
| `internal/web` | Phục vụ giao diện đã build, thẻ SEO, `sitemap.xml`, `robots.txt` |
| `internal/cache` | Redis: giữ kết quả tính sẵn, đếm số lần gọi |
| `internal/backup` | Sao lưu, kiểm tra, khôi phục |
| `internal/constants/rbac.go` | Danh mục quyền, đồng bộ vào database khi khởi động |
| `sql/schema` | Migration, tự chạy khi mở app, có sao lưu trước |
| `pkg` | Tiện ích: ngày, lỗi, mã hóa, VietQR |

### Một thao tác ghi đi qua những đâu
1. `middleware.Secure`: thiếu header `X-StayFlow` thì từ chối (trang web khác không giả được).
2. `middleware.Auth`: đọc cookie phiên, **tính lại quyền từ database ở mỗi request**. Thu quyền là có hiệu lực ngay.
3. `middleware.Permission`: thiếu quyền thì 403.
4. `controller`: kiểm tra kiểu và giới hạn dữ liệu.
5. `service.write`: mở giao dịch, khóa dòng, kiểm tra nghiệp vụ, ghi, và ghi nhật ký. Quên nhật ký thì cả giao dịch bị hủy.

### Chống sai sót
- Trùng phòng: kiểm tra trong giao dịch có khóa phòng; có test 2 người đặt cùng lúc.
- Hai người sửa cùng lúc: cột `version`, người lưu sau được báo tải lại.
- Tiền: hóa đơn chụp lại giá lúc lập; khoản thu chỉ hủy, không xóa.

### Bảo mật
| Dữ liệu | Cách giữ |
|---|---|
| Mật khẩu | Băm scrypt |
| Đăng nhập hai bước | Khóa TOTP mã hóa AES-256-GCM; mã dự phòng chỉ giữ bản băm |
| Phiên đăng nhập | Mã ngẫu nhiên trong cookie httpOnly; database chỉ giữ bản băm |
| Số giấy tờ, mã cửa | Mã hóa AES-256-GCM trong database |
| Ảnh giấy tờ, hợp đồng | Mã hóa từng file, chỉ xem qua API có quyền |
| Bản sao lưu | Mã hóa trước khi ghi ra đĩa |
| SĐT, email, ngày sinh | Không mã hóa trong database, chỉ trả về khi có quyền |

Mọi khóa sinh ra từ một `encryption_key` trong `config/local.yaml`.

### Mã lỗi API
Trả về `{ code, message, fields }`. FE dựa vào `code`:

| Mã | Nghĩa |
|---|---|
| `INVALID` | Dữ liệu sai, `fields` chỉ rõ ô nào |
| `CONFIRM` | Cần người dùng xác nhận; gửi lại kèm `confirm: true` |
| `STALE` | Người khác vừa sửa |
| `CONFLICT` | Vướng dữ liệu khác, ví dụ trùng phòng |
| `UNAUTHORIZED`, `FORBIDDEN`, `MUST_CHANGE_PASSWORD` | Phiên và quyền |
| `TOO_MANY`, `WRONG_LOGIN` | Đăng nhập |

## FE

| Thư mục | Việc |
|---|---|
| `src/pages/public`, `src/pages/manage` | Trang công khai, trang quản lý |
| `src/print` | Bản in khổ giấy A4, A5 |
| `src/features` | Phần dùng chung theo nghiệp vụ |
| `src/components` | Khung trang, bảng, form, sơ đồ tòa nhà, biểu đồ |
| `src/data` | Menu và hướng dẫn từng màn |
| `src/services/api.ts` | Nơi duy nhất gọi API |

Sơ đồ tòa nhà vẽ bằng SVG theo `floor` và `position` của phòng trong database. Thêm phòng là sơ đồ tự thêm ô.

## Danh mục: không viết cứng trong code
Bảng `lookups` giữ tình trạng phòng, loại phòng, thông số, tiện ích, khu vực chụp ảnh, nguồn khách, mục đích, loại chi phí, kênh đặt phòng, mạng xã hội, kênh liên lạc. Người dùng sửa ở màn **Danh mục**, cả BE và FE đọc từ đó.

Các mã sau vẫn nằm trong code vì nghiệp vụ rẽ nhánh theo chúng: trạng thái đặt phòng, trạng thái hóa đơn, cách thanh toán, loại khoản tính tiền, và bốn trạng thái phòng tự tính (sẵn sàng, đang ở, chờ dọn, bảo trì).

Tình trạng phòng có hai lớp: lớp tự tính từ đặt phòng, dọn phòng, bảo trì; và lớp nhân viên tự đặt, ví dụ "Đang dọn". API công khai không bao giờ trả về cả hai.

## Vai trò
`OWNER` luôn có mọi quyền. `OPERATOR` (vận hành) và `VIEWER` (chỉ xem) sửa được quyền, và có thể tạo vai trò mới. Ủy quyền tạm thời là cộng thêm quyền của một vai trò trong khoảng ngày, tự hết hạn.

## Thông số và ảnh minh họa

- `config_values`: giá trị có thể đổi theo quy định hoặc cách làm việc. Đọc bằng `s.config(ctx)`. Thêm một thông số là thêm một dòng trong migration mới, màn hình tự hiện. Bí mật không để ở đây.
- `site_photos`: mỗi vị trí ảnh một dòng. `photo_id` trống thì FE dùng ảnh trong `src/assets/site/` kèm nhãn "Ảnh minh họa". Ảnh thêm của cùng vị trí nằm ở `site_slides`, tối đa 5 ảnh mỗi vị trí; trang đổi hình lần lượt.
- `faqs`, `posts`, `post_photos`: câu hỏi hay gặp và blog. Nội dung bài là chữ có đánh dấu đơn giản, `src/components/article.tsx` dựng thành trang và không bao giờ chèn HTML. API công khai chỉ trả bài đã đăng, câu hỏi đang hiện.
- Sơ đồ tòa nhà (`src/components/building.tsx`) cắt bốn ảnh trong `src/assets/building/` thành từng tầng rồi xếp theo `rooms.floor` và `rooms.position`. Bốn ảnh phải khớp nhau từng điểm ảnh; đổi ảnh thì đo lại các tọa độ ở đầu file.
- Các ảnh này tạo bằng ComfyUI (Z-Image Turbo và FLUX.2 klein). Mô tả và cách tạo thêm: [illustrations/](illustrations/README.md).

# StayFlow 11

Phần mềm quản lý căn hộ 11 phòng. Yêu cầu và lộ trình: [SPEC.md](SPEC.md).

**Đã xong:** Phase 0 và 1 (tài khoản, phân quyền, ủy quyền tạm thời, cấu hình, sao lưu mã hóa, màn hình tổng quan chỉ xem).
**Chưa có:** tạo booking, nhận/trả phòng, hóa đơn, báo cáo. Xem Phase 2–4 trong SPEC.

## Chạy app

Cần Node.js 24. Lần đầu:

```powershell
npm install
npm run setup
npm run build
```

Mỗi lần dùng:

```powershell
npm start
```

Mở `http://localhost:3000`. Mật khẩu ban đầu của 4 tài khoản nằm trong `data/mat-khau-ban-dau.txt`; mỗi người phải đổi ở lần đăng nhập đầu. Xong thì xóa file đó.

## Vào bằng điện thoại cùng Wi-Fi

1. Khi `npm start`, app in ra dòng `Network: http://<địa chỉ>:3000`. Mở địa chỉ đó trên điện thoại.
2. Trên máy chạy app, vào Settings → Network & internet → Wi-Fi → tên mạng, chọn **Private network**. Chỉ làm vậy với Wi-Fi nhà.
3. Nếu vẫn không vào được, mở PowerShell bằng quyền quản trị và cho phép cổng 3000 trong mạng riêng:

```powershell
New-NetFirewallRule -DisplayName "StayFlow 11" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

Wi-Fi của khách phải tách khỏi Wi-Fi này.

## Việc cần làm một lần

- **Sao lưu → Hiện khóa để in.** In ra giấy, cất 2 nơi, không lưu trên Google Drive. Mất khóa và hỏng máy cùng lúc thì không ai lấy lại được dữ liệu.
- **Sao lưu → Thư mục Google Drive.** Cài Google Drive for Desktop, rồi nhập một thư mục trong Drive.
- Trước khi dùng thật: `npm run db:clear-sample` để xóa dữ liệu mẫu.

## Lệnh khác

| Lệnh | Việc |
|---|---|
| `npm run backup` | Sao lưu ngay |
| `npm run restore` | Xem danh sách bản sao lưu và cách khôi phục (tắt app trước) |
| `npm run user:reset-password -- quanly1` | Đặt lại mật khẩu khi cả hai quản lý đều quên |
| `npm test` | Chạy kiểm thử, dùng dữ liệu tạm |

## Máy hỏng, chuyển sang máy mới

Cài app như trên, vào **Sao lưu**, nhập thư mục Google Drive, chọn bản mới nhất, rồi nhập khóa đã in.

## Cấu trúc

- `data/`: toàn bộ dữ liệu thật. Không đưa lên git.
- `prisma/schema.prisma`: cấu trúc database.
- `src/server/`: nghiệp vụ. Mọi hàm kiểm tra quyền bằng `assertCan` và ghi nhật ký.
- `src/lib/backup/`: mã hóa, sao lưu, khôi phục, lịch chạy.
- `src/app/`: giao diện.

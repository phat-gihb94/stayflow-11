# StayFlow 11

Phần mềm quản lý căn hộ 11 phòng. Yêu cầu và lộ trình: [SPEC.md](SPEC.md).

**Đã xong:** Phase 0 đến 4, đọc ảnh giấy tờ và theo dõi hạn tạm trú (tài khoản, phân quyền, sao lưu mã hóa, lịch phòng, đặt phòng, nhận/trả phòng, khai báo lưu trú, thu tiền, cọc, điện nước, phiếu kèm mã VietQR, chi phí, bảo trì, báo cáo).
**Chưa có:** đưa lên VPS (Phase 5), Excel theo mẫu của cổng khai báo.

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

- **Cài đặt → Sao lưu → Hiện khóa để in.** In ra giấy, cất 2 nơi, không lưu trên Google Drive. Mất khóa và hỏng máy cùng lúc thì không ai lấy lại được dữ liệu.
- **Cài đặt → Sao lưu → Thư mục Google Drive.** Cài Google Drive for Desktop, rồi nhập một thư mục trong Drive.
- **Cài đặt → Cấu hình.** Nhập tài khoản ngân hàng để phiếu có mã QR, và giá điện nước để lập được phiếu tháng. Chuyển thử một khoản nhỏ bằng mã QR trước khi gửi phiếu cho khách. Ở đây cũng đổi được ký tự đầu của mã đặt phòng và các mốc nhắc gia hạn tạm trú.
- Trước khi dùng thật: tắt app, rồi chạy `npm run db:clear-sample` để xóa dữ liệu mẫu. Nếu bạn đã tạo booking để dùng thử, chạy `npm run db:clear-sample -- --tat-ca`: lệnh này xóa **mọi** booking, khách, thu chi, bảo trì, đồ thất lạc và hóa đơn điện nước, giữ phòng, tài khoản và cấu hình. App tự sao lưu trước khi xóa.

## Khi khách đến

Vào **Đặt phòng → Nhận phòng**, bấm **Bắt đầu nhận phòng** và làm từng bước. Khách dài hạn phải nhập số điện, số nước. Khách đến trước ngày hẹn thì tìm ở tab **Sắp đến**, bấm **Khách đến sớm**.

## Mỗi tháng với khách dài hạn

1. Cuối tháng, đọc đồng hồ rồi vào **Thu chi → Chốt điện nước và lập phiếu tháng**.
2. Mở từng phiếu, bấm **Lưu thành ảnh** và gửi cho khách.
3. Khi nhận được tiền, mở phiếu và bấm **Ghi thu tiền**. App không tự biết khách đã chuyển khoản.

Khi khách trả phòng, trang booking hướng dẫn 2 bước: lập phiếu cuối, rồi quyết toán tiền cọc.

## Đọc ảnh giấy tờ và hạn tạm trú

- Mở hồ sơ khách, chọn ảnh rồi bấm **Lưu ảnh và đọc thông tin**. App điền sẵn, bạn so với giấy tờ rồi bấm **Lưu thông tin**. Ô màu vàng là ô máy chưa chắc.
- **CCCD:** chụp mặt có mã QR (mặt trước với thẻ cũ, mặt sau với thẻ cấp từ 01/07/2024). **Hộ chiếu:** chụp trang có ảnh, thấy trọn hai dòng mã ở cuối trang. Ảnh tối hoặc lóa thì không đọc được, hãy chụp lại hoặc nhập tay.
- App chưa đọc được trang visa và dấu nhập cảnh. Hạn tạm trú phải nhập tay, hoặc bấm **Tính giúp hạn tạm trú từ ngày nhập cảnh** rồi so với dấu nhập cảnh.
- **Khai báo & tạm trú → Hạn tạm trú** liệt kê khách nước ngoài đang ở và sắp đến. App nhắc trước 14, 7 và 3 ngày (sửa được). Bấm **Nhắc khách** để lấy lời nhắc Anh – Việt soạn sẵn; bạn tự gửi, app không gửi thay.
- Danh sách loại tạm trú nằm trong `src/lib/permit-types.ts`.
- Ảnh được đọc trên máy chạy app, không gửi đi đâu.
- Danh sách miễn thị thực nằm trong `src/lib/stay-permit.ts`, tra ngày 27/12/2026. Chính sách đổi thì phải sửa ở đó.

## Lệnh khác

| Lệnh | Việc |
|---|---|
| `npm run backup` | Sao lưu ngay |
| `npm run restore` | Xem danh sách bản sao lưu và cách khôi phục (tắt app trước) |
| `npm run user:reset-password -- quanly1` | Đặt lại mật khẩu khi cả hai quản lý đều quên |
| `npm test` | Chạy kiểm thử, dùng dữ liệu tạm |
| `npm run dong-goi` | Tạo file zip cho người khác chạy thử trên Windows, ở `dong-goi/`. Chạy `npm run build` trước. Gói không kèm dữ liệu và mật khẩu của máy này |

## Máy hỏng, chuyển sang máy mới

Cài app như trên, vào **Cài đặt → Sao lưu**, nhập thư mục Google Drive, chọn bản mới nhất, rồi nhập khóa đã in.

## Cấu trúc

- `data/`: toàn bộ dữ liệu thật. Không đưa lên git.
- `prisma/schema.prisma`: cấu trúc database.
- `src/server/`: nghiệp vụ. Mọi hàm kiểm tra quyền bằng `assertCan` và ghi nhật ký.
- `src/lib/backup/`: mã hóa, sao lưu, khôi phục, lịch chạy.
- `src/app/`: giao diện.

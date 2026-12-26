# ĐẶC TẢ YÊU CẦU PHẦN MỀM QUẢN LÝ CĂN HỘ MINI (11 PHÒNG)
**Tên dự án (đề xuất):** StayFlow 11 (Mini-PMS lấy cảm hứng từ Smile PMS, tinh gọn cho mô hình căn hộ kết hợp)
**Mục tiêu:** Xây dựng ứng dụng web quản lý vận hành cho tòa nhà căn hộ quy mô 11 phòng, chạy song song 2 mô hình: **Thuê ngắn hạn (theo đêm/vài ngày)** và **Thuê dài hạn (từ 1 tháng trở lên)**. Tối ưu cho việc tự quản lý, thao tác nhanh trên cả máy tính và điện thoại.

---

## 1. Kiến trúc & Công nghệ đề xuất (Tech Stack)
Ưu tiên giải pháp **Full-stack trong 1 repo**, cài đặt đơn giản, chạy ổn định (Local/VPS/LAN), dễ sao lưu dữ liệu:
- **Framework:** Next.js (App Router) + TypeScript
- **UI/Styling:** Tailwind CSS + shadcn/ui + Lucide Icons (Giao diện sạch, hiện đại, hỗ trợ Responsive Mobile/Desktop)
- **Database & ORM:** SQLite + Prisma ORM (Lưu toàn bộ dữ liệu trong 1 file `.db`, dễ backup, không cần cài database server phức tạp)
- **Lưu trữ file:** Thư mục nội bộ `storage/uploads/` (lưu ảnh CCCD/Hộ chiếu, file PDF hợp đồng), chỉ phục vụ qua API có xác thực đăng nhập.
- **Tiện ích bổ trợ:**
  - Tạo mã **VietQR** tự động trên phiếu báo tiền (dùng chuẩn URL `https://img.vietqr.io/image/<BANK_ID>-<ACCOUNT_NO>-compact2.png?amount=...&addInfo=...`).
  - Xuất phiếu báo tiền ra ảnh PNG (`html-to-image`) hoặc in PDF để gửi nhanh qua Zalo/WhatsApp.
  - Xuất danh sách khai báo lưu trú ra file `.xlsx` / `.csv` (đảm bảo giữ nguyên số `0` ở đầu số CCCD/SĐT).

---

## 2. Phân quyền người dùng (2 vai trò)
1. **Admin (Chủ nhà):** Toàn quyền quản lý phòng, đặt phòng, hợp đồng, xem doanh thu, thu chi, chốt điện nước, xuất hóa đơn, quản lý người dùng.
2. **Staff (Nhân viên buồng phòng):** Chỉ xem được danh sách phòng cần dọn, lịch check-in/check-out trong ngày (không xem giá tiền/doanh thu), cập nhật trạng thái phòng (`DIRTY` -> `AVAILABLE`), ghi chú đồ thất lạc hoặc báo hỏng thiết bị.

---

## 3. Cấu trúc Cơ sở dữ liệu (Database Schema - Prisma)

1. **`User`**: `id`, `username`, `passwordHash`, `role` (`ADMIN | STAFF`), `fullName`.
2. **`Room`** (Cố định/mặc định 11 phòng, có thể sửa thông tin):
   - `id`, `roomNumber` (VD: P101, P201...), `floor`, `roomType` (Studio...), `defaultDailyPrice`, `defaultMonthlyPrice`, `status` (`AVAILABLE | OCCUPIED | DIRTY | MAINTENANCE`), `doorCode` (mã khóa cửa hiện tại), `notes`.
3. **`Guest`** (Khách hàng):
   - `id`, `fullName`, `phone`, `idNumber` (CCCD/Hộ chiếu - kiểu String), `nationality`, `licensePlate` (biển số xe), `idCardFrontUrl`, `idCardBackUrl`, `notes`, `createdAt`.
4. **`Booking`** (Quản lý chung cả Ngắn hạn & Dài hạn):
   - `id`, `roomId`, `guestId`, `bookingType` (`SHORT_TERM | LONG_TERM`), `source` (`DIRECT | AIRBNB | BOOKING | AGODA | ZALO`).
   - `checkInDate`, `checkOutDate` (với dài hạn là ngày hết hạn hợp đồng).
   - `agreedPrice` (giá/đêm hoặc giá/tháng), `depositAmount` (tiền cọc), `paymentDay` (ngày đóng tiền hàng tháng cho dài hạn).
   - `status` (`CONFIRMED | CHECKED_IN | CHECKED_OUT | CANCELLED`).
   - `isDeclared` (Boolean - đã khai báo lưu trú hay chưa), `contractFileUrl`, `notes`.
5. **`UtilityReading`** (Chỉ số điện nước cho thuê dài hạn):
   - `id`, `roomId`, `bookingId`, `month`, `year`.
   - `electricOld`, `electricNew`, `electricUnitPrice`.
   - `waterOld`, `waterNew`, `waterUnitPrice`.
   - `serviceFee` (rác, Wi-Fi, gửi xe...), `createdAt`.
6. **`Invoice`** (Hóa đơn / Phiếu báo tiền):
   - `id`, `bookingId`, `roomId`, `title` (VD: "Tiền phòng P201 - Tháng 12/2026" hoặc "Thanh toán lưu trú 3 đêm"), `roomCharge`, `utilityCharge`, `extraCharge` (phụ thu check-in sớm, giặt ủi...), `discount`, `depositDeducted`, `totalAmount`, `paidAmount`, `status` (`UNPAID | PARTIAL | PAID`), `dueDate`, `paidAt`, `notes`.
7. **`Expense`** (Sổ chi phí vận hành):
   - `id`, `date`, `category` (`ELECTRIC_WATER | LAUNDRY | AMENITIES | REPAIR | INTERNET | OTHER`), `amount`, `roomId` (tùy chọn), `description`.
8. **`MaintenanceLog`** (Nhật ký bảo trì thiết bị):
   - `id`, `roomId`, `equipment` (Máy lạnh, Khóa cửa, Ống nước...), `description`, `performedDate`, `nextDueDate`, `cost`, `status` (`PENDING | DONE`).
9. **`Setting`** (Cấu hình hệ thống):
   - Thông tin ngân hàng nhận tiền (Mã ngân hàng, Số tài khoản, Tên chủ tài khoản) để sinh mã VietQR, đơn giá điện/nước mặc định.

---

## 4. Yêu cầu chức năng chi tiết (MVP)

### 4.1. Màn hình Tổng quan & Sơ đồ phòng (Dashboard / Room Rack)
- **Thẻ thống kê nhanh:** Số phòng đang có khách (tách Ngắn hạn / Dài hạn), Số phòng trống sạch, Số phòng chờ dọn, Tổng công nợ chưa thu.
- **Lưới 11 phòng trực quan (Room Grid):** Mỗi thẻ phòng hiển thị: Số phòng, Trạng thái (mã màu: Xanh lá = Trống sạch, Xanh dương = Đang ở, Vàng = Chờ dọn, Đỏ = Bảo trì), Tên khách đang ở, Nhãn `Ngắn hạn` / `Dài hạn`, Ngày check-out dự kiến, Biểu tượng cảnh báo nếu **chưa khai báo lưu trú** hoặc **chưa thanh toán**.
- **Lịch phòng dạng Timeline (Calendar View):** Trục dọc là 11 phòng, trục ngang là các ngày trong tháng, hiển thị thanh ngang các booking để dễ kiểm tra phòng trống và tránh trùng lịch.

### 4.2. Quản lý Đặt phòng & Check-in / Check-out
- **Tạo Booking nhanh:** Chọn phòng, chọn khách cũ hoặc tạo khách mới ngay trong form, chọn loại `Ngắn hạn` hoặc `Dài hạn`. Tự động kiểm tra trùng lịch (chặn không cho đặt chồng ngày trên cùng 1 phòng).
- **Thao tác Check-in:** Đổi trạng thái booking sang `CHECKED_IN`, trạng thái phòng sang `OCCUPIED`, nhắc nhập ảnh CCCD/Hộ chiếu và cập nhật mã khóa cửa.
- **Thao tác Check-out:** Đổi trạng thái booking sang `CHECKED_OUT`, tự động chuyển trạng thái phòng sang `DIRTY` (Chờ dọn), hiển thị nhắc nhở **xóa mã khóa cửa cũ** và kiểm tra thanh toán hóa đơn.

### 4.3. Quản lý Khách hàng & Khai báo lưu trú
- Danh sách khách hàng tìm kiếm theo tên, SĐT, CCCD. Upload và xem ảnh CCCD/Hộ chiếu trực tiếp.
- **Bộ lọc Khai báo lưu trú:** Lọc nhanh các khách đang ở hoặc mới đến trong ngày có `isDeclared = false`.
- Nút **Xuất Excel/CSV khai báo lưu trú** (các cột: Họ tên, Số CCCD/Hộ chiếu, Quốc tịch, Phòng, Ngày đến, Ngày đi dự kiến) và nút đánh dấu hàng loạt **"Đã khai báo"**.

### 4.4. Chốt Điện Nước & Phiếu báo tiền (Billing & VietQR)
- **Màn hình chốt điện nước (Dài hạn):** Liệt kê tất cả các phòng đang ở dài hạn trong tháng. Tự động lấy `electricNew` / `waterNew` của tháng trước điền vào cột `electricOld` / `waterOld` tháng này. Chỉ cần nhập số mới -> hệ thống tự tính tiền và tạo `Invoice` hàng loạt.
- **Tạo hóa đơn (Ngắn hạn):** Tự động tính `Số đêm × Giá phòng` + Phụ thu – Tiền cọc.
- **Xem & Xuất Phiếu báo tiền:** Giao diện phiếu đẹp, rõ ràng (Chi tiết tiền phòng, chỉ số điện nước cũ/mới, phụ thu, tổng cộng) kèm **ảnh mã VietQR** tự động điền đúng số tiền và nội dung `P<Số phòng> <Tháng/Booking>`. Có nút **"Tải ảnh phiếu (PNG)"** để gửi Zalo cho khách và nút **"Xác nhận đã thu tiền"**.

### 4.5. Buồng phòng (Housekeeping) & Bảo trì
- Giao diện tối ưu cho điện thoại để nhân viên xem các phòng đang ở trạng thái `DIRTY`, bấm **"Đã dọn xong"** -> chuyển về `AVAILABLE`.
- Tab Nhật ký bảo trì: Ghi nhận ngày vệ sinh máy lạnh, thay pin khóa cửa, sửa chữa thiết bị theo từng phòng; cảnh báo khi đến hạn bảo trì định kỳ.

### 4.6. Báo cáo Thu – Chi
- Chọn lọc theo Tháng / Năm.
- Biểu đồ & số liệu: Tổng doanh thu (tách Dài hạn / Ngắn hạn), Tổng chi phí vận hành theo danh mục, **Lợi nhuận ròng (Thực thu – Thực chi)**, Tỷ lệ lấp đầy (Occupancy Rate) của 11 phòng.

---

## 5. Yêu cầu Phi chức năng & Quy chuẩn hiển thị
- **Ngôn ngữ:** Tiếng Việt 100%.
- **Định dạng:** Tiền tệ VNĐ (VD: `4.500.000 ₫`), ngày tháng `DD/MM/YYYY`.
- **Dữ liệu mẫu (Seed Data):** Tạo sẵn script `prisma/seed.ts` khởi tạo 1 tài khoản Admin, 1 tài khoản Staff, 11 phòng (VD: P101, P201, P202, P301, P302, P401, P402, P501, P502, P601, P602) cùng một vài booking mẫu (cả dài hạn và ngắn hạn) để kiểm thử ngay.

---

## 6. Lộ trình triển khai cho Claude Code (Thực hiện tuần tự)
*Yêu cầu Claude Code hoàn thành và kiểm thử (build không lỗi) xong từng Phase trước khi sang Phase tiếp theo:*

- **Phase 1 (Nền tảng & Database):** Khởi tạo dự án Next.js + Tailwind + shadcn/ui + Prisma (SQLite). Xây dựng Schema đầy đủ, script Seed 11 phòng, hệ thống đăng nhập (Admin/Staff) và Layout khung ứng dụng (Sidebar + Responsive Mobile Nav).
- **Phase 2 (Sơ đồ phòng & Booking Hybrid):** Xây dựng màn hình Room Grid, Lịch Timeline 11 phòng, quy trình Tạo Booking (có chống trùng lịch), Check-in/Check-out, quản lý Khách hàng (upload ảnh CCCD) và chức năng Khai báo lưu trú (xuất CSV/Excel).
- **Phase 3 (Điện nước, Hóa đơn & VietQR):** Xây dựng màn hình Chốt điện nước tháng, tạo Hóa đơn cho cả ngắn hạn & dài hạn, trang xem Phiếu báo tiền tích hợp mã VietQR và nút tải ảnh PNG, quản lý trạng thái thanh toán.
- **Phase 4 (Buồng phòng, Bảo trì & Báo cáo Thu-Chi):** Hoàn thiện giao diện Housekeeping cho Staff, Nhật ký bảo trì thiết bị, Sổ chi phí, Dashboard Báo cáo Thu-Chi & Lợi nhuận ròng, trang Cấu hình (Ngân hàng VietQR, giá điện nước mặc định).
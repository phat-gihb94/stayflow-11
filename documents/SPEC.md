# ĐẶC TẢ PHẦN MỀM QUẢN LÝ CĂN HỘ 11 PHÒNG (v3)

**Tên dự án:** StayFlow 11
**Phiên bản:** v3, ngày 27/12/2026: tách BE Go và FE React, thêm vai trò tùy chỉnh, kho, trang giới thiệu, đặt phòng theo đoàn (mục 11). Bản gốc lưu ở `SPEC.v1.md`.
**Mục tiêu:** Ứng dụng web quản lý một tòa căn hộ 11 phòng, chạy song song **thuê ngắn hạn** (theo đêm) và **thuê dài hạn** (từ 1 tháng). Dùng nhanh trên cả máy tính và điện thoại.

Ký hiệu: **[Giả định]** là điểm chủ nhà chưa xác nhận, xem lại ở mục 10.

---

## 1. Bối cảnh đã chốt

| Chủ đề | Quyết định |
|---|---|
| Tình trạng | Tòa nhà chưa vận hành, không có dữ liệu cũ cần chuyển |
| Nơi chạy | Xây và dùng thử trên máy ở nhà qua Wi-Fi. **Chuyển lên VPS trước khi đón khách đầu tiên**, để vào được từ mọi nơi |
| Google Drive | Lưu bản sao lưu đã mã hóa. Không dùng làm nơi chứa dữ liệu đang chạy (mục 6.7) |
| Chủ nhà đi vắng | Quản lý từ xa qua VPS, và ủy quyền tạm thời cho người chỉ xem (mục 3) |
| Người dùng | 4 người: 2 người vận hành, 2 người chỉ xem. Không có nhân viên buồng phòng |
| Khách | Phần lớn là khách nước ngoài, có cả khách Việt |
| Kênh OTA | Chưa bán trên Airbnb/Booking/Agoda. Chừa sẵn chỗ trong dữ liệu, làm ở Phase 6 |
| Giờ nhận/trả | 14:00 / 12:00. Không cho thuê theo giờ |
| Điện nước | Mỗi phòng có đồng hồ riêng. Chỉ tính tiền khách dài hạn |

---

## 2. Công nghệ

- **BE:** Go 1.26, Gin, PostgreSQL 17, sqlc, Redis, MinIO. Thư mục `stayflow_be/`. Danh sách đầy đủ: [ARCHITECTURE.md](ARCHITECTURE.md).
- **FE:** React 19, Vite, TypeScript, Tailwind CSS, shadcn/ui. Thư mục `stayflow_fe/`.
- **VietQR:** tự sinh mã trong app, không gọi `img.vietqr.io`. Nhờ vậy tải PNG không lỗi, chạy được khi mất mạng, và không gửi số tài khoản hay số tiền ra ngoài.
- **Xuất file:** PNG (`html-to-image`), in PDF từ trình duyệt, `.xlsx`/`.csv` giữ số 0 ở đầu.

**Quy ước dữ liệu**
- Tiền lưu bằng số nguyên VNĐ.
- Ngày nhận/trả phòng lưu dạng ngày thuần, không kèm giờ. Múi giờ `Asia/Ho_Chi_Minh`.
- Hóa đơn chụp lại đơn giá và chỉ số tại lúc lập. Sửa giá sau này không làm đổi hóa đơn cũ.

**Sẵn sàng chuyển sang VPS:** cấu hình và khóa nằm trong `stayflow_be/config/local.yaml`. Ảnh và bản sao lưu nằm trong `stayflow_be/data/`, database trong PostgreSQL. Cách chuyển máy: xem [OPERATIONS.md](OPERATIONS.md).

---

## 3. Người dùng và bảo mật

| Quyền | ADMIN (2 người) | VIEWER (2 người) |
|---|---|---|
| Tổng quan, lưới phòng, lịch timeline | Có | Chỉ xem |
| Người thuê: tên, quốc tịch, phòng, ngày ở | Có | Chỉ xem |
| Báo cáo và thống kê, gồm doanh thu | Có | Chỉ xem |
| Số và ảnh giấy tờ, SĐT, mã cửa | Có | Không **[Giả định]** |
| Tạo, sửa, hủy booking, khách, hóa đơn, khoản thu, chi phí, bảo trì | Có | Không |
| Cấu hình, tài khoản, sao lưu và khôi phục, nhật ký thao tác | Có | Không |

- Mỗi người một tài khoản riêng để biết ai đã làm gì.
- Quyền được kiểm tra ở **máy chủ** cho mọi thao tác, không chỉ ẩn nút trên giao diện. Dữ liệu VIEWER không được xem thì không gửi về trình duyệt.
- Hai ADMIN sửa cùng một mục cùng lúc: người lưu sau được báo dữ liệu đã đổi, không ghi đè.

**Ủy quyền tạm thời**
- ADMIN cho một VIEWER quyền vận hành trong một khoảng ngày. Hết hạn thì tự thu lại, hoặc ADMIN thu lại sớm.
- Trong thời gian đó, người được ủy quyền xem và làm được việc vận hành: booking, check-in/out, khách, giấy tờ, khai báo, thu tiền, chi phí, bảo trì, mã cửa.
- Vẫn **không** được: đổi Cấu hình và tài khoản ngân hàng, quản lý người dùng, tự ủy quyền, sao lưu và khôi phục, xem nhật ký, hủy hóa đơn hay khoản thu.
- Nhật ký ghi rõ thao tác được làm khi đang được ủy quyền.

**Yêu cầu bảo mật**
- Ảnh giấy tờ chỉ xem được qua API có đăng nhập, không nằm trong `public/`.
- Mật khẩu băm bằng thuật toán chuyên dụng. Khóa tạm thời khi nhập sai nhiều lần. Tài khoản `manage` tạo sẵn luôn phải đổi mật khẩu ở lần đăng nhập đầu.
- **Đăng nhập hai bước** (`internal/service/two_step.go`): mỗi người tự bật cho mình, dùng app xác thực trên điện thoại (chuẩn TOTP). Khóa mã hóa trong database, một mã không dùng được hai lần. Bật xong nhận 8 mã dự phòng, mỗi mã dùng một lần. Đặt lại mật khẩu cho ai thì hai bước của người đó cũng tắt, để mất điện thoại vẫn vào lại được.
- Khoản thu và hóa đơn không xóa hẳn, chỉ hủy kèm lý do.
- Ảnh giấy tờ tự nhắc xóa sau thời hạn cấu hình được kể từ ngày trả phòng, mặc định 12 tháng **[Giả định]**.
- **Wi-Fi của khách phải tách khỏi Wi-Fi chạy app.** Trong mạng nhà, app dùng HTTP chưa mã hóa, mà dữ liệu có hộ chiếu của khách.
- Máy chạy app bật mã hóa ổ đĩa BitLocker, để mất máy không lộ dữ liệu.
- Khi lên VPS bắt buộc có HTTPS.

---

## 4. Quy tắc nghiệp vụ

### 4.1. Lịch phòng
- Khoảng ở tính từ ngày nhận đến **trước** ngày trả. Khách A trả ngày 10 và khách B nhận ngày 10 là hợp lệ.
- Chặn đặt chồng với booking chưa hủy và với khoảng ngày khóa phòng để bảo trì. Kiểm tra trong cùng giao dịch database với lúc lưu.
- Khách ở quá ngày trả mà chưa check-out: phòng vẫn bị giữ và hiện cảnh báo.

### 4.2. Giá ngắn hạn
Giá mỗi đêm lấy theo thứ tự ưu tiên:
1. Giá sửa tay trong booking.
2. Giá đặt riêng cho phòng và ngày đó (lễ, Tết, cao điểm). Có thể áp cho nhiều phòng và nhiều ngày một lúc.
3. Giá cuối tuần của phòng. Mặc định áp cho đêm thứ Sáu và thứ Bảy **[Giả định]**.
4. Giá ngày thường của phòng.

Giá sự kiện: một sự kiện có tên, các đêm, các phòng và mức tăng hoặc giảm theo % hay số tiền. App tính từ giá thường hoặc cuối tuần của đêm đó, làm tròn lên theo `price.round_to`, rồi ghi thành giá riêng ở mục 2. Hai sự kiện không trùng ngày trên cùng phòng. Đặt phòng đã có giữ giá cũ. Bỏ sự kiện thì đêm đó trở lại giá thường.

Booking lưu giá từng đêm. Khách ngắn hạn **không** bị tính điện nước.

### 4.3. Tiền trả trước và tiền cọc
Hai loại này tách riêng hoàn toàn:

| | Ngắn hạn: trả trước | Dài hạn: tiền cọc |
|---|---|---|
| Bản chất | Một phần tiền phòng | Tiền giữ hộ khách |
| Mức | Quản lý tự nhập | Mặc định 1 tháng tiền phòng, sửa được. Thấp hơn 1 tháng thì cảnh báo và cần xác nhận |
| Doanh thu | Tính vào ngày nhận tiền | Không tính. Chỉ phần cấn trừ mới tính, vào ngày cấn trừ |
| Khi kết thúc | Trừ vào số còn phải trả | Cấn trừ tiền nợ, hư hỏng; hoàn phần còn lại |
| Khi hủy | Quản lý chọn giữ lại hoặc hoàn | Quản lý chọn giữ lại hoặc hoàn |

### 4.4. Tiền phòng dài hạn
- Thu **đầu tháng**, theo tháng dương lịch.
- Tháng lẻ (tháng nhận hoặc trả phòng) tính theo số đêm ở trong tháng đó:

| Số đêm trong tháng lẻ | Tiền phòng |
|---|---|
| 1–7 | 25% |
| 8–14 | 50% |
| 15–21 | 75% |
| Từ 22 | 100% |

- Các mốc và tỷ lệ sửa được trong Cấu hình. Quản lý sửa được số tiền trên từng hóa đơn, kèm lý do.
- Đúng 7, 14, 21 đêm thuộc bậc thấp hơn **[Giả định]**.
- Điện nước tháng trước cộng vào phiếu đầu tháng sau.
- **Giá sau gia hạn:** mỗi phụ lục ghi tháng bắt đầu giá mới. Tháng trước mốc đó vẫn tính giá cũ (`rentAt` trong `billing.go`). Tháng đã lập phiếu thì không chọn làm mốc được.
- **Trả phòng sớm khi đã lập phiếu:** tính lại các tháng từ tháng trả phòng trở đi theo số đêm ở thật. Phần đã tính dư thành dòng trừ "Tiền phòng tháng ..., điều chỉnh từ ...%". Dư trên số khách đã trả thì hoàn ngay lúc trả phòng, hoặc để lại hóa đơn trả dư và app hỏi xác nhận (`leaveCredit`, `creditRent`). Phí tháng đã thu không trả lại.
- **Ở thêm sau khi đã lập phiếu tháng lẻ:** phiếu đã tính theo số đêm cũ, nên phiếu kế tiếp có thêm dòng "Tiền phòng ở thêm tháng ..." bằng phần còn thiếu của tháng đó.

### 4.5. Điện nước
- **Chỉ số cũ không luôn bằng chỉ số tháng trước.** Phòng có thể vừa cho khách ngắn hạn ở, đồng hồ vẫn chạy. Vì vậy bắt buộc ghi chỉ số khi khách dài hạn **nhận phòng** và **trả phòng**.
- Tháng đầu: chỉ số cũ là chỉ số lúc nhận phòng. Các tháng sau: lấy chỉ số mới của kỳ trước.
- Số mới nhỏ hơn số cũ thì chặn, trừ khi đánh dấu thay đồng hồ và nhập đủ chỉ số của hai đồng hồ.
- Mức dùng tăng bất thường so với kỳ trước thì cảnh báo.
- Không điền sẵn đơn giá điện. ADMIN nhập trước lần chốt đầu tiên.
- Hằng tháng nhập tổng kWh và tổng tiền trên hóa đơn EVN. App cảnh báo khi đơn giá thu của khách cao hơn giá bình quân trên hóa đơn (mục 9). Giá bình quân bỏ phần lẻ dưới 1 đồng.
- Nút **Dùng giá** hạ đơn giá xuống đúng giá trên hóa đơn điện mới nhất, không dùng để tăng giá. Vẫn lập phiếu khi giá đang cao thì phải xác nhận, và nhật ký ghi rõ.
- Mỗi hóa đơn điện được so với tiền điện trên các phiếu của tháng đó. Mỗi phiếu xếp vào tháng chứa ngày giữa kỳ dùng điện. Dòng giảm giá nhập tay không được trừ trong phép so này.
- Mỗi lần ghi chỉ số kèm được một ảnh đồng hồ điện, một ảnh đồng hồ nước, không bắt buộc. Ảnh được mã hóa; chỉ người có quyền xem giấy tờ khách mới mở được.

### 4.6. Tình trạng phòng
Tách thành hai thông tin độc lập:
- **Có khách hay không:** suy ra từ booking, không nhập tay.
- **Dọn dẹp:** `CLEAN` hoặc `DIRTY`.

Bảo trì là khoảng ngày khóa phòng, hiện trên lịch. Màu hiển thị theo thứ tự ưu tiên: Đỏ (bảo trì), Xanh dương (đang ở), Tím (trống, đã có người đặt), Vàng (trống, chờ dọn), Xanh lá (trống, sạch).

**Đã đặt trước** (`RoomView.Reserved`) là phòng không có khách, không bị khóa, và có đặt phòng chưa nhận. App tự suy ra. Phòng đó chưa dọn hoặc đang có tình trạng đặt tay thì hiện thêm nhãn thứ hai và đếm ở cả hai mục trong chú giải; riêng biểu đồ tròn đếm một lần.

**Giá cạnh phòng:** phòng có khách là giá khách đang trả (tháng này, có tính phụ lục; hoặc đêm nay, ở quá ngày thì đêm cuối), chỉ người xem được tiền mới thấy. Phòng trống là giá niêm yết đêm nay.

### 4.7. Ví dụ bắt buộc đúng (dùng làm kiểm thử tự động)
1. **Nhận phòng dài hạn 20/01/2027, giá 8.000.000 ₫/tháng, cọc 1 tháng.** Tháng 1 có 12 đêm, tính 50% là 4.000.000 ₫. Thu khi nhận phòng: 12.000.000 ₫, trong đó doanh thu là 4.000.000 ₫.
2. **Phiếu tháng 02/2027 của khách trên.** 8.000.000 ₫ tiền phòng cộng điện nước từ 20/01 đến lần chốt cuối tháng 1.
3. **Ngắn hạn 3 đêm: 500.000, 500.000 và 700.000 ₫.** Phụ thu 100.000 ₫, trả trước 500.000 ₫. Tổng 1.800.000 ₫, còn thu 1.300.000 ₫.
4. **Trả phòng dài hạn, cọc 8.000.000 ₫.** Nợ điện nước 600.000 ₫, hư hỏng 400.000 ₫. Hoàn khách 7.000.000 ₫, doanh thu ghi thêm 1.000.000 ₫.
5. **Hóa đơn 8.000.000 ₫ trả 5.000.000 ₫ ngày 28/02 và 3.000.000 ₫ ngày 02/03.** Báo cáo tháng 2 ghi 5.000.000 ₫, tháng 3 ghi 3.000.000 ₫.

---

## 5. Cơ sở dữ liệu

Các bảng chính đều có `id`, `createdAt`, `updatedAt`.

**Hệ thống**
- **`User`**: `username`, `passwordHash`, `fullName`, `role` (`ADMIN | VIEWER`), `isActive`.
- **`RoleGrant`**: ủy quyền tạm thời. `userId`, `startsAt`, `endsAt`, `grantedById`, `revokedAt`.
- **`Session`**: phiên đăng nhập. `tokenHash`, `userId`, `expiresAt`.
- **`Setting`**: tài khoản ngân hàng, tên và địa chỉ cơ sở, giờ nhận/trả, bảng tỷ lệ tháng lẻ, đơn giá điện nước, ngày cuối tuần, thời hạn giữ ảnh giấy tờ.
- **`AuditLog`**: `userId`, `action`, `entity`, `entityId`, `before`, `after`.

**Phòng và giá**
- **`Room`**: `roomNumber` (duy nhất), `floor`, `roomType`, `maxGuests`, `dailyPrice`, `weekendPrice`, `monthlyPrice`, `cleanStatus`, `doorCode`, `notes`.
- **`RoomRate`**: `roomId`, `date`, `price`, `label`. Duy nhất theo phòng và ngày.
- **`RoomBlock`**: `roomId`, `startDate`, `endDate`, `reason`.

**Khách và booking**
- **`Guest`**: `fullName`, `gender`, `dateOfBirth`, `nationality`, `idType` (`CCCD | PASSPORT | OTHER`), `idNumber`, `residencePermitType`, `residencePermitExpiry`, `phone`, `email`, `licensePlate`, `idFrontPath`, `idBackPath`, `notes`.
- **`Booking`**: `code` (duy nhất), `roomId`, `primaryGuestId`, `type` (`SHORT_TERM | LONG_TERM`), `source` (`DIRECT | ZALO | AIRBNB | BOOKING | AGODA | OTHER`), `externalId`, `checkInDate`, `checkOutDate`, `actualCheckInAt`, `actualCheckOutAt`, `monthlyPrice`, `depositRequired`, `status` (`CONFIRMED | CHECKED_IN | CHECKED_OUT | CANCELLED | NO_SHOW`), `contractPath`, `notes`.
- **`BookingGuest`**: mọi người ở trong phòng. `bookingId`, `guestId`, `arrivedAt`, `leftAt`, `declaredAt`, `declaredById`, `declarationRef`.
- **`Visitor`**: người đến thăm. `bookingId`, `roomId`, `fullName`, `idType`, `idNumber` (mã hóa), `phone`, `arrivedAt`, `leftAt`, `recordedBy`.
- **`DataRequest`**: yêu cầu về dữ liệu cá nhân. `guestId`, `personName`, `kind` (`VIEW | CORRECT | WITHDRAW | DELETE`), `receivedDate`, `ackedAt`, `extended`, `doneAt`, `doneBy`, `result`.
- **`BookingNight`**: `bookingId`, `date`, `price`. Dùng cho ngắn hạn.
- **`BookingChange`**: lịch sử gia hạn, chuyển phòng, đổi giá. Gồm ngày hiệu lực, giá trị cũ và mới.
- **`BookingFee`**: phí dịch vụ cố định hằng tháng của booking dài hạn. `bookingId`, `name`, `amount`, `isActive`.

**Tiền**
- **`UtilityReading`**: `roomId`, `bookingId`, `readAt`, `kind` (`MOVE_IN | MONTHLY | MOVE_OUT | METER_OLD_END | METER_NEW_START`), `electric`, `water`, `photoPath`.
- **`UtilityBill`**: `month`, `year`, `type` (`ELECTRIC | WATER`), `totalUsage`, `totalAmount`.
- **`Invoice`**: `number` (duy nhất), `bookingId`, `periodStart`, `periodEnd`, `total`, `dueDate`, `status` (`UNPAID | PARTIAL | PAID | VOID`), `voidReason`, `notes`. Trạng thái tính từ các khoản thu.
- **`InvoiceItem`**: `invoiceId`, `type` (`ROOM | ELECTRIC | WATER | SERVICE | EXTRA | DAMAGE | DISCOUNT`), `description`, `quantity`, `unitPrice`, `amount`, `oldReading`, `newReading`.
- **`Payment`**: `bookingId`, `invoiceId` (trống khi là tiền trả trước), `direction` (`IN | REFUND`), `amount`, `method` (`CASH | TRANSFER | CARD | OTA | DEPOSIT`), `paidAt`, `receivedById`, `voidedAt`.
- **`DepositEntry`**: `bookingId`, `type` (`RECEIVED | APPLIED | REFUNDED | FORFEITED`), `amount`, `date`, `method`, `notes`.
- **`Expense`**: `date`, `category` (`ELECTRIC_WATER | LAUNDRY | AMENITIES | REPAIR | INTERNET | OTA_FEE | TAX | OTHER`), `amount`, `roomId`, `maintenanceId`, `description`.

**Vận hành**
- **`Maintenance`**: `roomId`, `equipment`, `description`, `reportedAt`, `performedDate`, `intervalDays`, `nextDueDate`, `status` (`PENDING | DONE`). Chi phí chỉ lưu ở `Expense` để không tính hai lần.
- **`RoomAsset`**: tài sản của phòng. `roomId`, `position`, `name`, `nameEn`, `quantity`, `condition` (`NEW | GOOD | WORN | FAULTY`), `price`, `note`.
- **`BookingAsset`**: bản bàn giao, chép từ `RoomAsset` lúc nhận phòng. Thêm `bookingId`, `assetId`.
- **`AssetIssue`**: món hỏng hoặc mất. `bookingAssetId`, `kind` (`DAMAGED | LOST`), `quantity`, `note`, `chargeId`, `maintenanceId`.
- **`LostItem`**: `roomId`, `bookingId`, `description`, `foundAt`, `returnedAt`.
- **`CleaningLog`**: `roomId`, `userId`, `cleanedAt`.

---

## 6. Chức năng

### 6.1. Tổng quan
- Số phòng đang ở (tách ngắn và dài hạn), trống sạch, chờ dọn, công nợ, tiền cọc đang giữ.
- Việc hôm nay: khách đến, khách đi, **khách chưa khai báo**, hóa đơn quá hạn, hợp đồng hết hạn trong 30 ngày, bảo trì đến hạn, giấy tờ tạm trú sắp hết hạn.
- Lưới 11 phòng: số phòng, màu trạng thái, tên khách, loại thuê, ngày trả, biểu tượng cảnh báo.
- Lịch timeline: 11 phòng theo ngày trong tháng, có cả khoảng bảo trì. Bấm ô trống để tạo booking.
- **Ghi chú chung** (`shared_notes`): ai xem được Tổng quan đều đọc được; viết, sửa, đánh dấu xong, xóa cần quyền `notes:manage`. Tối đa 500 ký tự. Hiện mọi ghi chú chưa xong và 10 ghi chú xong gần nhất. Nhật ký chỉ ghi 60 ký tự đầu.

### 6.2. Booking
- **Mã đặt phòng:** ký tự đầu theo kênh (`lookups.code_prefix`, 2 đến 4 chữ cái, mặc định `BK`) cộng số thứ tự chạy chung cho mọi kênh, như `AG00012`. Đổi ký tự đầu không đổi mã cũ. Không dùng được `MAU` vì lệnh xóa dữ liệu mẫu tìm theo chữ này.
- **Mã trên kênh** (`bookings.external_id`): mã của Agoda, Booking.com, Airbnb. Mỗi kênh không nhập trùng, không phân biệt hoa thường; các phòng cùng đoàn dùng chung một mã; đặt phòng đã hủy thì mã nhập lại được. Chỉ người có quyền xem thông tin riêng của khách mới thấy và tìm được.
- **Các tab:** Nhận phòng (tới hoặc quá ngày nhận), Sắp đến, Đang ở, Lịch sử (đã trả, đã hủy, không tới), Tất cả. Còn người chờ nhận phòng thì mở tab Nhận phòng trước. Tìm kiếm thì tìm trong mọi tab.
- **Khách đến sớm:** đổi được ngày nhận khi khách chưa nhận phòng. Kiểm tra lại phòng trống, đêm giữ lại giữ giá đã thỏa thuận, đêm thêm vào tính giá niêm yết, hóa đơn đổi theo. Lịch sử thay đổi ghi loại `DATES`.
- Tạo nhanh: chọn phòng, ngày, loại, khách cũ hoặc mới. Xem ngay giá từng đêm và sửa được.
- **Check-in:** nhập đủ người ở, chụp giấy tờ, thu tiền, đặt mã cửa. Dài hạn thêm chỉ số điện nước và tiền cọc. Kết thúc bằng màn hình khai báo lưu trú.
- **Check-out:** kiểm tra công nợ, nhắc đổi mã cửa, chuyển phòng sang `DIRTY`. Dài hạn thêm chỉ số cuối và quyết toán cọc. Còn nợ thì cảnh báo, vẫn cho trả phòng nếu xác nhận.
- Gia hạn, trả sớm, chuyển phòng, hủy, khách không đến.
- **Tài sản trong phòng** (`internal/service/assets.go`): mỗi phòng có danh sách món, số lượng, tình trạng, giá đền; chép sang phòng khác chỉ thêm món thiếu. Nhận phòng hoặc chuyển phòng thì chép lại vào booking, nên sửa danh sách sau đó không đổi biên bản cũ. Món đang mất không giao cho khách sau, món đang hỏng được ghi rõ.
- **Đối chiếu khi trả phòng:** mỗi món hỏng hoặc mất lập một khoản `DAMAGE` và một việc bảo trì, trong cùng một giao dịch. Khách theo đêm cộng vào hóa đơn đang có; khách theo tháng chờ phiếu kế tiếp, đã trả phòng thì vào phiếu cuối. Bỏ món ghi nhầm thì thêm dòng trừ lại, không xóa dòng cũ; khách đã trả tiền thì phải hoàn trước. Chưa kiểm tra trong 48 giờ thì trả phòng phải xác nhận.
- **Biên bản bàn giao phòng và tài sản:** hai thứ tiếng, một tờ ký hai lần, lúc nhận và lúc trả. Chưa nhận phòng thì in bản xem trước.
- **Hợp đồng thuê tháng:** app soạn sẵn hai thứ tiếng, in hoặc tải Word (`internal/papers`). Bên cho thuê điền một lần ở Cấu hình, số CCCD được mã hóa. Thiếu mục nào thì giấy để dòng chấm và màn hình liệt kê mục đó. Mẫu chỉ để tham khảo, cần luật sư xem trước khi dùng thật. Bản đã ký tải lên lưu kèm đặt phòng.
- **Phụ lục gia hạn** (`booking_renewals`): ngày trả mới, giá mới, tháng bắt đầu giá mới, tiền cọc mới (chỉ giữ hoặc tăng). Chỉ lập khi khách thuê tháng đang ở. Hợp đồng gốc in lại vẫn ghi điều khoản ban đầu. Chỉ hủy được phụ lục mới nhất, khi chưa qua ngày trả cũ và chưa có phiếu tính theo phụ lục.
- **Phiếu xác nhận đặt phòng:** tiếng Anh trước với khách nước ngoài, tiếng Việt với khách Việt. In, tải ảnh, chép chữ hoặc gửi email. Lưu lần gửi gần nhất. Ảnh bìa, logo, chính sách hủy sửa ở Cấu hình.
- **Phiếu chuyển tiền cọc:** có mã VietQR đúng số cọc còn thiếu. In phiếu không ghi nhận tiền; tiền về mới bấm ghi cọc.
- **Phiếu đăng ký lưu trú:** thêm tiền đã trả, còn lại, chỉ số điện nước lúc nhận; thông báo dữ liệu cá nhân ở trang sau.
- **Tin nhắn mẫu:** mỗi mẫu có mục "Dùng khi", app xếp mẫu hợp tình trạng của khách lên đầu. App chỉ soạn để chép, không tự gửi.

### 6.3. Khách và khai báo lưu trú
- Tìm theo tên, SĐT, số giấy tờ. Xem lịch sử ở.
- Theo dõi khai báo **theo từng người**, tách tab khách nước ngoài và khách Việt vì thời hạn khác nhau (mục 9).
- Cảnh báo đỏ ngay khi khách nước ngoài đã check-in mà chưa khai báo.
- Màn hình khai báo hiện đủ thông tin theo thứ tự cần nhập, có nút sao chép từng ô. App **không** tự gửi lên cổng của công an.
- Xuất Excel/CSV. Đánh dấu đã khai báo, lưu người làm, thời điểm và mã xác nhận.
- **File cho cổng:** chọn nhiều khách, tải file đúng mẫu của cổng Bộ Công an, cổng nhận xong thì đánh dấu cả nhóm. Khách thiếu thông tin thì không vào file được.
- Hồ sơ khách có thêm ngày cấp, nơi cấp, ngày hết hạn giấy tờ và địa chỉ thường trú; hợp đồng in ra tự điền các mục này.
- **Hạn tạm trú:** theo dõi khách nước ngoài đang ở hoặc sắp đến. Nhắc theo ba mốc trong Thông số hệ thống (mặc định 30, 7, 3 ngày), quá hạn thì nhắc mỗi ngày. Đã nhắc ở mốc nào thì đợi mốc kế tiếp; được gia hạn thì tính lại từ đầu; trả phòng không sau ngày hết hạn thì không nhắc. Lời nhắc hai thứ tiếng soạn sẵn để chép, app không tự gửi. Nhận phòng hoặc gia hạn quá hạn tạm trú thì hỏi lại một lần.
- **Người đến thăm:** chỉ ghi khi khách đang ở. Lưu tên, giấy tờ (mã hóa), ảnh, giờ vào, giờ ra, người ghi. Trả phòng thì tự ghi giờ ra cho người còn lại. Cần quyền xem giấy tờ.
- **Lịch sử khách:** mỗi dòng là một người ở một phòng, chuyển phòng giữa kỳ thì tách dòng theo giờ chuyển. Lọc theo phòng, tháng, đang ở. Người không có quyền xem giấy tờ thì không thấy số giấy tờ và người đến thăm.
- **Yêu cầu dữ liệu cá nhân:** báo đã nhận trong 2 ngày làm việc; làm xong trong 10 ngày (xem, sửa), 15 ngày (ngừng dùng), 20 ngày (xóa); gia hạn một lần, thêm đúng số ngày đó. App chỉ nhắc và ghi sổ, không tự xóa. Có bản thông báo hai thứ tiếng để in.

### 6.4. Hóa đơn
- Chốt điện nước: danh sách phòng dài hạn, nhập số mới, xem trước, rồi tạo phiếu hàng loạt. Mỗi kỳ một phòng chỉ tạo một lần.
- Phí dịch vụ (rác, Wi-Fi, gửi xe...) thêm từng dòng. Có thể lưu phí cố định cho từng booking.
- Phiếu báo tiền **song ngữ Việt – Anh**, kèm VietQR đúng số còn phải trả. Nội dung chuyển khoản là mã hóa đơn. Khách nước ngoài thuê theo đêm không quét được VietQR nên phiếu hiện cách trả bằng tiếng Anh (`invoice.pay_foreign_en`).
- Gửi phiếu qua email kèm PDF, sau khi thu tiền hoặc khi khách cần. Gửi lỗi không ảnh hưởng khoản thu.
- Gửi quyết toán trả phòng qua email kèm PDF, chỉ sau khi khách trả phòng. Số cuối = tổng hóa đơn − đã trả − tiền cọc đang giữ.
- Thư cảm ơn kèm link đánh giá (`review.url`): tự gửi một lần sau khi khách trả phòng `review.delay_hours` giờ và đã trả đủ tiền. Chưa có link thì không gửi. Mỗi địa chỉ một thư trong 30 ngày.
- Tải PNG, in PDF, ghi nhận thu tiền nhiều lần và nhiều hình thức.
- Phiếu báo tiền không thay cho hóa đơn điện tử theo quy định thuế.

### 6.5. Dọn phòng và bảo trì
- Danh sách phòng chờ dọn tối ưu cho điện thoại, một nút "Đã dọn xong".
- Báo hỏng, đồ thất lạc, lịch bảo trì định kỳ. Việc bảo trì gắn với một phòng hoặc với khu vực chung.

### 6.6. Báo cáo
- Theo tháng và năm: thực thu (ngắn hạn, dài hạn), chi phí theo danh mục, lợi nhuận, công nợ, tiền cọc đang giữ.
- Thực thu = khoản thu − hoàn tiền + phần cọc cấn trừ hoặc giữ lại. Tiền cọc nhận vào không phải doanh thu.
- Tỷ lệ lấp đầy = số đêm có khách / số đêm có thể bán, trừ ngày khóa phòng.
- **Doanh thu tính thuế** khác thực thu: ghi vào ngày khách trả phòng (theo đêm) hoặc theo tháng của phiếu (theo tháng), dù đã thu tiền hay chưa. Tiền cọc chỉ tính khi giữ lại. App nhắc ở Tổng quan và Báo cáo khi tổng của năm từ 80% ngưỡng và khi vượt ngưỡng.
- **Tờ khai thuế** (quyền `tax:manage`): mẫu 01/TKN-CNKD theo năm hoặc 6 tháng. App điền số, người dùng sửa được từng ô và phải ghi lý do. Có bản xem trước, in A4 ngang, file XML, danh sách khoản đã cộng, những khoản có thể còn thiếu, ước tính thuế cả năm. Luôn lập hai bản từ cùng số liệu: bản gộp chung (tiền thuê theo tháng cộng vào dịch vụ lưu trú ở mục I) và bản khai riêng (tiền thuê theo tháng ở mục II, hoặc để ngoài nếu chọn khai mẫu 01/BĐS). `tax_profile.long_term_as` là bản chọn để nộp. File XML chưa ghi được mục II. Doanh thu kinh doanh vượt ngưỡng thì app dừng lập bản đó và báo phải dùng mẫu 01/CNKD theo quý. App không tự nộp.
- Xuất Excel.
- **Phân tích** (trong Tổng quan): chọn khoảng ngày, 12 chỉ số so với kỳ liền trước dài bằng nhau, biểu đồ theo ngày (tới 62 ngày) hoặc theo tháng, theo kênh, phòng, quốc tịch, tuổi nợ, và lịch sử từng khoản thu chi.
- **Hồ sơ cho cơ quan:** sổ doanh thu S1a-HKD, S2a-HKD, hóa đơn, chi phí, kho, sổ khách lưu trú, thống kê khách. Hai sổ dùng chung số liệu với tờ khai thuế nên không theo ngày thu tiền; S2a tách lưu trú, cho thuê theo tháng và bán hàng. Tỷ lệ thuế nằm ở Thông số hệ thống, để 0 tới khi chủ nhà hỏi cơ quan thuế.

### 6.7. Sao lưu mã hóa lên Google Drive

**Nguyên tắc:** dữ liệu gốc chỉ nằm ở một nơi là máy chạy app (máy nhà, sau này là VPS). Cả 4 người truy cập cùng máy đó nên luôn thấy cùng một dữ liệu. Drive giữ bản sao, không phải nơi đồng bộ hai chiều.

- **Khi nào:** tự động khoảng 15 phút sau lần sửa gần nhất, và một bản cố định mỗi ngày. Có nút "Sao lưu ngay".
- **Nội dung:** mỗi lần tạo một file chứa database và danh sách ảnh. Mỗi ảnh được mã hóa thành file riêng và chỉ tải lên một lần, nên các lần sau rất nhẹ. Lấy bản chụp nhất quán của database, không chép thẳng file đang mở.
- **Mã hóa:** AES-256-GCM **trước khi** rời máy. Người mở được Drive cũng không đọc được nội dung.
- **Đưa lên Drive:** app ghi file vào một thư mục cấu hình được. Trên máy nhà đó là thư mục của Google Drive for Desktop. Trên VPS (Linux) dùng `rclone` để đẩy thư mục này lên Drive. App không giữ mật khẩu Google.
- **Giữ lại:** 10 bản mới nhất, cộng bản cuối của mỗi ngày: 30 ngày trên Drive, 7 ngày trên máy.
- **Khôi phục:** ADMIN chọn file, nhập khóa, xem ngày và số liệu tóm tắt của bản đó rồi xác nhận. App tự sao lưu dữ liệu hiện tại trước khi thay.
- **Cảnh báo** khi quá 2 ngày chưa có bản mới. Kiểm tra bản sao lưu mở được ngay sau khi tạo.

**Khóa mã hóa:** in ra giấy, cất ở 2 nơi, không lưu trên chính Drive đó. **Mất khóa và hỏng máy cùng lúc thì không ai khôi phục được dữ liệu.**

---

## 7. Giao diện
- Tiếng Việt. Phiếu gửi khách song ngữ Việt – Anh.
- Tiền `4.500.000 ₫`, ngày `DD/MM/YYYY`.
- Mọi thao tác hằng ngày làm được trên điện thoại rộng 375px.
- **Dữ liệu mẫu:** 2 ADMIN, 2 VIEWER, 11 phòng (P101, P201, P202, P301, P302, P401, P402, P501, P502, P601, P602) và vài booking. Có lệnh xóa sạch dữ liệu mẫu trước khi dùng thật. Mật khẩu ban đầu được tạo ngẫu nhiên và phải đổi ở lần đăng nhập đầu.

---

## 8. Lộ trình

Mỗi phase xong khi build không lỗi, kiểm thử qua, và chủ nhà đã dùng thử.

| Phase | Nội dung | Coi là xong khi |
|---|---|---|
| 0. Chuẩn bị | Nâng Node 24, tạo git | Lệnh kiểm tra phiên bản đúng |
| 1. Nền tảng | Schema đầy đủ, dữ liệu mẫu, đăng nhập, khung giao diện, Cấu hình, tài khoản, ủy quyền tạm thời, sao lưu | Đăng nhập được từ điện thoại qua Wi-Fi; VIEWER bị chặn khi thử sửa dữ liệu; khôi phục thử được một bản sao lưu mã hóa |
| 2. Phòng và booking | Lưới phòng, timeline, giá theo ngày, booking, check-in/out, "Đã dọn xong", khách, khai báo | Không đặt chồng được; khách nước ngoài chưa khai báo hiện cảnh báo |
| 3. Tiền | Chỉ số điện nước, hóa đơn, khoản thu, cọc, VietQR, phiếu PNG | 5 ví dụ ở mục 4.7 đúng; quét thử QR bằng app ngân hàng đúng số tiền |
| 4. Vận hành và báo cáo | Bảo trì, đồ thất lạc, chi phí, báo cáo, xuất Excel | Báo cáo khớp với tổng khoản thu và chi |
| 5. Lên VPS (**trước khi đón khách**) | So giá VPS, tên miền, HTTPS, chuyển dữ liệu, sao lưu bằng rclone | Vào được bằng 4G; khôi phục thử được bản sao lưu trên VPS |
| 6. Sau này | Đồng bộ iCal, vai trò nhân viên | Làm khi chủ nhà quyết định |

**Ghi chú về iCal:** lấy lịch từ OTA về app làm được khi app còn ở máy nhà. Gửi lịch từ app lên OTA cần địa chỉ truy cập được từ Internet. iCal cập nhật trễ, nên khi chỉ có một chiều phải khóa ngày trên OTA bằng tay.

---

## 9. Pháp lý cần lưu ý

Tổng hợp ngày 26/12/2026, chủ yếu từ nguồn thứ cấp. **Cần hỏi lại công an phường, cơ quan thuế và điện lực trước khi vận hành.**

**Khách nước ngoài**
- Khai báo điện tử **ngay khi khách đến**. Bản giấy (mẫu NA17) nộp trong 12 giờ, vùng sâu vùng xa 24 giờ.
- Thông tin cần khai: họ tên, giới tính, ngày sinh, quốc tịch, số hộ chiếu, thời hạn chứng nhận tạm trú hoặc thẻ tạm trú, thời gian dự kiến ở.
- Cần tạo tài khoản khai báo **trước khi đón khách đầu tiên**. Tài khoản bị tạm khóa nếu 12 tháng không khai báo.
- Không khai báo 1–3 người: phạt 3–5 triệu; 4–8 người: 10–15 triệu; từ 9 người: 15–20 triệu. Tổ chức bị phạt gấp đôi.
- Nguồn: [Thông tư 87/2026/TT-BCA](https://lawplayer.com/vn/act/vn-congbao-469804), [Bộ Công an](https://bocongan.gov.vn/bai-viet/canh-bao-nguy-co-vi-pham-phap-luat-trong-khai-bao-tam-tru-cho-nguoi-nuoc-ngoai-tai-cac-co-so-luu-tru-1797239610).

**Khách Việt Nam**
- Thông báo trước 23 giờ ngày đến. Đến sau 23 giờ thì trước 8 giờ sáng hôm sau.
- Nguồn: [Thư Viện Pháp Luật](https://thuvienphapluat.vn/hoi-dap-phap-luat/thong-bao-luu-tru-truoc-may-gio-138094058.html).

**Mẫu giấy tờ lưu trú app đang theo**
- Khách Việt Nam: mẫu CT14, [Thông tư 116/2026/TT-BCA](https://ehotel.vn/mau-khai-bao-luu-tru-2026). Khách nước ngoài: mẫu NA17, Thông tư 70/2026/TT-BCA, [bản cũ hơn](https://luatvietnam.vn/bieu-mau/mau-na17-phieu-khai-bao-tam-tru-cua-nguoi-nuoc-ngoai-571-111775-article.html).
- Phiếu giấy: `internal/forms/na17.docx` và `ct14.docx` là file Word gốc của hai mẫu, chỉ thay dòng chấm bằng ô điền. `GET /declarations/form` trả nội dung từng ô cho trang in `/print/official-form`, `GET /declarations/form/word` trả file Word. Cần `guests:declare` và `guests:sensitive`. Bộ Công an đổi mẫu thì thay file Word và sửa `OfficialFormPrint.tsx`.
- Mã hồ sơ (`declaration_ref`) do cổng của Bộ Công an cấp, app chỉ lưu lại, không tự sinh. Mã đặt phòng (`bookings.code`) mới là mã của app.
- Các ô lấy từ bài giới thiệu mẫu, **chưa đối chiếu được file gốc**.
- File tải lên cổng (`internal/forms/portal.go`): `GET /declarations/portal` trả khách chưa khai báo và mục còn thiếu, `GET /declarations/portal/file?who=VN|FOREIGN&pick=id:lý_do,...` trả file, `POST /declarations/declared` đánh dấu cả nhóm. Tên sheet, tên cột và danh mục nước chép từ bản mẫu ở huongdankbtt.com, xem ngày 27/12/2026; **chưa thử tải lên cổng thật**. Mẫu đổi thì sửa `portal.go` và `portal_nations.txt`.

**Tiền điện**
- Không được thu cao hơn tiền trên hóa đơn điện. Vi phạm bị phạt 20–30 triệu và phải trả lại phần thu dư.
- Mức phạt nằm trong Nghị định 133/2026/NĐ-CP, hiệu lực từ 25/05/2026.
- Khách thuê dưới 12 tháng mà chủ nhà chưa kê khai đủ số người: các nguồn nói khác nhau là tính theo bậc 2 hay bậc 3. Hỏi điện lực, và kê khai số người để được tính định mức (4 người là một hộ).
- Biểu giá 5 bậc áp dụng từ 01/11/2026 (Quyết định 2892/QĐ-BCT), chưa đối chiếu văn bản gốc. Nên lấy hóa đơn điện lực mới nhất làm căn cứ, đừng dùng bảng giá cũ.
- Nguồn: [CafeF](https://cafef.vn/tat-ca-nguoi-thue-va-cho-thue-nha-chu-y-quy-dinh-ve-thu-tien-dien-moi-nhat-2026-188260527165333581.chn), [quanlyphong.com](https://www.quanlyphong.com/gia-dien-nha-tro).
- Nguồn: [Báo Văn Hóa](https://baovanhoa.vn/gia-dien-giam-nguoi-thue-tro-co-duoc-giam-tien-dien.html).

**Thuế**
- Ngưỡng miễn thuế là 1 tỷ đồng/năm. Lưu trú theo đêm và cho thuê theo tháng có cách tính khác nhau.
- Chưa rõ hai loại có cộng gộp để xét ngưỡng hay không. Nên hỏi cơ quan thuế bằng văn bản.
- Nguồn: [ehotel](https://ehotel.vn/thue-homestay-airbnb-2026), [ehkd](https://ehkd.xyz/bai-viet/vua-cho-thue-nha-vua-kinh-doanh-luu-tru-tinh-thue-2026).

- Sổ kế toán hộ kinh doanh: [Thông tư 152/2025/TT-BTC](https://luatvietan.vn/tai-tron-bo-mau-so-ke-toan-ho-kinh-doanh-pdf-tu-2026-theo-thong-tu-152-2025-tt-btc.html), mẫu S1a-HKD và S2a-HKD. Cột đã so với file mẫu tải về.
- Tờ khai thuế: mẫu 01/TKN-CNKD kèm Thông tư 89/2026/TT-BTC, trách nhiệm tự khai theo Điều 13 Nghị định 68/2026/NĐ-CP, tra cứu ngày 27/12/2026. File XML làm theo cấu trúc tag của mẫu nhưng chưa thử trên HTKK hay cổng thuế.
- Các nguồn còn nói khác nhau về ngưỡng (500 triệu hay 1 tỷ). App để sẵn 1 tỷ, sửa ở Thông số hệ thống.

**Chưa tra cứu:** đăng ký kinh doanh, phòng cháy chữa cháy, điều kiện an ninh trật tự, quy định của địa phương về cho thuê ngắn ngày, thời hạn được giữ ảnh giấy tờ.

---

## 10. Điểm cần chủ nhà xác nhận

| # | Điểm | Đang giả định |
|---|---|---|
| 1 | Người chỉ xem có thấy số và ảnh giấy tờ, SĐT, mã cửa? | Không |
| 2 | Ở đúng 7, 14, 21 đêm trong tháng lẻ | Tính bậc thấp hơn (25%, 50%, 75%) |
| 3 | Đêm cuối tuần | Thứ Sáu và thứ Bảy |
| 4 | Thời hạn giữ ảnh giấy tờ | 12 tháng sau khi trả phòng |

**Chủ nhà chuẩn bị, chưa cần ngay:** danh sách phòng thật và giá (trước khi dùng thật), tài khoản ngân hàng nhập thẳng vào app (Phase 3), đơn giá điện nước (Phase 3), mẫu hợp đồng nếu có.


---

## 11. Thay đổi ở v3

- Hai quyền `ADMIN`, `VIEWER` ở mục 3 thành ba vai trò có sẵn (Quản lý, Vận hành, Chỉ xem) và tạo thêm được vai trò riêng. Ủy quyền tạm thời là cộng thêm một vai trò trong khoảng ngày.
- Tên bảng và cột thật xem ở `stayflow_be/sql/schema/`. Mục 5 giữ lại để hiểu ý, không còn khớp từng chữ.
- Thêm: đặt phòng theo đoàn, kho và bán hàng vào phòng, quét mã QR căn cước, trang giới thiệu, bản in, Excel cho từng danh sách.
- Thêm: danh mục sửa được trong app, trang chi tiết từng phòng, ảnh phòng, trang giới thiệu hai thứ tiếng có SEO, yêu cầu đặt phòng từ khách, trang riêng cho khách đang ở.
- Thêm: trang giới thiệu 6 thứ tiếng, thư báo khi có khách hỏi phòng, phí tháng có số lượng, dịch vụ chung và dịch vụ riêng theo phòng.
- Thêm: bảng `config_values` (thuế, số ngày nhắc, thời hạn giữ dữ liệu). Hóa đơn chốt `tax_mode`, từng dòng chốt `tax_rate` lúc lập, nên đổi thông số không làm đổi hóa đơn cũ. Các ví dụ ở mục 4.7 tính với `tax.mode = NONE`.
- Thêm: bảng `site_photos`, ảnh chung của trang giới thiệu theo từng vị trí.
- Thêm: phân tích theo khoảng ngày, hồ sơ cho cơ quan, thông tin thị thực và nhập cảnh của khách nước ngoài (số thị thực được mã hóa), Redis.
- Thêm: tìm không dấu và phân trang ở mọi danh sách, giá sự kiện (`price_events`), dự báo phòng đã đặt 30 ngày tới, dịch vụ và nội quy trên trang từng phòng.
- Thêm: file Excel tổng quan (`/dashboard/export`), trang đầu có 8 biểu đồ Excel thật, trỏ vào số liệu ở các trang sau.
- Khách: đặt phòng bắt buộc họ tên và số điện thoại hoặc email; nhận phòng cảnh báo khi thiếu thông tin khai báo lưu trú. Ảnh giấy tờ chọn ngay trong form, không bắt buộc; mã QR căn cước và hai dòng mã cuối trang hộ chiếu đọc trong trình duyệt, ảnh không gửi đi đâu. Mã hộ chiếu chỉ được nhận khi khớp cả bốn mã kiểm tra; ô nào mới đọc được một lần thì nhắc người dùng nhìn lại.
- Thêm: trang Về chúng tôi, Câu hỏi thường gặp (`faqs`), Blog (`posts`), nhiều ảnh cho mỗi vị trí (`site_slides`), kênh liên lạc khách chọn khi hỏi phòng (`lookups` loại `CONTACT`).
- Thêm: mở bản sao lưu ra Excel, SQL và ảnh (`scripts/open-backup.sh`).
- Thêm: tờ khai thuế (`tax_profile`, `tax_forms`), ảnh đồng hồ (`meter_readings.electric_photo`, `water_photo`), cột `goods` đánh dấu dòng bán hàng hóa trên hóa đơn. Sổ S1a, S2a chuyển từ tiền thực thu sang doanh thu tính thuế.
- Thêm: ký tự đầu của mã đặt phòng theo kênh, mã trên kênh, ghi chú chung, tình trạng Đã đặt trước, giá cạnh từng phòng, các tab đặt phòng theo việc cần làm, đổi ngày nhận khi khách đến sớm.
- Thêm: chuyển dữ liệu từ bản cũ (`internal/legacy`). Chỉ đọc bản cũ, làm trong một giao dịch, đối chiếu số lượng, tổng tiền từng tháng và số file; lệch thì hủy hết. Chỉ chạy khi bản mới chưa có khách và đặt phòng. Khách theo đêm ở bản cũ không có hóa đơn nên được lập một hóa đơn cùng số tiền; phiếu tháng giữ số cũ.
- Thêm: chạy thẳng trên Windows bằng `StayFlow.cmd`, không cần Docker.
- Hóa đơn trong app là phiếu nội bộ, không phải hóa đơn điện tử có mã của cơ quan thuế.
- Chưa làm: hóa đơn điện tử, báo yêu cầu mới qua Zalo, tờ khai 01/CNKD và 01/BĐS, nhật ký ghi giá trị trước và sau, đồng bộ iCal (Phase 6), đưa lên VPS (Phase 5).

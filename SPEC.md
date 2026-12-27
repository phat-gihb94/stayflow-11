# ĐẶC TẢ PHẦN MỀM QUẢN LÝ CĂN HỘ 11 PHÒNG (v2)

**Tên dự án:** StayFlow 11
**Phiên bản:** v2, ngày 26/12/2026. Bản gốc lưu ở `SPEC.v1.md`.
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

- **Next.js 16** (App Router) + TypeScript, Tailwind CSS, shadcn/ui, Lucide Icons.
- **SQLite + Prisma 7.** Không dùng Prisma 8 vì hỗ trợ SQLite ở bản này còn là Early Access. Prisma 7 được bảo trì đến 22/06/2028.
- **Node.js 24.** Đã cài.
- **VietQR:** tự sinh mã trong app, không gọi `img.vietqr.io`. Nhờ vậy tải PNG không lỗi, chạy được khi mất mạng, và không gửi số tài khoản hay số tiền ra ngoài.
- **Xuất file:** PNG (`html-to-image`), in PDF từ trình duyệt, `.xlsx`/`.csv` giữ số 0 ở đầu.

**Quy ước dữ liệu**
- Tiền lưu bằng số nguyên VNĐ.
- Ngày nhận/trả phòng lưu dạng ngày thuần, không kèm giờ. Múi giờ `Asia/Ho_Chi_Minh`.
- Hóa đơn chụp lại đơn giá và chỉ số tại lúc lập. Sửa giá sau này không làm đổi hóa đơn cũ.

**Sẵn sàng chuyển sang VPS:** mọi cấu hình nằm trong `.env`. Toàn bộ dữ liệu (database, ảnh, khóa sao lưu) nằm trong một thư mục `data/`. Chuyển máy chỉ cần chép thư mục này và `.env`.

---

## 3. Người dùng và bảo mật

| Quyền | ADMIN (2 người) | VIEWER (2 người) |
|---|---|---|
| Tổng quan, lưới phòng, lịch timeline | Có | Chỉ xem |
| Người thuê: tên, quốc tịch, phòng, ngày ở | Có | Chỉ xem |
| Báo cáo và thống kê, gồm doanh thu, tổng nợ, tổng cọc | Có | Chỉ xem |
| Từng phiếu và từng khoản thu, sổ người đến thăm | Có | Không **[Giả định]** |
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
- Mật khẩu băm bằng thuật toán chuyên dụng. Khóa tạm thời khi nhập sai nhiều lần.
- Khoản thu, dòng nhận cọc và hóa đơn không xóa hẳn, chỉ hủy kèm lý do. Chỉ ADMIN hủy được, và chỉ ADMIN sửa được số tiền trên phiếu.
- Ảnh giấy tờ tự nhắc xóa sau thời hạn cấu hình được kể từ ngày trả phòng, mặc định 36 tháng (mục 9). App không tự xóa thông tin khách và người đến thăm.
- **Wi-Fi của khách phải tách khỏi Wi-Fi chạy app.** Trong mạng nhà, app dùng HTTP chưa mã hóa, mà dữ liệu có hộ chiếu của khách.
- Máy chạy app bật mã hóa ổ đĩa BitLocker, để mất máy không lộ dữ liệu.
- Khi lên VPS bắt buộc có HTTPS.

---

## 4. Quy tắc nghiệp vụ

### 4.1. Lịch phòng
- Khoảng ở tính từ ngày nhận đến **trước** ngày trả. Khách A trả ngày 10 và khách B nhận ngày 10 là hợp lệ.
- Chặn đặt chồng với booking chưa hủy và với khoảng ngày khóa phòng để bảo trì. Kiểm tra trong cùng giao dịch database với lúc lưu.
- Khách ở quá ngày trả mà chưa check-out: phòng vẫn bị giữ và hiện cảnh báo. Khi trả phòng phải gia hạn để tính tiền, hoặc xác nhận không tính.
- Ngày đổi khách: chưa trả phòng cho khách cũ thì chưa nhận phòng được cho khách mới.
- Khách đi ngay trong ngày đến vẫn tính 1 đêm. Trả sớm thì bỏ các đêm còn lại, sau khi quản lý xác nhận.
- Khách đang ở chỉ chuyển phòng được từ hôm nay. Dài hạn phải ghi chỉ số ở cả hai phòng.

### 4.2. Giá ngắn hạn
Giá mỗi đêm lấy theo thứ tự ưu tiên:
1. Giá sửa tay trong booking.
2. Giá đặt riêng cho phòng và ngày đó (lễ, Tết, cao điểm). Có thể áp cho nhiều phòng và nhiều ngày một lúc.
3. Giá cuối tuần của phòng. Mặc định áp cho đêm thứ Sáu và thứ Bảy **[Giả định]**.
4. Giá ngày thường của phòng.

Booking lưu giá từng đêm. Khách ngắn hạn **không** bị tính điện nước.

### 4.3. Tiền trả trước và tiền cọc
Hai loại này tách riêng hoàn toàn:

| | Ngắn hạn: trả trước | Dài hạn: tiền cọc |
|---|---|---|
| Bản chất | Một phần tiền phòng | Tiền giữ hộ khách |
| Mức | Quản lý tự nhập | Mặc định 1 tháng tiền phòng, sửa được. Thấp hơn 1 tháng thì cảnh báo và cần xác nhận |
| Doanh thu | Tính vào ngày nhận tiền | Không tính. Chỉ phần cấn trừ mới tính, vào ngày cấn trừ |
| Khi kết thúc | Trừ vào số còn phải trả | Cấn trừ tiền nợ, hư hỏng; hoàn phần còn lại |
| Khi hủy | Quản lý phải nhập số tiền hoàn. Phần giữ lại là doanh thu | Như bên trái |

**Quyết toán khi khách dài hạn trả phòng** gồm 2 bước:
1. Lập phiếu cuối: điều chỉnh tiền phòng theo số đêm ở thật, điện nước lần cuối, bồi thường. Thấy hư hỏng sau đó thì lập thêm phiếu.
2. Quyết toán: bù trừ phiếu thừa với phiếu thiếu, lấy cọc trả nợ, giữ lại phần quản lý chọn (kèm lý do), hoàn phần còn lại. Nhập sai thì ADMIN hủy cả lần quyết toán, không hủy lẻ từng dòng.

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
- Phiếu tháng đầu tự lập khi nhận phòng, hoặc lập trước để khách trả trước. Mỗi booking mỗi tháng chỉ có một phiếu còn hiệu lực.
- Tháng bị bỏ sót được thu bù ở phiếu kế tiếp. Gia hạn hoặc trả sớm sau khi đã lập phiếu thì phiếu sau có dòng điều chỉnh.
- Đổi giá thuê hoặc chuyển phòng: giá mới áp dụng từ tháng **chưa** lập phiếu.
- Đổi giá bằng phụ lục gia hạn: giá mới tính từ đúng tháng ghi trong phụ lục, các tháng trước vẫn giá cũ, kể cả khi thu bù. Trong lúc chờ tới tháng đó thì không sửa giá bằng tay được.
- Phí cố định hằng tháng tính cùng tỷ lệ với tiền phòng trong tháng lẻ **[Giả định]**.
- Hạn trả: ngày 5 của tháng **[Giả định]**, sửa được khi chốt. Phiếu đầu và phiếu cuối trả ngay.

### 4.5. Điện nước
- **Chỉ số cũ không luôn bằng chỉ số tháng trước.** Phòng có thể vừa cho khách ngắn hạn ở, đồng hồ vẫn chạy. Vì vậy bắt buộc ghi chỉ số khi khách dài hạn **nhận phòng** và **trả phòng**.
- Tháng đầu: chỉ số cũ là chỉ số lúc nhận phòng. Các tháng sau: lấy chỉ số mới của kỳ trước.
- Số mới nhỏ hơn số cũ thì chặn, trừ khi đánh dấu thay đồng hồ và nhập đủ chỉ số của hai đồng hồ.
- Mức dùng mỗi ngày gấp hơn 2 lần kỳ trước, và trên 50 kWh hoặc 5 m³, thì phải xác nhận mới lập được phiếu.
- Không điền sẵn đơn giá điện. ADMIN nhập trước lần chốt đầu tiên.
- **So với hóa đơn điện lực:** hằng tháng nhập tổng kWh và tổng tiền (đã gồm thuế). Giá bình quân là tổng tiền chia tổng kWh.
  - Trước khi lập phiếu: giá đang thu cao hơn giá bình quân của hóa đơn mới nhất thì phải tick xác nhận. Trang Tổng quan cũng cảnh báo, vì phiếu cuối lúc trả phòng cũng dùng giá này.
  - Nút "Dùng giá" chỉ để đặt giá lần đầu hoặc hạ giá. Tăng giá thì sửa ở Cấu hình, sau khi báo khách.
  - Sau khi lập phiếu: tiền điện đã tính cho khách không được quá số kWh của khách nhân giá bình quân. Dư thì báo số tiền cần giảm hoặc hoàn. Mỗi lần ghi số tính vào tháng chứa ngày giữa của kỳ ghi, nên kỳ ghi số nên trùng kỳ hóa đơn.

### 4.6. Tình trạng phòng
Tách thành hai thông tin độc lập:
- **Có khách hay không:** suy ra từ booking, không nhập tay.
- **Dọn dẹp:** `CLEAN` hoặc `DIRTY`.

Bảo trì là khoảng ngày khóa phòng, hiện trên lịch. Màu hiển thị theo thứ tự ưu tiên: Đỏ (bảo trì), Xanh dương (đang ở), Vàng (trống, chờ dọn), Xanh lá (trống, sạch).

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
- **`Setting`**: tài khoản ngân hàng, tên và địa chỉ cơ sở, giờ nhận/trả, bảng tỷ lệ tháng lẻ, đơn giá điện nước, ngày cuối tuần, thời hạn giữ ảnh giấy tờ, ngưỡng doanh thu để cảnh báo thuế, mẫu phiếu xác nhận, ảnh bìa, logo, Gmail gửi thư (`mailPassword` đã mã hóa), `codePrefixes` (ký tự đầu của mã booking theo nguồn), `permitRemindDays` (3 mốc nhắc gia hạn tạm trú), thông tin bên cho thuê (`ownerName`, `ownerIdNumber`, `ownerAddress`, `contactPhone`, `taxCode`), hướng dẫn đến nhà và điều khoản hợp đồng riêng (mỗi loại có bản Việt và Anh), `taxProfile` (tên, địa chỉ, mã cơ quan thuế, mã phường xã, địa điểm kinh doanh, ngày bắt đầu kinh doanh, cách khai tiền thuê theo tháng).
- **`TaxForm`**: phần quản lý nhập tay cho một tờ khai (năm, kỳ): số sửa lại, thuế sàn đã trừ, lần bổ sung, ghi chú. Doanh thu không lưu mà luôn tính lại từ booking.
- **`Note`**: ghi chú chung ở Tổng quan. `content`, `createdById`, `doneAt`, `doneById`.
- **`AuditLog`**: `userId`, `action`, `entity`, `entityId`, `before`, `after`.

**Phòng và giá**
- **`Room`**: `roomNumber` (duy nhất), `floor`, `roomType`, `maxGuests`, `dailyPrice`, `weekendPrice`, `monthlyPrice`, `cleanStatus`, `doorCode`, `notes`.
- **`RoomRate`**: `roomId`, `date`, `price`, `label`. Duy nhất theo phòng và ngày.
- **`RoomBlock`**: `roomId`, `startDate`, `endDate`, `reason`.

**Khách và booking**
- **`Guest`**: `fullName`, `gender`, `dateOfBirth`, `nationality`, `idType` (`CCCD | PASSPORT | OTHER`), `idNumber`, `idIssueDate`, `idIssuePlace`, `idExpiry`, `permanentAddress`, `residencePermitType`, `residencePermitExpiry`, `phone`, `email`, `licensePlate`, `idFrontPath`, `idBackPath`, `notes`.
- **`Booking`**: `code` (duy nhất), `roomId`, `primaryGuestId`, `type` (`SHORT_TERM | LONG_TERM`), `source` (`DIRECT | ZALO | AIRBNB | BOOKING | AGODA | OTHER`), `externalId`, `checkInDate`, `checkOutDate`, `actualCheckInAt`, `actualCheckOutAt`, `monthlyPrice`, `depositRequired`, `confirmSentAt`, `confirmSentTo`, `confirmSentBy`, `status` (`CONFIRMED | CHECKED_IN | CHECKED_OUT | CANCELLED | NO_SHOW`), `contractPath`, `notes`.
- **`BookingGuest`**: mọi người ở trong phòng. `bookingId`, `guestId`, `arrivedAt`, `leftAt`, `declaredAt`, `declaredById`, `declarationRef`, `permitRemindedAt`, `permitRemindedFor` (hạn lúc nhắc), `permitRemindedBy`.
- **`BookingRoom`**: booking giữ phòng nào trong đoạn ngày nào. `bookingId`, `roomId`, `fromDate`, `toDate`. Chuyển phòng giữa kỳ thì có nhiều đoạn. Kiểm tra trùng lịch, vẽ lịch và tính tỷ lệ lấp đầy đều dựa vào bảng này.
- **`BookingNight`**: `bookingId`, `date`, `price`. Dùng cho ngắn hạn.
- **`BookingChange`**: lịch sử gia hạn, chuyển phòng, đổi giá. Gồm ngày hiệu lực, giá trị cũ và mới.
- **`LeaseRenewal`**: phụ lục gia hạn. `bookingId`, `number` (không dùng lại số đã hủy), `signDate`, `roomNumber`, `oldCheckOut`, `newCheckOut`, `oldPrice`, `newPrice`, `priceFrom` (tháng bắt đầu giá mới), `oldDeposit`, `newDeposit`, `signedPath`, `createdBy`, `cancelledAt`. `Booking` luôn giữ số liệu mới nhất.
- **`DataRequest`**: khách yêu cầu về dữ liệu cá nhân. `guestId`, `personName`, `contact`, `kind` (`VIEW | CORRECT | WITHDRAW | DELETE`), `receivedDate`, `note`, `ackedAt`, `extended`, `doneAt`, `doneBy`, `result`.
- **`BookingFee`**: phí dịch vụ cố định hằng tháng của booking dài hạn. `bookingId`, `name`, `amount`, `isActive`.
- **`Service`**: bảng giá dịch vụ. `name`, `nameEn`, `unit`, `price`, `isActive`.
- **`BookingExtra`**: dịch vụ, phụ thu, bồi thường, giảm giá. `bookingId`, `type`, `description`, `descriptionEn`, `serviceId`, `quantity`, `unitPrice` (chốt lúc ghi), `amount`, `date`, `invoiceId` (trống khi chưa vào phiếu).
- **`Visitor`**: người đến thăm. `bookingId`, `roomNumber`, `fullName`, `idType`, `idNumber`, `phone`, `arrivedAt`, `leftAt`, `recordedById`, `idFrontPath`, `idBackPath`.

**Tiền**
- **`UtilityReading`**: `roomId`, `bookingId`, `readAt`, `kind` (`MOVE_IN | MONTHLY | MOVE_OUT | METER_OLD_END | METER_NEW_START`), `electric`, `water`, `photoPath` (đồng hồ điện), `waterPhotoPath`, `invoiceId` (đã tính tiền ở phiếu nào).
- **`UtilityBill`**: `month`, `year`, `type` (`ELECTRIC | WATER`), `totalUsage`, `totalAmount`.
- **`Invoice`**: chỉ dùng cho khách dài hạn; khách ngắn hạn có phiếu tính trực tiếp từ booking. `number` (duy nhất), `bookingId`, `month` (trống với phiếu cuối), `liveKey` (duy nhất, chặn lập trùng kỳ), `periodStart`, `periodEnd`, `total`, `dueDate`, `status` (`UNPAID | PARTIAL | PAID | VOID`), `voidReason`, `notes`. Trạng thái tính từ các khoản thu.
- **`InvoiceItem`**: `invoiceId`, `type` (`ROOM | ELECTRIC | WATER | SERVICE | EXTRA | DAMAGE | DISCOUNT`), `description`, `descriptionEn`, `quantity`, `unitPrice`, `amount`, `oldReading`, `newReading`.
- **`Payment`**: `bookingId`, `invoiceId` (trống khi là tiền trả trước), `direction` (`IN | REFUND`), `amount`, `method` (`CASH | TRANSFER | CARD | OTA | DEPOSIT | OFFSET`), `paidDate`, `receivedById`, `settlementId`, `voidedAt`. `OFFSET` là bù trừ giữa hai phiếu, không tính vào doanh thu.
- **`DepositEntry`**: `bookingId`, `type` (`RECEIVED | APPLIED | REFUNDED | FORFEITED`), `amount`, `date`, `method`, `notes`, `settlementId`, `voidedAt`.
- **`Expense`**: `date`, `category` (`ELECTRIC_WATER | LAUNDRY | AMENITIES | REPAIR | INTERNET | OTA_FEE | TAX | OTHER`), `amount`, `roomId`, `maintenanceId`, `description`.

**Vận hành**
- **`Maintenance`**: `roomId` (trống là khu vực chung), `equipment`, `description`, `reportedAt`, `performedDate`, `intervalDays`, `nextDueDate`, `status` (`PENDING | DONE`). Chi phí chỉ lưu ở `Expense` để không tính hai lần.
- **`LostItem`**: `roomId`, `bookingId`, `description`, `foundAt`, `returnedAt`.
- **`CleaningLog`**: `roomId`, `userId`, `cleanedAt`.
- **`RoomAsset`**: đồ đạc hiện có trong phòng. `roomId`, `name`, `nameEn`, `quantity`, `condition` (`NEW | GOOD | WORN | FAULTY`), `price` (giá đền một cái, 0 là chưa đặt), `note`.
- **`BookingAsset`**: đồ đã giao cho khách, chép từ `RoomAsset` lúc nhận phòng hoặc chuyển phòng nên sửa danh sách phòng không đổi biên bản đã ký. `bookingId`, `roomId`, `assetId`, và các cột như trên.
- **`AssetIssue`**: món khách làm hỏng hoặc mất. `bookingAssetId`, `kind` (`DAMAGED | LOST`), `quantity`, `note`, `extraId` (tiền đền ở `BookingExtra`, trống khi không thu), `maintenanceId` (việc sửa hoặc mua bù). `Booking.assetsCheckedAt`, `assetsCheckedBy` ghi lần kiểm tra gần nhất.

---

## 6. Chức năng

### 6.1. Tổng quan
- Chia đôi màn hình: bên trái là số liệu, cảnh báo, việc cần làm và ghi chú chung; bên phải là ngôi nhà 6 tầng. Trên điện thoại, ngôi nhà nằm dưới.
- Số phòng đang ở (tách ngắn và dài hạn), trống sạch, chờ dọn, đang khóa, công nợ, tiền cọc đang giữ.
- **Ghi chú chung:** quản lý viết, sửa, xóa, đánh dấu xong. Người chỉ xem đọc được.
- Việc hôm nay: khách đến, khách đi, **khách chưa khai báo**, hóa đơn quá hạn, hợp đồng hết hạn trong 45 ngày (bấm vào là tới trang gia hạn), yêu cầu dữ liệu của khách sắp tới hạn, bảo trì đến hạn, hạn tạm trú của khách nước ngoài theo các mốc nhắc, người đến thăm chưa ghi giờ ra khi đã khuya.
- Ngôi nhà: tầng 6 ở trên, tầng 1 ở dưới. Mỗi phòng có số phòng, màu trạng thái, tên khách, số người, loại thuê, đã ở tới đâu ("2/3 đêm", "tháng 1/6"), ngày trả, giá (đang ở: giá khách đang trả; còn lại: giá đêm nay và giá tháng), khách đặt trước gần nhất (phòng trống đã có người đặt thì màu tím), biểu tượng cảnh báo.
- Lịch timeline: 11 phòng theo ngày trong tháng, có cả khoảng bảo trì. Bấm ô trống để tạo booking.
- Chú thích dưới ngôi nhà kèm số phòng; bấm một mục thì các phòng khác mờ đi.
- Lịch phòng xếp theo tầng, chọn 7 hoặc 31 ngày. Hàng đầu là số phòng còn trống mỗi đêm. Có dấu đã dọn/chưa dọn cạnh số phòng, vạch giờ hiện tại, và dấu trên thanh khi khách chưa khai báo hoặc còn nợ (dấu còn nợ chỉ quản lý thấy).

### 6.2. Booking
- Bốn tab: **Nhận phòng** (khách đến hôm nay và khách trễ), **Sắp đến** (từ ngày mai, có nút "Khách đến sớm"), **Đang ở**, **Lịch sử** (đã trả phòng, đã hủy, không đến). Trả phòng làm trong trang của khách đang ở.
- Máy tính hiện dạng bảng có giá, tổng tiền, đã trả, còn phải trả và nút việc tiếp theo; điện thoại hiện thẻ gọn. Dài hạn chỉ tính phiếu đã lập. Người chỉ xem không có cột tiền và nút. Lọc theo khoảng ngày, tải Excel.
- **Mã booking:** ký tự đầu theo nguồn khách + năm tháng + số thứ tự, VD `AG2612-001`. Ký tự đầu sửa ở Cấu hình, 2 đến 4 chữ cái, chỉ áp dụng cho booking mới. Mã của OTA lưu riêng, tìm được nhưng người chỉ xem không thấy.
- Tạo nhanh: chọn phòng, ngày, loại, khách cũ hoặc mới. Xem ngay giá từng đêm và sửa được.
- **Check-in** đi từng bước trên một màn hình: người ở và giấy tờ, tiền, điện nước kèm ảnh đồng hồ (chỉ dài hạn, bắt buộc nhập số), bàn giao tài sản, mã cửa và ghi chú, xác nhận. Thiếu giấy tờ hoặc tiền thì báo đỏ, không chặn. Kết thúc bằng màn hình khai báo lưu trú.
- **Check-out:** kiểm tra công nợ, nhắc đổi mã cửa, chuyển phòng sang `DIRTY`. Dài hạn thêm chỉ số cuối và quyết toán cọc. Còn nợ thì cảnh báo, vẫn cho trả phòng nếu xác nhận.
- **Kiểm tra tài sản khi trả phòng:** đối chiếu từng món đã giao, chọn Đủ, Hỏng hoặc Mất. App điền tiền đền theo giá đền nhân số lượng, quản lý giảm được theo hao mòn, 0 là không thu. Mỗi món thành một khoản bồi thường và một việc bảo trì. Chưa kiểm tra trong 2 ngày gần nhất thì trả phòng phải tick ô bỏ qua. Ghi nhầm thì bỏ được khi tiền chưa vào phiếu. Trả phòng rồi vẫn ghi thêm được.
- Gia hạn, trả sớm, chuyển phòng, hủy, khách không đến.
- **Soạn hợp đồng thuê** Việt – Anh cho booking dài hạn: điền sẵn từ booking và Cấu hình, tải file Word hoặc in. Ngày cấp, nơi cấp, ngày hết hạn và địa chỉ thường trú lấy từ hồ sơ khách. Thiếu thông tin thì chừa dòng chấm và nêu rõ thiếu gì. Chọn được ngày ký, số ngày báo trước (từ 30), số ngày trả cọc. Mẫu nằm ở `src/lib/contract.ts`. App không lưu bản nháp.
- Đính kèm file hợp đồng PDF đã ký.
- **Gia hạn hợp đồng dài hạn** (khách đang ở): nhập ngày trả mới, giá, tháng bắt đầu giá mới, tiền cọc (giữ nguyên hoặc tăng). App kiểm tra phòng trống, đổi ngày trả và soạn **phụ lục Việt – Anh** để in hoặc tải Word, rồi tải bản đã ký lên. Hợp đồng gốc in lại vẫn theo thỏa thuận ban đầu. Hủy được phụ lục mới nhất khi chưa qua ngày trả cũ và chưa lập phiếu theo giá mới; booking trở về như trước. Mẫu nằm ở `src/lib/addendum.ts`.
- **Tin nhắn cho khách:** app soạn sẵn hướng dẫn nhận phòng, nhắc tiền (dài hạn mỗi phiếu một tin), nhắc trả phòng, và hỏi khách dài hạn có ở tiếp không (từ 45 ngày trước khi hết hạn). Khách Việt nhận tiếng Việt; khách nước ngoài nhận tiếng Anh rồi tiếng Việt. Quản lý chép sang Zalo, WhatsApp hoặc mở email; app không tự gửi. Không đưa mã cửa vào tin nhắn.
- **Phiếu xác nhận đặt phòng** gửi trước khi khách đến: ảnh bìa, lời chào, phòng, dịch vụ, đã trả trước, còn phải trả, chính sách hủy, nội quy. Không có số giấy tờ. Khách nước ngoài nhận tiếng Anh rồi tiếng Việt. Lưu ảnh, in PDF, hoặc gửi email.
- **Phiếu nhận phòng** in để ký: có số giấy tờ, người ở cùng, giờ nhận, tiền, nội quy, hai ô ký; dài hạn thêm tiền cọc và số điện nước lúc nhận. Không thay hợp đồng.
- **Thông báo về dữ liệu cá nhân** Việt – Anh in trên phiếu nhận phòng, và có bản để in dán ở quầy. Sửa nội dung ở mục Phiếu và email.
- **Biên bản bàn giao** Việt – Anh cho cả hai loại thuê: danh sách tài sản, tình trạng, giá đền, số điện nước (dài hạn), cột đối chiếu khi trả phòng, chỗ ký lúc nhận và lúc trả. Trước khi nhận phòng là bản xem trước. Khách nhận phòng trước khi có danh sách thì lấy danh sách sau.
- **Email hai cách:** gửi thẳng bằng Gmail (mật khẩu ứng dụng nhập ở Cài đặt, mã hóa bằng khóa suy ra từ `data/backup.key`), hoặc mở thư để tự gửi rồi đánh dấu. App chỉ gửi khi có người bấm. Gửi hỏng thì báo lý do và không ghi là đã gửi. Khôi phục bằng khóa khác thì phải nhập lại mật khẩu.
- Mẫu phiếu, ảnh bìa, logo sửa ở Cài đặt, mục Phiếu và email. Mẫu nằm ở `src/lib/slip.ts`.

### 6.3. Khách và khai báo lưu trú
- **Khách đang ở:** xếp theo số phòng, mỗi người một dòng gồm tên, nước, số hộ chiếu hoặc CCCD. Tìm theo số phòng, tên, SĐT, số giấy tờ.
- **Lịch sử khách:** phòng, khách, ngày đến, ngày đi, số đêm, nguồn, và người đến thăm trong lượt ở đó. Lọc theo phòng, tháng, tên. Chuyển phòng thì mỗi phòng một dòng. Xuất Excel hai trang.
- Theo dõi khai báo **theo từng người**, tách tab khách nước ngoài và khách Việt vì thời hạn khác nhau (mục 9).
- Cảnh báo đỏ ngay khi khách nước ngoài đã check-in mà chưa khai báo.
- Màn hình khai báo hiện đủ thông tin theo thứ tự cần nhập, có nút sao chép từng ô. App **không** tự gửi lên cổng của công an.
- **Xuất file tải lên cổng Bộ Công an**, riêng cho khách Việt Nam và khách nước ngoài: chọn khách, tải file, đưa lên cổng, rồi đánh dấu cả nhóm. Khách thiếu thông tin bắt buộc thì không đưa vào file và nêu rõ thiếu gì. Khách Việt Nam phải có lý do cư trú: ngắn hạn điền sẵn "Du lịch", dài hạn phải chọn. Địa chỉ cư trú không bắt buộc nên để trống. Ngoài ra còn Excel/CSV để đối chiếu.
- Đánh dấu đã khai báo, lưu người làm, thời điểm và mã xác nhận.
- **Đọc ảnh giấy tờ:** lấy thông tin từ mã QR trên CCCD (gồm ngày cấp, địa chỉ thường trú) và hai dòng mã ở cuối trang hộ chiếu (gồm ngày hết hạn, nước cấp), điền sẵn vào hồ sơ. Nơi cấp CCCD không có trong mã QR nên app chỉ gợi ý theo ngày cấp. Hộ chiếu không có ngày cấp và địa chỉ trong dòng mã, phải nhập tay. Đọc lại ảnh cũ thì chỉ điền ô còn trống. Không tự lưu. Hộ chiếu chỉ được nhận khi mọi mã kiểm tra khớp; ô chưa có hai lần đọc trùng nhau thì tô vàng. Đọc trên máy chạy app, không gửi ảnh ra ngoài. Chưa đọc trang visa và dấu nhập cảnh.
- **Hạn tạm trú:** danh sách khách nước ngoài đang ở và sắp đến, kèm số ngày còn lại. Cảnh báo khi ngày trả phòng sau hạn, ở lúc đặt phòng cho khách cũ và ở trang booking. Chỉ cảnh báo, không chặn. Gợi ý ngày hết hạn từ ngày nhập cảnh và diện miễn thị thực; dấu nhập cảnh là căn cứ đúng. Loại tạm trú chọn từ danh sách (`src/lib/permit-types.ts`), loại khác thì tự nhập.
- **Nhắc gia hạn:** ba mốc sửa được, mặc định 14, 7 và 3 ngày; quá hạn thì nhắc mỗi ngày. App soạn sẵn lời nhắc Anh – Việt để quản lý tự gửi, và lưu ngày đã nhắc. Khách rời đi trước hạn thì không nhắc.
- **Người đến thăm:** ghi giờ vào, giờ ra, giấy tờ, thăm phòng nào. Chụp CCCD hoặc hộ chiếu thì app đọc, điền sẵn và lưu ảnh; người từng đến thì dùng lại ảnh cũ. Ảnh giữ theo thời hạn ở Cấu hình, quá hạn thì nhắc xóa. Tìm và xuất Excel.
- **Yêu cầu dữ liệu:** sổ ghi khi khách muốn xem, sửa, ngừng dùng hoặc xóa dữ liệu. App tính hạn báo đã nhận và hạn làm xong (mục 9), nhắc ở Tổng quan, và lưu đã làm gì. App **không** tự xóa: quản lý mở hồ sơ khách để xóa. Chỉ quản lý thấy sổ này. Ngày làm việc chưa trừ ngày lễ.

### 6.4. Hóa đơn
- Chốt điện nước: danh sách phòng dài hạn, nhập số mới, xem trước, rồi tạo phiếu hàng loạt. Mỗi kỳ một phòng chỉ tạo một lần.
- Phí dịch vụ (rác, Wi-Fi, gửi xe...) thêm từng dòng. Có thể lưu phí cố định cho từng booking.
- **Bảng giá dịch vụ** (Phòng và giá, mục Dịch vụ): tên Việt – Anh, đơn vị, giá, ngừng bán. Ghi cho khách thì chọn dịch vụ và nhập số lượng, app nhân tiền; tên, số lượng và đơn giá chốt tại lúc ghi. Ngắn hạn cộng vào tiền phòng, dài hạn vào phiếu kế tiếp. Không quản lý tồn kho và giá vốn.
- Phiếu báo tiền **song ngữ Việt – Anh**, kèm VietQR đúng số còn phải trả. Nội dung chuyển khoản là mã hóa đơn.
- **Phiếu tiền cọc:** ở bước Tiền khi nhận phòng và ở trang booking dài hạn, chọn Chuyển khoản thì hiện phiếu song ngữ kèm VietQR đúng số tiền đang nhập, nội dung `COC` + mã đặt phòng. Chọn hình thức khác thì ẩn. App không tự biết tiền đã vào tài khoản, người thu vẫn bấm Ghi nhận cọc.
- Tải PNG, in PDF, ghi nhận thu tiền nhiều lần và nhiều hình thức.
- Phiếu báo tiền không thay cho hóa đơn điện tử theo quy định thuế.

### 6.5. Dọn phòng và bảo trì
- Danh sách phòng chờ dọn tối ưu cho điện thoại, một nút "Đã dọn xong".
- Báo hỏng, đồ thất lạc, lịch bảo trì định kỳ. Cùng một mục menu với dọn phòng.
- **Phòng và giá:** ngôi nhà 6 tầng bên phải hiện giá đêm nay, giá tháng và giá khách đang trả; bên trái là thông tin, form sửa và khóa phòng.
- **Tài sản** (Phòng và giá, mục Tài sản): bảng nhập cho từng phòng, chèn sẵn các món thường có, chép sang phòng khác (chỉ thêm món chưa có, chỉ đổi số lượng và giá khi được chọn, không xóa).
- Món khách làm hỏng hoặc mất tự thành việc bảo trì. Khi việc chưa xong, danh sách phòng báo đang hỏng hoặc đang thiếu, và biên bản của khách sau tự trừ món thiếu, ghi rõ món hỏng. Làm xong thì tự hết.

### 6.6. Báo cáo
- Theo tháng và năm: thực thu (ngắn hạn, dài hạn), chi phí theo danh mục, lợi nhuận, công nợ, tiền cọc đang giữ.
- Thực thu = khoản thu − hoàn tiền + phần cọc cấn trừ hoặc giữ lại. Tiền cọc nhận vào không phải doanh thu.
- Tỷ lệ lấp đầy = số đêm có khách / số đêm có thể bán, trừ ngày khóa phòng.
- Dịch vụ đã bán: số lượng và tiền theo ngày ghi, gồm cả khoản chưa thu, không tính booking đã hủy.
- Doanh thu tính thuế lũy kế năm theo từng loại thuê. Cộng cả hai loại, cảnh báo từ 80% ngưỡng thuế và khi vượt ngưỡng.
- **Doanh thu tính thuế** (dùng chung cho cảnh báo ngưỡng, sổ S1a và tờ khai; khác với thực thu): ngắn hạn ghi vào ngày khách trả phòng, gồm phụ thu, dịch vụ, bồi thường, đã trừ giảm giá; dài hạn theo từng tháng của phiếu đã lập; booking hủy chỉ tính tiền giữ lại; tiền cọc chỉ tính khi giữ lại. Đã thu tiền hay chưa không ảnh hưởng.
- **Tờ khai thuế** (tab trong Báo cáo, chỉ quản lý): lập mẫu 01/TKN-CNKD theo năm hoặc 6 tháng.
  - Tách doanh thu: tại nhà, hàng hóa (dịch vụ có đơn vị lon, chai), qua sàn khách trả tại nhà, sàn thu hộ (thanh toán kiểu OTA), cho thuê theo tháng. Quản lý sửa được từng số nhưng phải ghi lý do.
  - Báo các khoản có thể còn thiếu: quá ngày mà chưa bấm Trả phòng, tháng thuê chưa lập phiếu.
  - Xem trước, in khổ A4 ngang, tải file XML. App không tự nộp.
  - Vượt ngưỡng: khóa mẫu này, hiện số thuế ước tính và các quý phải khai 01/CNKD. App chưa lập mẫu 01/CNKD và 01/BĐS.
- Xuất Excel.
- **Sổ doanh thu mẫu S1a-HKD** theo tháng hoặc năm, chỉ quản lý tải được: mỗi khoản một dòng theo doanh thu tính thuế, không gồm tiền cọc đang giữ. Tổng cùng kỳ bằng doanh thu trên tờ khai cộng phần cho thuê khai riêng, khi chưa sửa tay. Vượt ngưỡng thuế thì app nhắc hỏi về mẫu S2a-HKD.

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
- Menu 10 mục: Tổng quan, Lịch phòng, Đặt phòng, Dọn phòng & bảo trì, Khách, Khai báo & tạm trú, Thu chi, Báo cáo, Phòng và giá, Cài đặt.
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

- Miễn thị thực theo quốc tịch (hộ chiếu phổ thông, tra ngày 27/12/2026): 45 ngày với 13 nước đến 14/03/2028 và 12 nước đến 14/08/2028; 90 ngày Chile, Panama; 30 ngày Campuchia, Lào, Malaysia, Myanmar, Singapore, Thái Lan; 21 ngày Philippines; 14 ngày Brunei, Indonesia. Nguồn: [vietnam.travel](https://vietnam.travel/plan-your-trip/visa-requirements).

**Khách Việt Nam**
- Thông báo trước 23 giờ ngày đến. Đến sau 23 giờ thì trước 8 giờ sáng hôm sau.
- Nguồn: [Thư Viện Pháp Luật](https://thuvienphapluat.vn/hoi-dap-phap-luat/thong-bao-luu-tru-truoc-may-gio-138094058.html).

**Tiền điện**
- Không được thu cao hơn tiền trên hóa đơn điện. Vi phạm bị phạt 20–30 triệu và phải trả lại phần thu dư.
- Tra ngày 27/12/2026: mức phạt theo Nghị định 133/2026/NĐ-CP, từ 25/05/2026. Giá điện mới từ 01/11/2026 (Quyết định 2892/QĐ-BCT), 5 bậc trước thuế: 1.901, 2.289, 2.894, 3.456, 3.844 đ/kWh. Cứ 4 người thuê tính 1 định mức (Thông tư 60/2025/TT-BCT).
- **Hỏi điện lực:** tòa nhà vừa cho khách ngắn hạn vừa cho thuê tháng thì áp giá sinh hoạt hay kinh doanh, và cách đăng ký định mức cho người thuê.
- Nguồn: [Báo Văn Hóa](https://baovanhoa.vn/gia-dien-giam-nguoi-thue-tro-co-duoc-giam-tien-dien.html), [CafeF](https://cafef.vn/nguoi-thue-tro-duoc-tinh-gia-dien-the-nao-188260515163742814.chn), [VnBusiness](https://vnbusiness.vn/nguoi-thue-tro-chu-y-gia-dien-vuot-3460-dong-la-sai-quy-dinh.html).

**Dữ liệu cá nhân** (Luật 91/2025/QH15 từ 01/01/2026, Nghị định 356/2025/NĐ-CP, mức phạt ở Nghị định 330/2026/NĐ-CP từ 19/08/2026)
- Ảnh giấy tờ là dữ liệu nhạy cảm: lưu lại thì phải nói cho khách biết.
- Khách yêu cầu thì báo đã nhận trong 2 ngày làm việc; xem hoặc sửa trong 10 ngày, ngừng dùng 15 ngày, xóa 20 ngày. Mỗi hạn kéo dài được một lần, thêm bằng đúng số ngày đó.
- Lộ dữ liệu thì báo cơ quan chức năng trong 72 giờ.
- Xóa trong app không xóa được khỏi nhật ký và các bản sao lưu cũ (đã mã hóa). Yêu cầu xóa không áp dụng cho phần luật buộc phải lưu, như 36 tháng thông tin lưu trú. **Nhờ người rành luật xem đoạn thông báo mẫu.**
- Nguồn thứ cấp: [StayUp](https://stayup.vn/luat-bao-ve-du-lieu-ca-nhan-khach-san).

**Thuế**
Tra ngày 27/12/2026. Căn cứ chính: Nghị định 68/2026/NĐ-CP, sửa bởi Nghị định 141/2026/NĐ-CP; mẫu theo Thông tư 89/2026/TT-BTC.

- Doanh thu cả năm từ 1 tỷ đồng trở xuống: không phải nộp GTGT và TNCN, nhưng phải thông báo doanh thu. Hộ cũ nộp một tờ, hạn 31/01 năm sau. Hộ mở trong 6 tháng đầu năm nộp hai tờ (31/07 và 31/01); mở trong 6 tháng cuối năm nộp một tờ (31/01). Hạn trùng cuối tuần thì lùi sang thứ Hai; app chưa tính ngày lễ.
- Vượt 1 tỷ: GTGT tính trên toàn bộ doanh thu, TNCN tính trên phần vượt hoặc trên lãi; khai 01/CNKD theo quý kể từ quý vượt, dùng hóa đơn điện tử.
- Thuế suất GTGT và TNCN: lưu trú 5% và 2%; hàng hóa 1% và 0,5%; cho thuê bất động sản 5% và 5%. Tính trên lãi: 15%, 17%, 20% theo mức doanh thu. TNCN giảm 30% cho kỳ 2026 và 2027 khi doanh thu tới 10 tỷ. Từ kỳ 2027, mức được chọn cách tính lên 10 tỷ.
- Doanh thu ghi khi hoàn thành dịch vụ, không phụ thuộc đã thu tiền (Điều 5 Nghị định 68).
- Sàn có chức năng thanh toán khấu trừ và nộp thay thuế. Cả năm không quá ngưỡng thì phần đã trừ là nộp thừa.
- **Phải hỏi cơ quan thuế bằng văn bản:** lưu trú và cho thuê theo tháng có cộng chung để xét ngưỡng không; phòng thuê theo tháng là lưu trú hay cho thuê bất động sản; khai cho thuê ở 01/BĐS hay mục II của 01/TKN-CNKD; điện nước thu hộ có tính vào doanh thu không; hồ sơ hoàn phần thuế sàn đã trừ.
- File XML chép cấu trúc từ một file mẫu (1270, phiên bản 2.9.8), **chưa thử trên cổng thuế**. File mẫu không có mục II và dòng chi tiết của doanh thu qua sàn. Khi cần khai mục II thì app không cho tải XML. Kỳ cả năm và 6 tháng đầu năm suy ra từ kỳ 6 tháng cuối năm.
- Vượt ngưỡng thì phải dùng hóa đơn điện tử.
- Nguồn: [ehotel](https://ehotel.vn/thue-homestay-airbnb-2026), [ehkd](https://ehkd.xyz/bai-viet/vua-cho-thue-nha-vua-kinh-doanh-luu-tru-tinh-thue-2026).

**Sổ doanh thu** (Thông tư 152/2025/TT-BTC, áp dụng từ 01/01/2026)
- Hộ chưa phải nộp thuế GTGT và TNCN dùng mẫu S1a-HKD; vượt ngưỡng thì dùng S2a-HKD.
- Bố cục mẫu chép từ nguồn thứ cấp, **chưa đối chiếu phụ lục gốc**. App ghi theo doanh thu tính thuế để khớp với tờ khai.
- Nguồn: [LuatVietnam](https://luatvietnam.vn/bieu-mau/mau-so-doanh-thu-ban-hang-hoa-dich-vu-cua-ho-kinh-doanh-571-106407-article.html).

**Hợp đồng thuê**
- Luật Nhà ở 2023 (27/2023/QH15): Điều 163 về nội dung bắt buộc, Điều 164 không bắt buộc công chứng hợp đồng thuê, Điều 172 về các trường hợp chấm dứt trước hạn và báo trước ít nhất 30 ngày.
- [Luật Nhà ở 2026](https://luatvietnam.vn/dat-dai/luat-nha-o-2026-so-56-2026-qh16-459284-d1.html) (56/2026/QH16) thay thế từ **01/07/2027**. Chính phủ sẽ quy định loại hợp đồng phải công chứng (Điều 120). Hợp đồng và phụ lục kéo qua ngày này cần xem lại; mẫu của app không ghi số điều luật.
- Phần phạt cọc và trả bằng đồng Việt Nam trong mẫu chưa đối chiếu văn bản gốc. **Nhờ người rành luật xem mẫu trước khi dùng.**

**Lưu thông tin và an ninh trật tự** (Nghị định 96/2016, sửa bởi Nghị định 58/2026 và 392/2026, áp dụng từ 15/11/2026)
- Lưu thông tin khách **và người đến thăm** ít nhất 36 tháng, bằng sổ hoặc phần mềm, ghi trước khi vào phòng.
- Cơ sở lưu trú từ 29 phòng trở xuống xin giấy chứng nhận đủ điều kiện an ninh trật tự ở công an cấp xã. Hồ sơ cần giấy tờ phòng cháy.
- Chưa rõ hộ kinh doanh và phần cho thuê theo tháng áp dụng thế nào. Hỏi công an phường.
- Nguồn: [LuatVietnam](https://luatvietnam.vn/linh-vuc-khac/tu-15-11-2026-doanh-nghiep-kinh-doanh-dich-vu-luu-tru-phai-dap-ung-nhung-dieu-kien-gi-ve-an-ninh-trat-tu-883-115568-article.html).

**Cổng khai báo lưu trú:** `tbltkbtt.bocongan.gov.vn` và ứng dụng TBLT KBTT đọc được ảnh hộ chiếu, CCCD, và nhận file Excel. Tên cột và danh mục chép từ bản mẫu ở [trang hướng dẫn của Phòng Quản lý xuất nhập cảnh Công an Lâm Đồng](https://huongdankbtt.com/) ngày 27/12/2026, khớp với ảnh file trong [hướng dẫn của KiotViet](https://www.kiotviet.vn/huong-dan-su-dung-kiotviet/hotel-khai-bao-luu-tru/khai-bao-luu-tru-tren-trang-web-chinh-thuc-cua-bo-cong-an/). **Chưa thử tải lên cổng thật.** Mẫu nằm ở `src/lib/portal.ts`; cổng đổi mẫu thì sửa ở đó. Theo [eHotel](https://ehotel.vn/mau-khai-bao-luu-tru-2026), một lần thông báo cho khách Việt Nam tối đa 30 ngày; cần hỏi lại công an phường.

**Chưa tra cứu:** đăng ký kinh doanh, chi tiết phòng cháy chữa cháy, quy định của địa phương về cho thuê ngắn ngày.

---

## 10. Điểm cần chủ nhà xác nhận

| # | Điểm | Đang giả định |
|---|---|---|
| 1 | Người chỉ xem có thấy số và ảnh giấy tờ, SĐT, mã cửa? | Không |
| 2 | Ở đúng 7, 14, 21 đêm trong tháng lẻ | Tính bậc thấp hơn (25%, 50%, 75%) |
| 3 | Đêm cuối tuần | Thứ Sáu và thứ Bảy |
| 4 | Người chỉ xem có mở được từng phiếu và khoản thu? | Không, chỉ thấy tổng ở Báo cáo và Tổng quan |
| 5 | Hạn trả tiền hằng tháng | Ngày 5 |
| 6 | Phí cố định (Wi-Fi, gửi xe) trong tháng lẻ | Cùng tỷ lệ với tiền phòng |
| 7 | Hợp đồng: báo trước khi chấm dứt, trả cọc sau khi trả phòng | 30 ngày, 7 ngày; sửa được khi soạn |
| 8 | Hợp đồng: chấm dứt trước hạn không có lý do hợp lệ | Khách mất cọc; chủ nhà trả cọc và thêm một khoản bằng cọc |
| 9 | Nhắc hợp đồng dài hạn sắp hết hạn | 45 ngày trước |
| 10 | Gia hạn có đổi giá | Tính từ tháng sau khi hết hạn cũ; chọn được chính tháng hết hạn |

**Đã chốt:** giữ thông tin và ảnh giấy tờ 36 tháng.

**Chủ nhà chuẩn bị, chưa cần ngay:** danh sách phòng thật và giá (trước khi dùng thật), tài khoản ngân hàng và đơn giá điện nước nhập ở Cấu hình, tài khoản cổng khai báo để thử tải file lên, thông tin bên cho thuê ở Cấu hình.

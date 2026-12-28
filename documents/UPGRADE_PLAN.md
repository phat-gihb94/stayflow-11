# Kế hoạch đưa chức năng của bản cũ sang

**Quyết định ngày 28/12/2026 của chủ nhà:** lấy bản này (BE Go, FE React) làm gốc, bổ sung những gì bản cũ có mà bản này thiếu.

- Bản cũ: nhánh `phase-2`, commit `7d2c958`. Đường dẫn ở cột "Tham khảo" là của nhánh đó.
- Không gộp nhánh, không chép code: hai bản khác ngôn ngữ. Lấy quy tắc nghiệp vụ, câu chữ của mẫu giấy tờ và các ca kiểm thử.
- Phần nào bản này đã có và tốt hơn thì giữ nguyên.
- Danh sách lập bằng cách đọc code, chưa chạy thử. Trước mỗi đợt, mở màn hình liên quan xem lại rồi mới làm.

## Đợt 0. Dựng máy và lấy mốc

- Cài Go, `sqlc`, thư viện của FE; bật PostgreSQL, Redis, MinIO bằng Docker.
- Chạy đủ `make lint`, `make test`, `typecheck`, `lint`, `build` khi chưa sửa gì. Lỗi có sẵn thì ghi lại ở đây trước.

**Đã xong 28/12/2026.** Máy này chạy PostgreSQL 17 bản giải nén, không cần Docker, Redis hay MinIO (để trống trong cấu hình). Mốc trước khi sửa: FE đạt hết; BE 57 bài kiểm thử đạt, 0 hỏng, 2 bỏ qua (cần Redis và MinIO).

## Đợt 1. Khách và khai báo lưu trú

| Việc | Hiện trạng bản này | Tham khảo |
|---|---|---|
| Ngày cấp, nơi cấp, ngày hết hạn giấy tờ, địa chỉ thường trú trong hồ sơ khách | **Xong 28/12/2026.** Hợp đồng in ra tự điền | `src/server/guests.ts`, `src/lib/issue-places.ts` |
| Đọc hai dòng mã ở cuối trang hộ chiếu, điền sẵn vào hồ sơ | **Xong 28/12/2026.** Đọc trên trình duyệt, không gửi ảnh đi | `src/lib/id-papers.ts`, `src/server/read-papers.ts` |
| File khách theo mẫu tải lên cổng Bộ Công an | **Xong 28/12/2026.** Chưa thử trên cổng thật | `src/lib/portal.ts` |
| Cảnh báo ngày trả phòng sau hạn tạm trú; nhắc theo nhiều mốc, lưu ngày đã nhắc | **Xong 28/12/2026.** Ba mốc, sửa được trong Cấu hình | `src/lib/stay-permit.ts`, `src/server/permits.ts` |
| Người đến thăm: giờ vào, giờ ra, giấy tờ, ảnh | **Xong 28/12/2026** | `src/server/visitors.ts` |
| Lịch sử lượt ở theo phòng, gồm người đến thăm | **Xong 28/12/2026** | `src/server/history.ts` |
| Thông báo về dữ liệu cá nhân, sổ yêu cầu của khách và hạn trả lời | **Xong 28/12/2026.** Lời thông báo chưa sửa được trong app | `src/lib/data-request.ts`, `src/server/data-requests.ts` |

## Đợt 2. Hợp đồng và phiếu cho khách

| Việc | Hiện trạng bản này | Tham khảo |
|---|---|---|
| Hợp đồng tự điền bên cho thuê, tải Word, báo thiếu thông tin gì | **Xong 28/12/2026.** Cần luật sư xem mẫu trước khi dùng thật | `src/lib/contract.ts`, `src/server/contracts.ts` |
| Gia hạn: giá mới, tháng áp dụng, tiền cọc mới, phụ lục, bản đã ký, hủy phụ lục | **Xong 28/12/2026.** Kèm sửa chỗ tính thiếu tiền khi khách ở thêm sau tháng lẻ đã lập phiếu | `src/server/renewals.ts`, `src/lib/addendum.ts`, `src/lib/rent.ts` |
| Phiếu xác nhận đặt phòng, có ảnh bìa, logo, gửi email | **Xong 28/12/2026.** Chưa gửi thử email thật | `src/lib/slip.ts`, `src/server/slips.ts` |
| Phiếu nhận phòng: thêm thông báo dữ liệu cá nhân, tiền, số điện nước lúc nhận | **Xong 28/12/2026.** Thông báo nằm ở trang hai | `src/lib/slip.ts` |
| Phiếu tiền cọc kèm mã VietQR đúng số tiền | **Xong 28/12/2026.** Chưa quét thử mã bằng app ngân hàng | `src/components/deposit-form.tsx`, `src/lib/vietqr.ts` |
| Tin nhắn mẫu: nhận phòng, nhắc tiền, trả phòng, hỏi ở tiếp | **Xong 28/12/2026.** Đã mở khóa | `src/lib/messages.ts` |

## Đợt 3. Tài sản trong phòng

| Việc | Hiện trạng bản này | Tham khảo |
|---|---|---|
| Danh sách tài sản từng phòng, tình trạng, giá đền, chép sang phòng khác | **Xong 28/12/2026.** Món gợi ý sửa ở Danh mục | `src/server/assets.ts`, `src/lib/assets.ts` |
| Biên bản bàn giao khi nhận phòng | **Xong 28/12/2026.** Chưa in thử ra giấy | như trên |
| Đối chiếu khi trả phòng, tự ghi tiền đền và việc bảo trì | **Xong 28/12/2026.** Khoản khác vẫn nhập tay được ở bước trả phòng | như trên |

## Đợt 4. Tiền và thuế

| Việc | Hiện trạng bản này | Tham khảo |
|---|---|---|
| Ảnh đồng hồ điện, nước lúc nhận phòng và chốt tháng | **Xong 28/12/2026.** Chưa thử chụp bằng điện thoại thật | `src/server/readings.ts` |
| Đổi nhanh giá điện theo hóa đơn điện lực, ghi rõ khi vẫn thu cao hơn | **Xong 28/12/2026.** Thêm cột so tiền đã tính cho khách với hóa đơn từng tháng | `src/server/electricity.ts` |
| Doanh thu tính thuế và cảnh báo ngưỡng | **Xong 28/12/2026.** Tính khi khách trả phòng hoặc theo phiếu tháng, như bản cũ. Sổ S1a, S2a đổi theo để khớp tờ khai | `src/server/tax.ts` |
| Tờ khai 01/TKN-CNKD: xem trước, in, file XML | **Xong 28/12/2026.** Có hai bản: gộp chung và khai riêng. File XML chưa thử trên HTKK và cổng thuế, chưa có cho bản riêng khi có tiền thuê tháng; chưa in ra giấy | `src/lib/tax.ts`, `src/lib/tax-xml.ts` |

## Đợt 5. Màn hình dùng hằng ngày

| Việc | Hiện trạng bản này | Tham khảo |
|---|---|---|
| Ký tự đầu của mã đặt phòng theo nguồn khách; lưu mã của Agoda, Booking | **Xong 28/12/2026.** Mã ngắn kèm số chạy chung, như `AG00012`. Chữ đầu sửa ở Danh mục | `src/server/bookings.ts` |
| Ghi chú chung ở Tổng quan | **Xong 28/12/2026.** | `src/server/notes.ts` |
| Sơ đồ nhà: giá phòng, phòng đã có người đặt đổi màu | **Xong 28/12/2026.** Cả tòa nhà vừa màn hình laptop | `src/server/overview.ts` |
| Tab Nhận phòng, Sắp đến, Đang ở, Lịch sử | **Xong 28/12/2026.** Thêm nút Khách đến sớm để đổi ngày nhận | trang `dat-phong` |
| Cỡ chữ và bố cục cho laptop 14 inch | **Xong 28/12/2026.** Đã xem 38 màn hình ở 1366x768, không màn nào phải kéo ngang | |

## Đợt 6. Chuyển sang dùng thật

- Công cụ chuyển dữ liệu từ bản cũ (SQLite) sang PostgreSQL, gồm ảnh giấy tờ. Chỉ đọc dữ liệu cũ, không sửa. Đối chiếu tổng tiền và số lượng sau khi chuyển. **Xong 28/12/2026.** Mới thử bằng dữ liệu giả làm từ chính code bản cũ, chưa chuyển dữ liệu thật.
- Cách cài và chạy đơn giản trên Windows. **Xong 28/12/2026.** `StayFlow.cmd`, không cần Docker hay WSL.
- Đăng nhập hai bước, trước khi đưa lên máy chủ. **Xong 28/12/2026.** Mỗi người tự bật, kèm 8 mã dự phòng.
- Bắt đổi mật khẩu mặc định của `manage` ở mọi môi trường, vì mật khẩu này nằm công khai trên GitHub. **Xong 28/12/2026.**
- Làm thêm vì bản cũ có mà bản mới thiếu: trả lại tiền phòng tháng đã thu khi khách tháng đi sớm, bảo trì cho khu vực chung. **Xong 28/12/2026.**

## Mỗi việc xong khi

1. Đủ bốn điều: quyền trong `routes.go`, nhật ký, bảng mới có trong `backup.Tables`, mục hướng dẫn trong `guides.ts`.
2. Có test, và các ca kiểm thử của bản cũ cho phần đó cũng qua.
3. Đã mở xem ở 1366x768 và 375px.
4. Cập nhật `SPEC.md` và `USER_GUIDE.md`.

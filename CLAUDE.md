# StayFlow 11

Quản lý một tòa căn hộ 11 phòng ở Việt Nam. BE Go trong `stayflow_be/`, FE React trong `stayflow_fe/`, tài liệu trong `documents/`. Trả lời và viết giao diện bằng tiếng Việt có dấu.

## Đọc trước khi làm
- Nghiệp vụ, công thức tiền: `documents/SPEC.md` (mục 4.7 là 5 ví dụ bắt buộc đúng).
- Trang giới thiệu và SEO: `documents/SEO.md`.
- Cách viết code: `documents/CODING_GUIDE.md`. Quy tắc theo từng phần: `.claude/rules/`.

## Lệnh
Cài và chạy cả hệ thống: `./scripts/stayflow.sh help`.

| Việc | BE (`stayflow_be`) | FE (`stayflow_fe`) |
|---|---|---|
| Chạy | `make db && make dev` | `npm run dev` |
| Kiểm tra trước khi báo xong | `make lint && make test` | `npm run typecheck && npm run lint && npm run build` |
| Sinh code truy vấn | `make gen` | |

## Không được làm sai
1. Mọi thao tác ghi đi qua `s.write(...)` và phải trả về `Log`. Không ghi số giấy tờ, SĐT, mã cửa, mật khẩu vào nhật ký hay log.
2. Mọi API khai báo quyền trong `internal/routes/routes.go`. Ẩn nút ở FE không phải là bảo mật.
3. Tiền là số nguyên VNĐ. Ngày thuần dùng `day.Day`, không dùng `time.Time`. Múi giờ Asia/Ho_Chi_Minh.
4. Hóa đơn và khoản thu không xóa, chỉ hủy kèm lý do. Sửa số tiền là thêm một dòng điều chỉnh.
5. Thêm bảng mới phải thêm vào `backup.Tables`. Migration đã chạy thì không sửa, chỉ thêm file mới; chỉ thêm cột có giá trị mặc định, để bản sao lưu cũ còn khôi phục được.
6. Không sửa tay `internal/repository/` (do sqlc sinh ra).
7. Bí mật và cấu hình BE chỉ nằm trong `config/local.yaml`, không dùng `.env`. File này không lên git.
8. Màn hình mới phải có mục trong `src/data/guides.ts`; `Page` bắt buộc có `guide`.
9. Không viết cứng danh sách hay nội dung người dùng sửa được: lấy từ `lookups`, `site_content`; thuế suất, số ngày, ngưỡng lấy từ `config_values`.
10. API và trang công khai không lộ phòng nào đang trống, đang có khách, ghi chú hay mã cửa.
11. Danh sách nào cũng có ô tìm (không dấu vẫn ra) và phân trang từ BE: `service.Query`, `useFilters`, `PagedTable`.
12. Không chạy `make clear-sample`, `restore`, hay lệnh xóa dữ liệu nếu người dùng chưa yêu cầu.

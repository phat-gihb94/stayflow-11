# stayflow_be

Go 1.26, Gin, pgx, sqlc, goose, viper, excelize. Chi tiết: `../documents/ARCHITECTURE.md`.

Luồng: `routes` (đường dẫn + quyền) → `controller` (đọc request) → `service` (nghiệp vụ, giao dịch, nhật ký) → `repository` (sqlc sinh ra).

- Handler thường chỉ là một dòng nhờ `ct.Read`, `ct.ReadID`, `ct.ReadQuery`, `ct.Post`, `ct.PostID`, `ct.PostData`, `ct.PostIDData`, `ct.Do`.
- Đọc: `s.q`. Ghi: `s.write(ctx, actor, func(q) (Log, error))`.
- Lỗi cho người dùng: `apperr.Bad`, `apperr.Field(ô, câu)`, `apperr.Confirm` (cần xác nhận), `apperr.Stale`. Câu lỗi nói rõ phải làm gì.
- Khóa theo thứ tự: booking trước, rồi hóa đơn, rồi khoản thu; sản phẩm sau booking. Sai thứ tự là có thể kẹt lẫn nhau.
- Sửa bản ghi có `version`: cập nhật kèm `version` cũ, bọc bằng `stale(...)`.
- Phép tính tiền để trong `billing.go`, không đụng database.
- File SQL trong `sql/queries` chỉ dùng chữ không dấu.
- Test dùng PostgreSQL thật, mỗi test một database tạm. Test mới đặt trong `internal/tests`.

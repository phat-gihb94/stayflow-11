# stayflow_fe

Vite, React 19, TypeScript, Tailwind 4, shadcn/ui, TanStack Query.

- Trang quản lý: `src/pages/manage/TênPage.tsx`, thêm một dòng trong `src/App.tsx`, một mục trong `src/data/nav.ts` và `src/data/guides.ts`.
- Đọc dữ liệu: `useApi<T>("/đường-dẫn", params)`, bọc bằng `<Loaded query>`. Ghi: `useAction("Câu báo xong")` hoặc form `useForm()`.
- Form nhập liệu dùng `openForm({ fields, submit })`; lỗi từng ô và bước xác nhận đã được xử lý sẵn.
- Dùng lại `Page`, `Panel`, `DataTable`, `Status`, `Facts`, `Empty`, `Chips`, `Search` trước khi tự viết.
- Tiền, ngày: `src/lib/format.ts`. Nhãn trạng thái: `src/lib/labels.ts`. Không viết thẳng nhãn trong trang.
- Màu lấy từ biến CSS trong `src/index.css`, có cả sáng và tối. Trạng thái luôn có chữ, không chỉ có màu.
- Bản in ở `src/print/`, dùng chung bộ khung trong `kit.tsx`.
- Mọi màn phải dùng được ở bề ngang 375px và bằng bàn phím.

# Ảnh minh họa được tạo thế nào

Các ảnh trong `stayflow_fe/src/assets/site/` do AI tạo bằng ComfyUI chạy trên máy, không gửi gì ra ngoài. Chúng chỉ giữ chỗ: có ảnh thật thì thay ở màn **Trang giới thiệu**.

| File | Nội dung |
|---|---|
| `prompts.json` | Mọi mô tả đã dùng, kèm kích thước và seed, gồm cả các bản thử không dùng |
| `generate.py` | Gửi các mô tả đó tới ComfyUI ở `127.0.0.1:8188` rồi tải ảnh về |

- Ảnh mới từ mô tả: **Z-Image Turbo**, 9 bước, sampler `res_multistep`, cfg 1, shift 3.
- Đổi ánh sáng của ảnh có sẵn (đêm, sáng sớm, trưa): **FLUX.2 klein 4B**, 4 bước, sampler `euler`. `ref` là ảnh gốc PNG đặt cạnh file mô tả, và mô tả mở đầu bằng "Keep the exact same building…".

## Thêm ảnh
1. Mở ComfyUI. Cần các model: `z_image_turbo_bf16`, `flux-2-klein-4b`, `qwen_3_4b`, `ae`, `flux2-vae`.
2. Viết một file mô tả nhỏ theo mẫu trong `prompts.json`, rồi chạy:

```bash
python3 documents/illustrations/generate.py <file mô tả> <thư mục kết quả>
```

3. Chọn ảnh, đổi sang WebP (ảnh đầu trang dưới 150 KB, ảnh khác dưới 100 KB).
4. Đặt vào `stayflow_fe/src/assets/site/` theo tên vị trí: `hero.webp`, `hero-2.webp`, `hero-3.webp`… Trang tự nhận và đổi hình lần lượt. `hero-mobile` phải đủ số ảnh và cùng thứ tự với `hero`.

import { fileSize } from "@/lib/format";

/** Ảnh đã chọn, kèm link xem trước. Link được thu hồi khi đổi, bỏ hoặc đã gửi ảnh. */
export interface Photo { file: File; url: string }

/** Máy chủ kiểm tra lại; ở đây báo sớm để không mất công nhập hết form. Rỗng là ảnh dùng được. */
export async function photoProblem(f: File) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return "Chỉ nhận ảnh JPG, PNG hoặc WebP.";
  if (f.size > 10 << 20) return `Ảnh nặng ${fileSize(f.size)}, tối đa 10 MB.`;
  try { (await createImageBitmap(f)).close(); } catch { return "Ảnh bị hỏng, không mở được."; }
  return "";
}

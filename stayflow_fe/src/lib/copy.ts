import { toast } from "sonner";

/** Chép vào bộ nhớ tạm. Trình duyệt chặn clipboard khi không có HTTPS (mở qua Wi-Fi nhà), nên có cách dự phòng. */
export async function copy(text: string, near: HTMLElement, done = "Đã chép.") {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea"); // đặt cạnh nút, vì bảng đang mở giữ con trỏ bên trong nó
    area.value = text;
    area.className = "fixed opacity-0";
    near.parentElement!.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    near.focus();
    if (!ok) return void toast.error("Không chép được. Hãy bôi đen rồi chép tay.");
  }
  toast.success(done);
}

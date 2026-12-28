import { useEffect, useRef, useState } from "react";
import type { Values } from "@/components/fields";
import { IdPhotos } from "@/features/id-photos";
import { parseCccd } from "@/lib/cccd";
import { country } from "@/lib/format";
import { readQr } from "@/lib/qr";

/** Đọc ảnh giấy tờ: thử mã QR căn cước trước vì nhanh và chắc, rồi tới hai dòng mã hộ chiếu. */
async function readPaper(file: File, idType: string): Promise<{ values: Values; message: string } | null> {
  const card = parseCccd((await readQr(file).catch(() => null)) ?? "");
  if (card) return { values: card, message: `Đã điền thông tin của ${card.full_name} từ mã QR. Hãy đối chiếu lại với thẻ.` };
  const { readPassport } = await import("@/lib/passport");
  const found = await readPassport(file, idType === "PASSPORT");
  if (!found) return null;
  const { values, issuer, check, notes } = found;
  const name = values.full_name ? ` của ${values.full_name}` : "";
  return {
    values: { ...values, ...(issuer && { id_issued_by: country(issuer) }) },
    message: [`Đã điền thông tin${name} từ hộ chiếu. Hãy đối chiếu lại${check.length ? `, nhất là ${check.join(", ")}` : ""}.`, ...notes].join(" "),
  };
}

/** Ô ảnh giấy tờ tự đọc và điền hồ sơ. `only`: form chỉ có vài ô thì chỉ điền các ô đó. */
export function ReadPhotos({ values, set, only }: { values: Values; set: (v: Values) => void; only?: string[] }) {
  const [message, setMessage] = useState("");
  const now = useRef(values);
  const queue = useRef(Promise.resolve());
  const open = useRef(true);
  useEffect(() => { now.current = values; }, [values]);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);

  const read = async (file: File) => {
    const before = now.current;
    if (!open.current || before.id_number) return; // đã có số thì không cần đọc nữa
    setMessage("Đang đọc ảnh, có thể mất vài giây. Bạn vẫn nhập tiếp được.");
    try {
      const found = await readPaper(file, before.id_type);
      if (!open.current) return; // form đã đóng, đừng điền nhầm sang form khác
      if (!found) return setMessage(before.id_type === "PASSPORT" ? "Không đọc được hộ chiếu trong ảnh này. Hãy chụp thẳng, đủ sáng, thấy rõ hai dòng mã ở cuối trang, hoặc nhập bằng tay." : "Ảnh này không có mã QR đọc được. Hãy nhập các ô bên dưới bằng tay.");
      // Ô người dùng vừa sửa trong lúc chờ thì giữ nguyên.
      set(Object.fromEntries(Object.entries(found.values).filter(([k, v]) => v && now.current[k] === before[k] && (!only || only.includes(k)))));
      setMessage(found.message + (before.full_name && found.values.full_name && before.full_name !== found.values.full_name && now.current.full_name === before.full_name ? ` Trước đó họ tên ghi là ${before.full_name}.` : ""));
    } catch {
      setMessage("Bộ đọc ảnh gặp lỗi. Hãy chọn lại ảnh, hoặc nhập bằng tay.");
    }
  };
  return (
    <>
      <IdPhotos values={values} set={set} onPick={(f) => { queue.current = queue.current.then(() => read(f)); }} />
      {message ? <p role="status" className="text-sm">{message}</p> : !values.id_number && <p className="text-xs text-muted-foreground">Căn cước rõ mã QR, hoặc hộ chiếu rõ hai dòng mã ở cuối trang, thì app tự điền các ô bên dưới.</p>}
    </>
  );
}

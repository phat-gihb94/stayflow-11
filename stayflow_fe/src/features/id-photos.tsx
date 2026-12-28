import { IconId, IconRefresh, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { toast } from "sonner";
import type { Values } from "@/components/fields";
import { Lightbox } from "@/components/lightbox";
import { Button } from "@/components/ui/button";
import { fileSize } from "@/lib/format";
import { api } from "@/services/api";

const SIDES = ["ID_FRONT", "ID_BACK"] as const;
/** Hộ chiếu không có mặt trước, mặt sau: hai ảnh cần là trang có ảnh và trang thị thực. */
export const sideNames = (idType: string): Record<string, string> => idType === "PASSPORT" ? { ID_FRONT: "Trang có ảnh", ID_BACK: "Trang thị thực, dấu nhập cảnh" } : { ID_FRONT: "Mặt trước", ID_BACK: "Mặt sau" };

/** Ảnh đã chọn, kèm link xem trước. Link được thu hồi khi đổi, bỏ hoặc đã gửi ảnh. */
interface Photo { file: File; url: string }

function Side({ name, photo, onChange, onView }: { name: string; photo?: Photo; onChange: (p?: Photo) => void; onView: (url: string) => void }) {
  const [problem, setProblem] = useState("");
  const change = (next?: Photo) => { if (photo) URL.revokeObjectURL(photo.url); onChange(next); };
  const pick = async (f?: File) => {
    if (!f) return;
    // Máy chủ kiểm tra lại; ở đây báo sớm để không mất công nhập hết form.
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return setProblem("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
    if (f.size > 10 << 20) return setProblem(`Ảnh nặng ${fileSize(f.size)}, tối đa 10 MB.`);
    try { (await createImageBitmap(f)).close(); } catch { return setProblem("Ảnh bị hỏng, không mở được."); }
    setProblem("");
    change({ file: f, url: URL.createObjectURL(f) });
  };
  const input = <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={name} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); }} />;
  return (
    <div className="min-w-0">
      {photo ? (
        <figure className="overflow-hidden rounded-lg border">
          <button type="button" aria-label={`Xem ${name.toLowerCase()}`} onClick={() => onView(photo.url)} className="block h-32 w-full bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"><img src={photo.url} alt="" className="size-full object-contain" /></button>
          <figcaption className="flex items-center gap-1 py-1 pl-3 pr-1 text-xs"><span className="min-w-0 flex-1 font-medium">{name}</span>
            <label title="Đổi ảnh" className="flex size-8 cursor-pointer items-center justify-center rounded-md focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-muted"><IconRefresh aria-hidden className="size-4" />{input}</label>
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Bỏ ảnh ${name.toLowerCase()}`} onClick={() => change()}><IconX /></Button></figcaption>
        </figure>
      ) : (
        <label onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }} className="flex h-full min-h-32 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input p-3 text-center text-sm transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-muted/60">
          <IconId aria-hidden className="size-7 text-muted-foreground" /><span className="font-medium">{name}</span><span className="text-xs text-muted-foreground">Chọn, chụp hoặc kéo ảnh vào</span>{input}
        </label>
      )}
      {problem && <p role="alert" className="mt-1 text-xs text-destructive">{problem}</p>}
    </div>
  );
}

/** Ảnh giấy tờ chọn ngay trong form. Ảnh nằm trong máy cho tới khi lưu xong hồ sơ, rồi uploadIdPhotos mới gửi đi. */
export function IdPhotos({ values, set, onPick }: { values: Values; set: (v: Values) => void; onPick: (f: File) => void }) {
  const [view, setView] = useState("");
  const names = sideNames(values.id_type);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium">Ảnh giấy tờ <span className="font-normal text-muted-foreground">(không bắt buộc)</span></legend>
      <div className="grid grid-cols-2 gap-3">{SIDES.map((k) => <Side key={k} name={names[k]} photo={values.photos?.[k]} onView={setView} onChange={(p) => { set({ photos: { ...values.photos, [k]: p } }); if (p) onPick(p.file); }} />)}</div>
      <p className="mt-1.5 text-xs text-muted-foreground">Ảnh được mã hóa khi lưu, chỉ người có quyền mới xem được. Tối đa 10 MB mỗi ảnh.</p>
      <Lightbox slides={view ? [{ src: view, alt: "Ảnh giấy tờ" }] : []} at={view ? 0 : null} onAt={(n) => { if (n === null) setView(""); }} />
    </fieldset>
  );
}

/** Gửi ảnh sau khi đã có hồ sơ. Ảnh lỗi không làm hỏng việc lưu khách hay đặt phòng, chỉ báo để tải lại. */
export async function uploadIdPhotos(id: number, values: Values, base = "/guests") {
  for (const k of SIDES) {
    const photo: Photo | undefined = values.photos?.[k];
    if (!photo) continue;
    try { await api.upload(`${base}/${id}/files`, photo.file, k); URL.revokeObjectURL(photo.url); } catch (e) { toast.error(`Đã lưu, nhưng chưa tải được ảnh "${sideNames(values.id_type)[k]}": ${(e as Error).message} ${base === "/guests" ? "Hãy mở hồ sơ khách để tải lại." : "Hãy bấm Ảnh ở dòng vừa ghi để tải lại."}`, { duration: 12_000 }); }
  }
}

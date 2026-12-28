import { IconCamera, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { toast } from "sonner";
import { Lightbox } from "@/components/lightbox";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { photoProblem, type Photo } from "@/features/photo-pick";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";
import { api, ApiError } from "@/services/api";
import type { Reading } from "@/types";

export const METERS = { ELECTRIC: "đồng hồ điện", WATER: "đồng hồ nước" } as const;
export type Meter = keyof typeof METERS;
export type MeterPhotos = Partial<Record<Meter, Photo>>;

/** Nút chụp hoặc chọn ảnh một đồng hồ. Ảnh nằm trong máy cho tới khi lưu xong chỉ số. */
export function MeterPhotoPick({ meter, photo, onChange, wide }: { meter: Meter; photo?: Photo; onChange: (p?: Photo) => void; wide?: boolean }) {
  const [problem, setProblem] = useState("");
  const [view, setView] = useState(false);
  const change = (next?: Photo) => { if (photo) URL.revokeObjectURL(photo.url); onChange(next); };
  const pick = async (f?: File) => {
    if (!f) return;
    const wrong = await photoProblem(f);
    setProblem(wrong);
    if (!wrong) change({ file: f, url: URL.createObjectURL(f) });
  };
  return (
    <div className="min-w-0">
      {photo ? (
        <div className="flex items-center gap-1">
          <button type="button" aria-label={`Xem ảnh ${METERS[meter]}`} onClick={() => setView(true)} className={cn("overflow-hidden rounded-md border bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", wide ? "h-20 flex-1" : "h-9 w-14")}><img src={photo.url} alt="" className="size-full object-cover" /></button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Bỏ ảnh ${METERS[meter]}`} onClick={() => change()}><IconX /></Button>
        </div>
      ) : (
        <label className={cn("flex cursor-pointer items-center justify-center gap-1.5 rounded-md border border-dashed border-input text-sm text-muted-foreground transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-muted/60 hover:text-foreground", wide ? "h-20" : "h-9 w-9")} title={`Ảnh ${METERS[meter]}`}>
          <IconCamera aria-hidden className="size-4.5" />{wide && <span>Ảnh {METERS[meter]}</span>}
          <input type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Chọn ảnh ${METERS[meter]}`} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void pick(f); }} />
        </label>
      )}
      {problem && <p role="alert" className="mt-1 text-xs text-destructive">{problem}</p>}
      <Lightbox slides={photo ? [{ src: photo.url, alt: `Ảnh ${METERS[meter]}` }] : []} at={view && photo ? 0 : null} onAt={(n) => { if (n === null) setView(false); }} />
    </div>
  );
}

export const MeterPhotoPair = ({ value, onChange }: { value?: MeterPhotos; onChange: (v: MeterPhotos) => void }) => (
  <fieldset className="min-w-0"><legend className="mb-1.5 text-sm font-medium">Ảnh đồng hồ <span className="font-normal text-muted-foreground">(không bắt buộc)</span></legend>
    <div className="grid grid-cols-2 gap-3">{(Object.keys(METERS) as Meter[]).map((m) => <MeterPhotoPick key={m} wide meter={m} photo={value?.[m]} onChange={(p) => onChange({ ...value, [m]: p })} />)}</div>
    <p className="mt-1.5 text-xs text-muted-foreground">Dùng để đối chiếu khi khách hỏi lại số điện nước. Ảnh được mã hóa khi lưu.</p></fieldset>
);

/** Gửi ảnh sau khi đã lưu chỉ số. Ảnh lỗi không làm hỏng việc nhận phòng hay lập phiếu, chỉ báo để thêm lại. */
export async function uploadMeterPhotos(reading: number | undefined, photos: MeterPhotos | undefined, where: string) {
  for (const m of Object.keys(METERS) as Meter[]) {
    const photo = photos?.[m];
    if (!photo) continue;
    try {
      if (!reading) throw new Error("Không tìm thấy lần ghi chỉ số.");
      await api.upload(`/readings/${reading}/photo`, photo.file, m);
      URL.revokeObjectURL(photo.url);
    } catch (e) { toast.error(`${where}: chưa lưu được ảnh ${METERS[m]}. ${(e as Error).message} Hãy mở đặt phòng, mục Chỉ số điện nước, để thêm lại.`, { duration: 12_000 }); }
  }
}

/** Ảnh của một lần ghi chỉ số trong trang đặt phòng: xem, thêm, đổi. */
export function ReadingPhotos({ reading: r }: { reading: Reading }) {
  const { can } = useAuth();
  const open = useForm();
  const [at, setAt] = useState<number | null>(null);
  const slides = ([["Điện", "ELECTRIC", r.electric_photo], ["Nước", "WATER", r.water_photo]] as const).filter(([, , id]) => id).map(([label, m, id]) => ({ label, src: `/api/v1/files/${id}`, alt: `Ảnh ${METERS[m]}, ${date(r.read_date)}` }));
  const add = () => open({
    title: `Ảnh đồng hồ ngày ${date(r.read_date)}`, description: slides.length ? "Chọn ảnh mới cho đồng hồ nào thì ảnh cũ của đồng hồ đó được thay." : undefined, action: "Lưu ảnh", done: "Đã lưu ảnh đồng hồ.",
    fields: [{ name: "photos", label: "Ảnh đồng hồ", type: "custom", render: (v, set) => <MeterPhotoPair value={v.photos} onChange={(photos) => set({ photos })} /> }],
    submit: async (v) => {
      const photos = Object.entries((v.photos ?? {}) as MeterPhotos).filter(([, p]) => p);
      if (!photos.length) throw new ApiError("Hãy chọn ít nhất một ảnh.");
      for (const [m, p] of photos) await api.upload(`/readings/${r.id}/photo`, p.file, m);
      photos.forEach(([, p]) => URL.revokeObjectURL(p.url));
    },
  });
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-1">
      {slides.map((s, i) => <Button key={s.label} type="button" size="sm" variant="outline" aria-label={`Xem ${s.alt.toLowerCase()}`} onClick={() => setAt(i)}>{s.label}</Button>)}
      {can("invoices:create") && <Button type="button" size="sm" variant="ghost" onClick={add}>{slides.length ? "Đổi" : "Thêm ảnh"}</Button>}
      <Lightbox slides={slides} at={at} onAt={setAt} />
    </span>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import { IconAlertTriangle, IconCircleCheck, IconFileTypePdf, IconFileUnknown, IconPhotoPlus, IconUpload, IconX } from "@tabler/icons-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Dropdown, type Option } from "@/components/pickers";
import { Lightbox } from "@/components/lightbox";
import { Button } from "@/components/ui/button";
import { fileSize } from "@/lib/format";
import { cn } from "@/lib/utils";

const IMAGES = ["image/jpeg", "image/png", "image/webp"];
const PDF = "application/pdf";
// Cùng mức với máy chủ (config storage.max_upload_mb và service/room_details.go), để báo ngay khi vừa chọn. Máy chủ vẫn kiểm tra lại.
const MAX_BYTES = 10 << 20;
const MIN_WIDTH = 1024, MIN_HEIGHT = 683;
/** Ảnh giữa bài viết hiện đúng cỡ thật, không kéo giãn, nên nhận ảnh nhỏ hơn ảnh phòng. */
export const POST_MIN = [600, 300] as const;
const PHOTO_EDGE = 2560;

interface Item {
  id: string; file: File; kind: string; url?: string; size?: { width: number; height: number };
  problem?: string; notes: string[]; state: "ready" | "sending" | "done" | "failed"; percent: number;
}

function measure(url: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = url;
  });
}

/** Vẽ lại ảnh phòng thành JPEG tối đa 2560px: nhẹ hơn khi gửi, và xoay đúng chiều vì máy chủ không đọc hướng xoay trong ảnh điện thoại. */
export async function shrink(file: File, url: string) {
  const img = await measure(url);
  const ratio = Math.min(1, PHOTO_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * ratio);
  canvas.height = Math.round(img.naturalHeight * ratio);
  const draw = canvas.getContext("2d");
  if (!draw) throw new Error("Trình duyệt không xử lý được ảnh này. Hãy thử trình duyệt khác.");
  draw.fillStyle = "#fff";
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  if (!blob) throw new Error("Không đọc được ảnh này. Hãy chọn ảnh khác.");
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg" });
}

interface Props {
  send: (file: File, kind: string, onProgress: (percent: number) => void) => Promise<unknown>;
  done: string;
  /** Ảnh phòng: đòi cỡ tối thiểu, nhắc ảnh dọc, thu nhỏ trước khi gửi. Giấy tờ và hợp đồng thì gửi nguyên bản. */
  photo?: boolean;
  min?: readonly [number, number];
  pdf?: boolean;
  kinds?: Option[];
  /** Loại đã có file, để file mới chọn được xếp vào loại còn thiếu. */
  used?: string[];
}

/** Chọn hoặc kéo thả file, xem trước, bỏ bớt, rồi mới tải lên. */
export function Uploader({ send, done, photo, min = [MIN_WIDTH, MIN_HEIGHT], pdf, kinds = [], used = [] }: Props) {
  const [items, setItems] = useState<Item[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<number | null>(null);
  const urls = useRef(new Set<string>());
  const client = useQueryClient();
  const hint = useId();
  useEffect(() => { const all = urls.current; return () => { all.forEach((u) => URL.revokeObjectURL(u)); all.clear(); }; }, []);

  const patch = (id: string, p: Partial<Item>) => setItems((list) => list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const release = (url?: string) => { if (url) { URL.revokeObjectURL(url); urls.current.delete(url); } };
  const remove = (gone: Item[]) => { gone.forEach((x) => release(x.url)); setItems((list) => list.filter((x) => !gone.some((g) => g.id === x.id))); };

  async function add(files: File[]) {
    const fresh = files.filter((f) => !items.some((x) => x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified));
    const taken = [...used, ...items.map((x) => x.kind)];
    const next = await Promise.all(fresh.map(async (file): Promise<Item> => {
      const item: Item = { id: crypto.getRandomValues(new Uint32Array(2)).join("-"), file, kind: "", notes: [], state: "ready", percent: 0 };
      const image = IMAGES.includes(file.type);
      if (!image && !(pdf && file.type === PDF)) return { ...item, problem: pdf ? "Chỉ nhận JPG, PNG, WebP hoặc PDF." : "Chỉ nhận ảnh JPG, PNG hoặc WebP." };
      if (file.size > MAX_BYTES && !photo) item.problem = `File nặng ${fileSize(file.size)}, tối đa 10 MB.`;
      if (!image) return item;
      item.url = URL.createObjectURL(file);
      urls.current.add(item.url);
      try {
        const { naturalWidth: width, naturalHeight: height } = await measure(item.url);
        item.size = { width, height };
        if (!photo) return item;
        if (Math.max(width, height) < min[0] || Math.min(width, height) < min[1]) item.problem = `Ảnh quá nhỏ, sẽ bị mờ. Cần ít nhất ${min[0]} × ${min[1]}.`;
        else if (height > width) item.notes.push("Ảnh dọc sẽ bị cắt bớt khi hiện ở khung ngang. Nên chụp ngang.");
        if (file.size > MAX_BYTES && !item.problem) item.notes.push("File nặng hơn 10 MB, app sẽ thu nhỏ khi tải lên.");
      } catch {
        release(item.url);
        item.url = undefined;
        item.problem = "Ảnh bị hỏng, không mở được.";
      }
      return item;
    }));
    for (const x of next) {
      x.kind = kinds.find((k) => !taken.includes(k.value))?.value ?? kinds[0]?.value ?? "";
      if (!x.problem) taken.push(x.kind);
    }
    setItems((list) => [...list.filter((x) => x.state !== "done"), ...next]);
  }

  async function upload() {
    setBusy(true);
    let ok = 0;
    const queue = items.filter((x) => !x.problem && x.state !== "done");
    for (const x of queue) {
      patch(x.id, { state: "sending", percent: 0, notes: [] });
      try {
        await send(photo && x.url ? await shrink(x.file, x.url) : x.file, x.kind, (percent) => patch(x.id, { percent }));
        patch(x.id, { state: "done", percent: 100 });
        ok++;
      } catch (e) {
        patch(x.id, { state: "failed", notes: [(e as Error).message] });
      }
    }
    setBusy(false);
    if (ok) {
      toast.success(queue.length > 1 ? `${done} ${ok}/${queue.length} file.` : `${done}.`);
      await client.invalidateQueries();
    }
    if (ok === queue.length) { const sent = new Set(queue.map((x) => x.id)); queue.forEach((x) => release(x.url)); setItems((list) => list.filter((x) => !sent.has(x.id))); }
  }

  const ready = items.filter((x) => !x.problem && x.state !== "done");
  const slides = items.filter((x) => x.url).map((x) => ({ src: x.url!, alt: x.file.name }));
  return (
    <div className="space-y-3">
      <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) void add([...e.dataTransfer.files]); }}
        className={cn("flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed border-input px-4 py-4 text-sm transition-colors focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-muted/60", over && "border-primary bg-accent", busy && "pointer-events-none opacity-60")}>
        <IconPhotoPlus aria-hidden className="size-7 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 basis-48"><span className="font-medium text-primary">{pdf ? "Chọn file" : "Chọn ảnh"}</span> hoặc kéo thả vào đây
          <span id={hint} className="block text-xs text-muted-foreground">{pdf ? "JPG, PNG, WebP hoặc PDF, tối đa 10 MB." : photo ? `JPG, PNG, WebP, ít nhất ${min[0]} × ${min[1]}. Chọn được nhiều ảnh.` : "JPG, PNG hoặc WebP, tối đa 10 MB."}</span></span>
        <input type="file" multiple disabled={busy} aria-describedby={hint} className="sr-only" accept={[...IMAGES, ...(pdf ? [PDF] : [])].join(",")} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; void add(files); }} />
      </label>
      {items.length > 0 && <>
        <ul className="divide-y rounded-lg border" aria-label="File đã chọn">{items.map((x) => (
          <li key={x.id} className="flex items-start gap-3 p-3 text-sm">
            {x.url ? <button type="button" aria-label={`Xem ${x.file.name}`} onClick={() => setView(slides.findIndex((s) => s.src === x.url))} className="shrink-0 overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><img src={x.url} alt="" className="h-16 w-20 object-contain sm:h-20 sm:w-28" /></button>
              : <span className="flex h-16 w-20 shrink-0 sm:h-20 sm:w-28 items-center justify-center rounded-md bg-muted text-muted-foreground">{x.file.type === PDF ? <IconFileTypePdf className="size-9" /> : <IconFileUnknown className="size-9" />}</span>}
            <div className="min-w-0 flex-1 space-y-1">
              <p className="truncate font-medium" title={x.file.name}>{x.file.name}</p>
              <p className="text-xs text-muted-foreground tabular-nums">{x.size && `${x.size.width} × ${x.size.height}, `}{fileSize(x.file.size)}</p>
              {x.problem && <p className="flex gap-1.5 text-xs text-destructive"><IconAlertTriangle aria-hidden className="size-4 shrink-0" />{x.problem}</p>}
              {x.notes.map((n) => <p key={n} className={cn("flex gap-1.5 text-xs", x.state === "failed" ? "text-destructive" : "text-[var(--st-dirty)]")}><IconAlertTriangle aria-hidden className="size-4 shrink-0" />{n}</p>)}
              {x.state === "sending" && <div role="progressbar" aria-label={`Đang tải ${x.file.name}`} aria-valuenow={x.percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.max(x.percent, 4)}%` }} /></div>}
              {x.state === "done" && <p className="flex items-center gap-1.5 text-xs text-[var(--st-ready)]"><IconCircleCheck aria-hidden className="size-4" />Đã tải lên</p>}
              {kinds.length > 1 && !x.problem && x.state !== "done" && <Dropdown aria-label={`Loại của ${x.file.name}`} className="max-w-44" disabled={busy} value={x.kind} onChange={(kind) => patch(x.id, { kind })} options={kinds} />}
            </div>
            {!busy && <Button type="button" size="icon-sm" variant="ghost" aria-label={`Bỏ ${x.file.name}`} onClick={() => remove([x])}><IconX /></Button>}
          </li>))}</ul>
        <div className="flex flex-wrap gap-2">
          <Button type="button" disabled={busy || !ready.length} onClick={() => void upload()}><IconUpload />{busy ? "Đang tải…" : ready.length > 1 ? `Tải lên ${ready.length} file` : "Tải lên"}</Button>
          {!busy && <Button type="button" variant="ghost" onClick={() => remove(items)}>Bỏ chọn hết</Button>}
        </div>
      </>}
      <Lightbox slides={slides} at={view} onAt={setView} />
    </div>
  );
}

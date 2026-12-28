import { IconFileTypePdf, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { Lightbox } from "@/components/lightbox";
import { Button } from "@/components/ui/button";
import { Uploader } from "@/components/upload";
import { useForm } from "@/contexts/FormContext";
import { date, fileSize } from "@/lib/format";
import { api } from "@/services/api";
import type { FileInfo } from "@/types";

const defaults: Record<string, string> = { ID_FRONT: "Mặt trước", ID_BACK: "Mặt sau", CONTRACT: "Hợp đồng" };
const thumb = "flex h-28 w-full items-center justify-center bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

/** Ảnh giấy tờ, hợp đồng: gửi nguyên bản, không nén, để còn đọc được và đối chiếu được. */
export function Files({ url, files, kinds, labels }: { url: string; files: FileInfo[]; kinds: string[]; labels?: Record<string, string> }) {
  const names = { ...defaults, ...labels };
  const open = useForm();
  const [view, setView] = useState<number | null>(null);
  const images = files.filter((f) => f.mime !== "application/pdf");
  return (
    <div className="space-y-4">
      {files.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{files.map((f) => (
        <figure key={f.id} className="overflow-hidden rounded-lg border">
          {f.mime === "application/pdf" ? <a href={`/api/v1/files/${f.id}`} target="_blank" rel="noreferrer" aria-label={`Mở ${names[f.kind]}, file PDF`} className={thumb}><IconFileTypePdf className="size-10 text-muted-foreground" /></a>
            : <button type="button" aria-label={`Xem ${names[f.kind].toLowerCase()}`} onClick={() => setView(images.indexOf(f))} className={thumb}><img src={`/api/v1/files/${f.id}`} alt="" loading="lazy" className="size-full object-cover" /></button>}
          <figcaption className="flex items-center justify-between gap-1 py-1 pl-3 text-xs"><span><b className="font-medium">{names[f.kind]}</b><span className="block text-muted-foreground">{date(f.created_at)}, {fileSize(f.size)}</span></span>
            <Button size="icon" variant="ghost" aria-label={`Xóa ${names[f.kind]}`} onClick={() => open({ title: "Xóa file này?", description: "File bị xóa khỏi hệ thống và không mở lại được từ app.", action: "Xóa file", danger: true, done: "Đã xóa file.", submit: () => api.del(`/files/${f.id}`) })}><IconTrash /></Button></figcaption>
        </figure>))}
      </div>}
      <Uploader pdf={kinds.includes("CONTRACT")} kinds={kinds.map((value) => ({ value, label: names[value] }))} used={files.map((f) => f.kind)} done="Đã mã hóa và tải lên" send={(file, kind, progress) => api.upload(url, file, kind, progress)} />
      <Lightbox slides={images.map((f) => ({ src: `/api/v1/files/${f.id}`, alt: names[f.kind] }))} at={view} onAt={setView} />
    </div>
  );
}

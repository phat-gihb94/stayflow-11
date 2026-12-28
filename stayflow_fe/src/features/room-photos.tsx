import { IconArrowDown, IconArrowUp, IconGripVertical, IconStar, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { FieldInput } from "@/components/fields";
import { Lightbox, type Slide } from "@/components/lightbox";
import { Badge, Panel } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Button } from "@/components/ui/button";
import { Uploader } from "@/components/upload";
import { useForm } from "@/contexts/FormContext";
import { useCatalog } from "@/features/catalog";
import { useAction } from "@/features/useApi";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import type { RoomDetail, RoomPhoto } from "@/types";

export const photoUrl = (id: string) => `/api/v1/room-photos/${id}`;
type Draft = Pick<RoomPhoto, "id" | "caption_vi" | "caption_en" | "tag_id">;

export function useSlides(room: Pick<RoomDetail, "photos" | "room_number">): Slide[] {
  const { of } = useCatalog();
  const tags = of("PHOTO_TAG");
  return room.photos.map((p) => ({ src: photoUrl(p.id), small: photoUrl(p.small_id), alt: tags.find((t) => t.id === p.tag_id)?.name_vi ?? `Phòng ${room.room_number}`, caption: p.caption_vi || undefined }));
}

/** Tải thêm, xếp thứ tự, ghi chú thích. Thứ tự và chú thích chỉ lưu khi bấm Lưu; tải lên và xóa thì có hiệu lực ngay. */
export function PhotoManager({ room }: { room: RoomDetail }) {
  const { of } = useCatalog();
  const open = useForm();
  const save = useAction("Đã lưu ảnh phòng.");
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [view, setView] = useState<number | null>(null);
  const slides = useSlides(room);
  // Ảnh vừa tải lên hoặc vừa xóa không được làm mất các chú thích đang gõ dở.
  const kept = draft?.filter((d) => room.photos.some((p) => p.id === d.id));
  const list: Draft[] = kept ? [...kept, ...room.photos.filter((p) => !kept.some((d) => d.id === p.id))] : room.photos;
  const move = (from: number, to: number) => { if (from < 0 || to < 0 || to >= list.length || from === to) return; const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); setDraft(next); };
  const change = (id: string, p: Partial<Draft>) => setDraft(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const store = () => save.mutate(() => api.put(`/rooms/${room.id}/photos`, { items: list.map(({ id, caption_vi, caption_en, tag_id }) => ({ id, caption_vi, caption_en, tag_id })) }), { onSuccess: () => setDraft(null) });
  const tags = (current: number | null) => [{ value: "", label: "Không ghi" }, ...of("PHOTO_TAG").filter((t) => t.is_active || t.id === current).map((t) => ({ value: String(t.id), label: t.name_vi }))];
  return (
    <div className="space-y-5">
      <Panel title="Thêm ảnh"><Uploader photo done="Đã tải ảnh lên" send={(file, _, progress) => api.upload(`/rooms/${room.id}/photos`, file, "", progress)} /></Panel>
      {list.length > 0 && <Panel title={`Ảnh của phòng (${list.length})`} flush>
        <ol className="divide-y border-t">{list.map((p, i) => {
          const photo = room.photos.find((x) => x.id === p.id)!;
          return (
            <li key={p.id} onDragOver={(e) => { if (!drag) return; e.preventDefault(); move(list.findIndex((x) => x.id === drag), i); }} onDrop={(e) => e.preventDefault()} className={cn("flex flex-col gap-4 p-4 sm:flex-row md:px-5", drag === p.id && "bg-accent opacity-60")}>
              <div className="flex shrink-0 gap-2 self-start max-sm:w-full sm:w-60">
                <span draggable aria-hidden title="Kéo để xếp lại" onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.id); const row = e.currentTarget.closest("li"); if (row) e.dataTransfer.setDragImage(row, 20, 20); setDrag(p.id); }} onDragEnd={() => setDrag(null)} className="hidden cursor-grab items-center text-muted-foreground active:cursor-grabbing sm:flex"><IconGripVertical className="size-5" /></span>
                <button type="button" onClick={() => setView(room.photos.indexOf(photo))} aria-label={`Xem ảnh ${i + 1}`} className="relative aspect-[3/2] w-full overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><img src={photoUrl(photo.small_id)} alt="" className="size-full object-cover" />{i === 0 && <Badge tone="ready" className="absolute top-2 left-2">Ảnh bìa</Badge>}</button>
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_180px] lg:*:col-span-1">
                  <FieldInput field={{ name: "caption_vi", label: "Chú thích, tiếng Việt", placeholder: "Giường đôi cạnh cửa sổ" }} values={p} set={(v) => change(p.id, v)} />
                  <FieldInput field={{ name: "caption_en", label: "Chú thích, tiếng Anh", placeholder: "Double bed by the window" }} values={p} set={(v) => change(p.id, v)} />
                  <FieldInput field={{ name: "tag_id", label: "Khu vực", type: "select", options: tags(photo.tag_id) }} values={{ tag_id: p.tag_id ?? "" }} set={(v) => change(p.id, { tag_id: v.tag_id ? Number(v.tag_id) : null })} />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="outline" aria-label={`Đưa ảnh ${i + 1} lên trước`} disabled={i === 0} onClick={() => move(i, i - 1)}><IconArrowUp />Lên</Button>
                  <Button type="button" size="sm" variant="outline" aria-label={`Đưa ảnh ${i + 1} xuống sau`} disabled={i === list.length - 1} onClick={() => move(i, i + 1)}><IconArrowDown />Xuống</Button>
                  {i > 0 && <Button type="button" size="sm" variant="outline" aria-label={`Đặt ảnh ${i + 1} làm ảnh bìa`} onClick={() => move(i, 0)}><IconStar />Đặt làm bìa</Button>}
                  <Button type="button" size="sm" variant="ghost" className="ml-auto text-destructive" aria-label={`Xóa ảnh ${i + 1}`} onClick={() => open({ title: "Xóa ảnh này?", description: <><img src={photoUrl(photo.small_id)} alt="" className="mb-3 max-h-40 rounded-md" />Ảnh mất khỏi trang giới thiệu ngay và không lấy lại được từ app.</>, action: "Xóa ảnh", danger: true, done: "Đã xóa ảnh.", submit: () => api.del(`/room-photos/${p.id}`) })}><IconTrash />Xóa</Button>
                </div>
              </div>
            </li>);
        })}</ol>
      </Panel>}
      {list.length > 0 && <SaveBar dirty={draft !== null} busy={save.isPending} label="Lưu thứ tự, chú thích" onReset={() => setDraft(null)} onSave={store} />}
      <Lightbox slides={slides} at={view} onAt={setView} />
    </div>
  );
}

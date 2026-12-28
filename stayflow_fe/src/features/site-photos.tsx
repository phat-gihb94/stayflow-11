import { IconArrowBackUp, IconPhotoPlus, IconPhotoUp, IconX } from "@tabler/icons-react";
import { useRef } from "react";
import type { Slide } from "@/components/lightbox";
import { Badge, Loaded, Panel } from "@/components/page";
import { HoverPhotos, Slider, useHeroPhotos, type Scene } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAction, useApi } from "@/features/useApi";
import { slipSlots } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { useLang, useProperty } from "@/pages/public/site";
import { api } from "@/services/api";
import type { SitePhoto } from "@/types";

/** Ảnh minh họa đi kèm app, tạo bằng AI. Dùng khi chưa tải ảnh thật, và luôn có nhãn để khách không hiểu nhầm. */
const files = import.meta.glob<string>("@/assets/site/*.webp", { eager: true, import: "default" });
const named = (name: string) => Object.entries(files).find(([path]) => path.endsWith(`/${name}.webp`))?.[1];
/** hero.webp, hero-2.webp, hero-3.webp... theo đúng thứ tự hiện. Muốn thêm ảnh thì thêm file, không phải sửa code. */
function samplesOf(slot: string) {
  const name = slot.toLowerCase(), out: { src: string; mobile?: string }[] = [];
  for (let i = 1; ; i++) { const n = i === 1 ? "" : `-${i}`, src = named(name + n); if (!src) return out; out.push({ src, mobile: named(`${name}-mobile${n}`) }); }
}
const samples = Object.fromEntries(["HERO", "DAILY", "MONTHLY", "SHARED", "AROUND"].map((slot) => [slot, samplesOf(slot)]));
const roomSamples = Object.entries(files).filter(([path]) => path.includes("/room-")).map(([, src]) => src);
export const sitePhotoUrl = (id: string) => `/api/v1/public/site-photos/${id}`;

export const SampleLabel = ({ className }: { className?: string }) => {
  const { t } = useLang();
  return <span className={cn("absolute rounded-md bg-black/60 px-2 py-0.5 text-xs text-white", className ?? "right-3 bottom-3")}>{t("Ảnh minh họa", "Illustration")}</span>;
};

/** Ảnh của một vị trí: ảnh thật nếu đã tải lên, chưa có thì ảnh minh họa. Vị trí đã ẩn trong app thì trả về null. */
function useScenes(slot: string, alt: string) {
  const { data: p } = useProperty();
  const photo = p?.photos.find((x) => x.slot === slot);
  if (!photo) return null;
  const own = photo.photo_id && photo.small_id ? [{ id: photo.photo_id, small_id: photo.small_id }, ...(photo.more ?? [])] : null;
  const scenes: Scene[] = own ? own.map((x) => ({ src: sitePhotoUrl(x.id), srcSet: `${sitePhotoUrl(x.small_id)} 720w, ${sitePhotoUrl(x.id)} 2048w`, alt })) : (samples[slot] ?? []).map((x) => ({ ...x, alt }));
  return scenes.length ? { scenes, sample: !own } : null;
}
function useWords() {
  const { t } = useLang();
  return { prev: t("Ảnh trước", "Previous photo"), next: t("Ảnh tiếp theo", "Next photo"), photo: (n: number) => t("Xem ảnh {n}", "Show photo {n}", { n }) };
}

/** Ảnh đầu trang giới thiệu, xem useHeroPhotos. */
export function useHero() {
  const { t } = useLang();
  const got = useScenes("HERO", "");
  return useHeroPhotos(got?.scenes ?? [], useWords(), got?.sample ? t("Ảnh minh họa", "Illustration") : undefined);
}

/** kind: hover là rê chuột thì ảnh tự đổi, slider là bấm lùi và tới, still là chỉ ảnh đầu. */
export function SitePicture({ slot, alt, className, eager, kind = "hover", controls, label }: { slot: string; alt: string; className?: string; eager?: boolean; kind?: "hover" | "slider" | "still"; controls?: string; label?: string }) {
  const got = useScenes(slot, alt), words = useWords();
  if (!got) return null;
  const sizes = kind === "hover" ? "(min-width: 768px) 50vw, 100vw" : "100vw";
  return (
    <figure className={cn("relative overflow-hidden", className)}>
      {kind === "hover" ? <HoverPhotos scenes={got.scenes} sizes={sizes} label={words.next} /> : <Slider scenes={kind === "still" ? got.scenes.slice(0, 1) : got.scenes} sizes={sizes} eager={eager} controls={controls} text={words} />}
      {got.sample && <SampleLabel className={label ?? "top-3 left-3"} />}
    </figure>
  );
}

/** Phòng chưa có ảnh thật thì dùng tạm ảnh minh họa, chọn cố định theo mã phòng. */
export const roomSample = (id: number) => roomSamples[id % roomSamples.length];

/** Ảnh cho phòng chưa có ảnh thật: một ảnh minh họa của phòng, rồi ảnh chung của tòa nhà. Ảnh nào không phải ảnh thật đều có nhãn. */
export function useStandInSlides(id: number, title: string): Slide[] {
  const { data: p } = useProperty();
  const { t } = useLang();
  const badge = t("Ảnh minh họa", "Illustration");
  const names: Record<string, string> = { SHARED: t("Không gian chung", "Shared space"), AROUND: t("Xung quanh tòa nhà", "Around the building"), HERO: t("Tòa nhà", "The building") };
  return [{ src: roomSample(id), alt: title, badge }, ...Object.keys(names).flatMap((slot) => {
    const x = p?.photos.find((y) => y.slot === slot);
    if (!x) return [];
    return [x.photo_id ? { src: sitePhotoUrl(x.photo_id), small: x.small_id && sitePhotoUrl(x.small_id), alt: names[slot] } : { src: samples[slot][0].src, alt: names[slot], badge }];
  })];
}

export function SitePhotoManager() {
  const query = useApi<SitePhoto[]>("/site-photos");
  return (
    <Panel title="Ảnh trên trang">
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">Vị trí chưa có ảnh thật thì trang dùng ảnh minh họa và ghi rõ “Ảnh minh họa”. Tải ảnh thật lên là nhãn tự mất. Mỗi vị trí thêm được tối đa 5 ảnh thật, khách bấm hoặc rê chuột để xem lần lượt. Mỗi lần đổi có hiệu lực ngay.</p>
      <Loaded query={query}>{(list) => <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{list.filter((p) => !slipSlots.includes(p.slot)).map((p) => <Slot key={p.slot} p={p} />)}</ul>}</Loaded>
    </Panel>
  );
}

function Slot({ p }: { p: SitePhoto }) {
  const input = useRef<HTMLInputElement>(null);
  const adding = useRef(false);
  const choose = (add: boolean) => { adding.current = add; input.current?.click(); };
  const act = useAction("Đã cập nhật ảnh trang giới thiệu.");
  const src = p.small_id ? sitePhotoUrl(p.small_id) : samples[p.slot]?.[0]?.src;
  return (
    <li className="min-w-0">
      <div className={cn("relative aspect-[3/2] overflow-hidden rounded-lg bg-muted", !p.is_shown && "opacity-40")}>{src && <img src={src} alt="" loading="lazy" className="size-full object-cover" />}{!p.small_id && <span className="absolute right-2 bottom-2"><Badge>Ảnh minh họa</Badge></span>}</div>
      <div className="mt-3 flex items-center justify-between gap-3"><p className="font-medium">{p.name}</p><label className="flex items-center gap-2 text-sm">Hiện<Switch checked={p.is_shown} disabled={act.isPending} onCheckedChange={(is_shown) => act.mutate(() => api.put("/site-photos", { slot: p.slot, is_shown }))} /></label></div>
      <p className="mt-1 text-sm text-muted-foreground">{p.hint}</p>
      {p.more.length > 0 && <ul className="mt-3 grid grid-cols-4 gap-2">{p.more.map((x, i) => <li key={x.id} className="relative"><img src={sitePhotoUrl(x.small_id)} alt={`${p.name}, ảnh ${i + 2}`} loading="lazy" className="aspect-[3/2] w-full rounded-md object-cover" /><Button type="button" size="icon-xs" variant="secondary" className="absolute top-1 right-1" aria-label={`Bỏ ảnh ${i + 2} của ${p.name}`} disabled={act.isPending} onClick={() => act.mutate(() => api.del(`/site-slides/${x.id}`))}><IconX /></Button></li>)}</ul>}
      <div className="mt-3 flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={`Chọn ảnh: ${p.name}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) act.mutate(() => api.upload(`/site-photos/${p.slot}${adding.current ? "?add=1" : ""}`, f)); }} />
        <Button type="button" size="sm" variant="outline" disabled={act.isPending} onClick={() => choose(false)}><IconPhotoUp />{act.isPending ? "Đang lưu…" : p.small_id ? "Thay ảnh đầu" : "Thay ảnh"}</Button>
        {p.small_id && p.more.length < 4 && <Button type="button" size="sm" variant="outline" disabled={act.isPending} onClick={() => choose(true)}><IconPhotoPlus />Thêm ảnh</Button>}
        {p.small_id && <Button type="button" size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate(() => api.del(`/site-photos/${p.slot}`))}><IconArrowBackUp />Dùng ảnh minh họa</Button>}
      </div>
      {act.error && <p role="alert" className="mt-2 text-sm text-destructive">{act.error.message}</p>}
    </li>
  );
}

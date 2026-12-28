import { useQueryClient } from "@tanstack/react-query";
import { IconCheck, IconExternalLink, IconPhotoOff } from "@tabler/icons-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { Loaded, Page, Panel } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Button } from "@/components/ui/button";
import { useCatalog } from "@/features/catalog";
import { halfFilled, PairList } from "@/features/pair-list";
import { photoUrl } from "@/features/room-photos";
import { GooglePreview, homeDefaults, inLang, langName, languages, SeoFields, ShareCard, siteBase, useSiteInfo, type Lang } from "@/features/seo";
import { useAction, useApi } from "@/features/useApi";
import { LookupIcon } from "@/lib/icons";
import { SitePhotoManager } from "@/features/site-photos";
import { cn } from "@/lib/utils";
import { api, type ApiError } from "@/services/api";
import type { GuestInfo, PublicRoom, SiteContent } from "@/types";

export default function SitePage() {
  const query = useApi<SiteContent>("/site");
  return <Page form title="Trang giới thiệu" guide="site" actions={<Button variant="outline" asChild><a href="/" target="_blank" rel="noreferrer">Mở trang giới thiệu<IconExternalLink /></a></Button>}><Loaded query={query}>{(s) => <Form s={s} />}</Loaded></Page>;
}

const example: Record<Lang, { place: string; far: string }> = {
  vi: { place: "Chợ Bến Thành", far: "5 phút đi bộ" },
  en: { place: "Ben Thanh Market", far: "5 min walk" },
};

function Form({ s }: { s: SiteContent }) {
  const [saved, setSaved] = useState<Values>(s);
  const [v, setV] = useState<Values>(s);
  const [round, setRound] = useState(0); // đổi khi bỏ thay đổi, để hai danh sách nạp lại
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const info = useSiteInfo();
  const { of } = useCatalog();
  const rooms = useApi<PublicRoom[]>("/public/rooms");
  const set = (p: Values) => setV((x) => ({ ...x, ...p }));
  const field = (f: Field) => <FieldInput key={f.name} field={f} values={v} set={set} error={errors[f.name]} />;
  const both = (name: string, label: string, extra: Partial<Field> = {}) => <div key={name} className="grid grid-cols-2 gap-4 lg:gap-x-8">{languages.map((l) => field({ half: true, name: `${name}_${l}`, label: `${label}, ${inLang[l]}`, type: "textarea", ...extra, required: extra.required && l === "vi" }))}</div>;
  const pairs = (name: string, render: (l: Lang) => ReactNode) => <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{languages.map((l) => <div key={l} className="min-w-0"><h3 className="mb-2 text-sm font-medium">{langName[l]}</h3>{render(l)}{errors[`${name}_${l}`] && <p role="alert" className="mt-2 text-sm text-destructive">{errors[`${name}_${l}`]}</p>}</div>)}</div>;
  const photos = (rooms.data ?? []).flatMap((r) => r.photos.map((p) => ({ ...p, room: r.room_number })));
  const base = siteBase(v.site_url);
  const seo = (l: Lang) => { const auto = homeDefaults(l, info?.name ?? "", v[`intro_${l}`] || v.intro_vi, (rooms.data ?? []).map((r) => r.daily_price)); return { auto, title: v[`seo_title_${l}`] || v.seo_title_vi || auto.title, description: v[`seo_description_${l}`] || v.seo_description_vi || auto.description }; };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const half = ["nearby_vi", "nearby_en"].filter((k) => halfFilled(v[k]));
    if (half.length) return setErrors({ form: "Còn dòng mới điền một ô ở Gần đây.", ...Object.fromEntries(half.map((k) => [k, "Điền đủ hai ô, hoặc xóa dòng còn thiếu."])) });
    setBusy(true);
    setErrors({});
    try {
      await api.put("/site", v);
      setSaved(v);
      toast.success("Đã lưu trang giới thiệu.");
      await client.invalidateQueries();
    } catch (err) { const x = err as ApiError; setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }

  const pick = (id: string | null, label: string, content: ReactNode) => (
    <button key={id ?? "none"} type="button" aria-pressed={v.cover_photo_id === id} aria-label={label} title={label} onClick={() => set({ cover_photo_id: id })} className={cn("relative aspect-[3/2] w-full overflow-hidden rounded-md bg-muted text-xs text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60", v.cover_photo_id === id ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : "hover:opacity-85")}>
      {content}{v.cover_photo_id === id && <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"><IconCheck className="size-3.5" /></span>}
    </button>);

  return (
    <div className="space-y-5">
    <SitePhotoManager />
    <MapLink />
    <form onSubmit={submit} className="space-y-5">
      <Panel title="Lời giới thiệu"><div className="space-y-5">
        <p className="text-sm text-muted-foreground">Tiếng Anh để trống thì khách nước ngoài thấy phần tiếng Việt. Tên, địa chỉ, số điện thoại sửa ở <Link className="text-primary underline underline-offset-4" to="/manage/settings">Cấu hình</Link>.</p>
        {both("title", "Câu mở đầu", { type: "text", required: true })}{both("intro", "Giới thiệu tòa nhà")}
      </div></Panel>
      <Panel title="Trang Về chúng tôi" action={<Button type="button" size="sm" variant="outline" asChild><a href="/ve-chung-toi" target="_blank" rel="noreferrer">Xem trang<IconExternalLink /></a></Button>}><div className="space-y-5">
        <p className="text-sm text-muted-foreground">Kể tòa nhà do ai lo, cho thuê thế nào, có gì khác. Để một dòng trống giữa hai đoạn. Đoạn đầu cũng hiện ở trang đầu. Số phòng, diện tích và giá trên trang này tự lấy từ Phòng và giá. Câu hỏi và bài viết sửa ở <Link className="text-primary underline underline-offset-4" to="/manage/faqs">Câu hỏi hay gặp</Link> và <Link className="text-primary underline underline-offset-4" to="/manage/blog">Blog</Link>.</p>
        {both("about_title", "Tiêu đề", { type: "text" })}{both("about", "Nội dung")}
      </div></Panel>
      <Panel title="Ảnh khi chia sẻ link">
        {rooms.isError ? <p className="text-sm text-destructive">{rooms.error.message}</p> : photos.length === 0 && rooms.data ? <p className="text-sm text-muted-foreground">Chưa có ảnh nào để chọn. Vào <Link className="text-primary underline underline-offset-4" to="/manage/rooms">Phòng và giá</Link>, mở một phòng và thêm ảnh trước.</p> : <>
          <p className="mb-3 text-sm text-muted-foreground">Chọn từ ảnh các phòng đang hiện trên trang giới thiệu. Ảnh này cũng hiện khi gửi link qua Zalo, Facebook.</p>
          <div className="grid max-h-80 grid-cols-3 gap-3 overflow-y-auto p-1 sm:grid-cols-5 xl:grid-cols-8">{pick(null, "Không dùng ảnh bìa", <span className="flex size-full flex-col items-center justify-center gap-1"><IconPhotoOff className="size-5" />Không dùng</span>)}{photos.map((p) => pick(p.id, `Ảnh phòng ${p.room}${p.caption_vi ? `, ${p.caption_vi}` : ""}`, <><img src={photoUrl(p.small_id)} alt="" loading="lazy" className="size-full object-cover" /><span className="absolute inset-x-0 bottom-0 bg-black/55 px-1.5 py-0.5 text-left text-white">{p.room}</span></>))}</div></>}
        {errors.cover_photo_id && <p role="alert" className="mt-3 text-sm text-destructive">{errors.cover_photo_id}</p>}
      </Panel>
      <Panel title="Điều kiện thuê và nội quy"><div className="space-y-5">
        <p className="text-sm text-muted-foreground">Mỗi dòng là một ý.</p>
        {both("daily_terms", "Thuê theo đêm")}{both("monthly_terms", "Thuê theo tháng")}{both("house_rules", "Nội quy")}
      </div></Panel>
      <Panel title="Gần đây">
        <p className="mb-4 text-sm text-muted-foreground">Chợ, trường, bệnh viện, ga gần tòa nhà. Giúp người tìm “phòng gần…” trên Google thấy bạn. Để trống cả hai thứ tiếng thì trang không hiện phần này.</p>
        {pairs("nearby", (l) => <PairList key={round} value={v[`nearby_${l}`]} onChange={(text) => set({ [`nearby_${l}`]: text })} add="Thêm địa điểm" left={{ label: "Địa điểm", placeholder: example[l].place }} right={{ label: "Khoảng cách", placeholder: example[l].far }} />)}
      </Panel>
      <Panel title="Hiện trên Google"><div className="space-y-6">
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{languages.map((l) => { const x = seo(l); return <div key={l} className="min-w-0 space-y-4"><SeoFields lang={l} values={v} set={set} errors={errors} auto={x.auto} /><GooglePreview site={info?.name ?? ""} url={base + (l === "vi" ? "/" : "/en")} title={x.title} description={x.description} /></div>; })}</div>
        <div className="grid gap-x-8 gap-y-6 border-t pt-6 lg:grid-cols-2">
          <div className="grid grid-cols-2 content-start gap-4">
            {field({ name: "site_url", label: "Địa chỉ trang web", placeholder: "https://tenmien.vn", hint: "Điền khi đã có tên miền. Google dùng địa chỉ này làm địa chỉ chính." })}
            {field({ name: "google_code", label: "Mã xác minh Google Search Console", hint: "Trong Search Console chọn cách xác minh bằng thẻ HTML, rồi chép phần nằm trong content=\"…\"." })}
            {field({ name: "allow_index", label: "Cho Google hiện trang này", type: "checkbox", hint: "Tắt khi trang chưa sẵn sàng. Google cần vài ngày mới cập nhật." })}
          </div>
          <ShareCard image={photos.some((p) => p.id === v.cover_photo_id) ? photoUrl(v.cover_photo_id) : undefined} host={URL.canParse(base) ? new URL(base).host : base} title={seo("vi").title} description={seo("vi").description} />
        </div>
      </div></Panel>
      <Panel title="Link kênh đặt phòng và mạng xã hội"><div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{([["CHANNEL", "Kênh đặt phòng"], ["SOCIAL", "Mạng xã hội"]] as const).map(([kind, title]) => (
        <section key={kind} className="min-w-0"><div className="mb-2 flex items-center justify-between gap-3"><h3 className="text-sm font-medium">{title}</h3><Link className="text-sm text-primary underline-offset-4 hover:underline" to={`/manage/catalog?kind=${kind}`}>Sửa</Link></div>
          <ul className="divide-y border-y text-sm">{of(kind).filter((x) => x.is_active).map((x) => <li key={x.id} className="flex items-center gap-3 py-2.5"><LookupIcon name={x.icon} className="size-5 shrink-0 text-muted-foreground" /><span className="shrink-0">{x.name_vi}</span><span className="ml-auto min-w-0 truncate text-muted-foreground">{x.url || "Chưa gắn link"}</span></li>)}</ul></section>))}</div></Panel>
      <SaveBar dirty={JSON.stringify(v) !== JSON.stringify(saved)} busy={busy} error={errors.form} label="Lưu trang giới thiệu" onReset={() => { setV(saved); setErrors({}); setRound(round + 1); }} />
    </form>
    </div>
  );
}

/** Link bản đồ lưu chung với thông tin gửi khách, nên có nút lưu riêng. */
function MapLink() {
  const { data } = useApi<GuestInfo>("/guest-info");
  const [url, setUrl] = useState<string>();
  const save = useAction("Đã lưu link bản đồ.");
  if (!data) return null;
  const value = url ?? data.map_url;
  return (
    <Panel title="Bản đồ"><div className="flex flex-wrap items-end gap-3"><div className="min-w-60 flex-1"><FieldInput field={{ name: "map_url", label: "Link Google Maps của tòa nhà", placeholder: "https://maps.app.goo.gl/...", hint: "Mở Google Maps, tìm tòa nhà, bấm Chia sẻ rồi chép link." }} values={{ map_url: value }} error={(save.error as ApiError | null)?.fields?.map_url} set={(p) => setUrl(p.map_url)} /></div>
      <Button type="button" variant="outline" disabled={save.isPending || value === data.map_url} onClick={() => save.mutate(() => api.put("/guest-info", { ...data, map_url: value }))}>Lưu link</Button></div></Panel>
  );
}

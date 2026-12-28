import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FieldInput, type Values } from "@/components/fields";
import { Panel } from "@/components/page";
import { SaveBar } from "@/components/save-bar";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useCatalog } from "@/features/catalog";
import { GooglePreview, langName, languages, roomDefaults, SeoFields, siteBase, useSiteInfo } from "@/features/seo";
import { LookupIcon } from "@/lib/icons";
import { api, type ApiError } from "@/services/api";
import type { RoomDetail } from "@/types";

const start = (r: RoomDetail): Values => ({
  description_vi: r.description_vi, description_en: r.description_en, seo_title_vi: r.seo_title_vi, seo_title_en: r.seo_title_en, seo_description_vi: r.seo_description_vi, seo_description_en: r.seo_description_en, is_public: r.is_public,
  amenities: [...r.amenities].sort((a, b) => a - b), specs: Object.fromEntries(r.specs.map((s) => [s.lookup_id, { value_vi: s.value_vi, value_en: s.value_en }])),
});
const more = "text-sm text-primary underline-offset-4 hover:underline";

/** Thông số, tiện ích, mô tả và SEO của một phòng: sửa chung một form, lưu một lần. */
export function RoomContentForm({ room, canCatalog }: { room: RoomDetail; canCatalog: boolean }) {
  const [saved, setSaved] = useState(() => start(room));
  const [v, setV] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const catalog = useCatalog();
  const site = useSiteInfo();
  const set = (p: Values) => setV((x) => ({ ...x, ...p }));
  const has = (id: number) => v.amenities.includes(id);
  const toggle = (id: number, on: boolean) => set({ amenities: (on ? [...v.amenities, id] : v.amenities.filter((x: number) => x !== id)).sort((a: number, b: number) => a - b) });
  const spec = (id: number, p: Values) => set({ specs: { ...v.specs, [id]: { value_vi: "", value_en: "", ...v.specs[id], ...p } } });
  const typeEn = catalog.of("ROOM_TYPE").find((t) => t.name_vi === room.room_type)?.name_en ?? "";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api.put(`/rooms/${room.id}/details`, { ...v, specs: Object.entries(v.specs as Record<string, Values>).map(([id, x]) => ({ lookup_id: Number(id), ...x })) });
      setSaved(v);
      toast.success("Đã lưu nội dung phòng.");
      await client.invalidateQueries();
    } catch (err) { const x = err as ApiError; setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Panel title="Thông số" action={canCatalog && <Link className={more} to="/manage/catalog?kind=SPEC">Sửa danh sách thông số</Link>}>
        <p className="mb-4 text-sm text-muted-foreground">Ô nào để trống thì không hiện. Tiếng Anh để trống thì dùng phần tiếng Việt.</p>
        <ul className="grid gap-x-8 gap-y-4 xl:grid-cols-2">{catalog.of("SPEC").filter((s) => s.is_active || v.specs[s.id]?.value_vi).map((s) => (
          <li key={s.id} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[190px_1fr_1fr]">
            <span className="col-span-2 flex items-center gap-2 text-sm sm:col-span-1"><LookupIcon name={s.icon} className="size-5 shrink-0 text-muted-foreground" />{s.name_vi}{s.unit && <span className="text-muted-foreground">({s.unit})</span>}</span>
            <Input aria-label={`${s.name_vi}, tiếng Việt`} placeholder="Tiếng Việt" maxLength={200} value={v.specs[s.id]?.value_vi ?? ""} onChange={(e) => spec(s.id, { value_vi: e.target.value })} />
            <Input aria-label={`${s.name_vi}, tiếng Anh`} placeholder="Tiếng Anh" maxLength={200} value={v.specs[s.id]?.value_en ?? ""} onChange={(e) => spec(s.id, { value_en: e.target.value })} />
          </li>))}</ul>
      </Panel>
      <Panel title={`Tiện ích (${v.amenities.length})`} action={canCatalog && <Link className={more} to="/manage/catalog?kind=AMENITY">Sửa danh sách tiện ích</Link>}>
        <div className="space-y-6">{catalog.amenities.map(({ group, items }) => {
          const shown = items.filter((a) => a.is_active || has(a.id));
          return shown.length > 0 && <fieldset key={group.id}><legend className="mb-2 text-sm font-semibold">{group.name_vi}</legend>
            <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{shown.map((a) => <label key={a.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-muted sm:min-h-10"><Checkbox checked={has(a.id)} onCheckedChange={(c) => toggle(a.id, c === true)} /><LookupIcon name={a.icon} className="size-5 shrink-0 text-muted-foreground" /><span className="min-w-0">{a.name_vi}</span></label>)}</div></fieldset>;
        })}</div>
      </Panel>
      <Panel title="Mô tả cho khách">
        <div className="grid grid-cols-2 gap-4 lg:gap-x-8">{languages.map((l) => <FieldInput key={l} field={{ name: `description_${l}`, label: langName[l], half: true, type: "textarea", placeholder: l === "vi" ? "Phòng ở tầng 3, nhìn ra đường, nhiều nắng sáng…" : "Third-floor studio facing the street, bright in the morning…" }} values={v} set={set} error={errors[`description_${l}`]} />)}</div>
      </Panel>
      <Panel title="Trang giới thiệu và Google">
        <label className="mb-5 flex items-start gap-2.5 text-sm"><Checkbox checked={v.is_public} onCheckedChange={(c) => set({ is_public: c === true })} className="mt-0.5" /><span>Hiện phòng này trên trang giới thiệu<span className="block text-muted-foreground">Khách chỉ thấy ảnh, giá, thông số và tiện ích, không thấy phòng đang trống hay có người.</span></span></label>
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">{languages.map((l) => {
          const auto = roomDefaults(room, l, typeEn, site?.name ?? "", v[`description_${l}`] || v.description_vi);
          return <div key={l} className="min-w-0 space-y-4"><SeoFields lang={l} values={v} set={set} errors={errors} auto={auto} /><GooglePreview site={site?.name ?? ""} url={`${siteBase(site?.site.site_url)}${l === "vi" ? "/phong/" : "/en/rooms/"}${room.room_number.toLowerCase()}`} title={v[`seo_title_${l}`] || v.seo_title_vi || auto.title} description={v[`seo_description_${l}`] || v.seo_description_vi || auto.description} /></div>;
        })}</div>
      </Panel>
      <SaveBar dirty={JSON.stringify(v) !== JSON.stringify(saved)} busy={busy} error={errors.form} label="Lưu nội dung phòng" onReset={() => { setV(saved); setErrors({}); }} />
    </form>
  );
}

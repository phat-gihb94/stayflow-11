import { IconPhotoUp, IconTrash } from "@tabler/icons-react";
import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { Empty, Loaded, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { sitePhotoUrl } from "@/features/site-photos";
import { useAction, useApi } from "@/features/useApi";
import { placeholders, slipSlots } from "@/lib/labels";
import { today } from "@/lib/format";
import { api, type ApiError } from "@/services/api";
import type { ConfirmSettings, ContractSettings, SitePhoto } from "@/types";

/** Tab "Hợp đồng và phiếu" trong Cấu hình. */
export function ContractSettingsTab() {
  const { can } = useAuth();
  const contract = useApi<ContractSettings>(can("guests:sensitive") ? "/contract-settings" : null);
  const slip = useApi<ConfirmSettings>("/confirm-settings");
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      {can("guests:sensitive") ? <Loaded query={contract}>{(d) => <Form key={`c${d.version}`} url="/contract-settings" title="Bên cho thuê trên hợp đồng" initial={d} done="Đã lưu thông tin bên cho thuê." intro={<>Các ô này tự điền vào hợp đồng và phụ lục. Số CCCD được mã hóa. Số ngày báo trước, ngày hoàn cọc và ngày trả tiền sửa ở <Link className="underline" to="/manage/settings?tab=system">Thông số hệ thống</Link>, nhóm Hợp đồng.</>}
        fields={[{ name: "owner_name", label: "Họ tên chủ nhà" }, { name: "owner_id_number", label: "Số CCCD", half: true }, { name: "owner_id_issued_on", label: "Ngày cấp", type: "date", half: true, max: today() }, { name: "owner_id_issued_by", label: "Nơi cấp" }, { name: "owner_address", label: "Địa chỉ thường trú" },
          { name: "terms_vi", label: "Thỏa thuận riêng, tiếng Việt", type: "textarea", hint: "Mỗi dòng là một ý. Thêm vào cuối hợp đồng." }, { name: "terms_en", label: "Thỏa thuận riêng, tiếng Anh", type: "textarea", hint: "Dịch theo đúng thứ tự các dòng ở trên." }]} />}</Loaded>
        : <Panel title="Bên cho thuê trên hợp đồng"><Empty>Cần quyền xem số giấy tờ để sửa phần này.</Empty></Panel>}
      <div className="grid gap-5">
        <SlipPhotos />
        <Loaded query={slip}>{(d) => <Form key={`s${d.version}`} url="/confirm-settings" title="Phiếu xác nhận đặt phòng" initial={d} done="Đã lưu câu chữ trên phiếu." intro="Để trống ô nào thì phiếu dùng câu có sẵn, là câu hiện mờ trong ô đó."
          fields={[...(["vi", "en"] as const).flatMap((l): Field[] => { const lang = l === "vi" ? "tiếng Việt" : "tiếng Anh"; return [{ name: `title_${l}`, label: `Tên phiếu, ${lang}`, placeholder: d.defaults[`title_${l}`] }, { name: `greeting_${l}`, label: `Lời chào, ${lang}`, type: "textarea", placeholder: d.defaults[`greeting_${l}`] }, { name: `closing_${l}`, label: `Lời kết, ${lang}`, type: "textarea", placeholder: d.defaults[`closing_${l}`] }, { name: `cancel_${l}`, label: `Chính sách hủy, ${lang}`, type: "textarea", hint: "Mỗi dòng là một ý." }]; })]}
          after={<div className="col-span-2 rounded-md bg-muted p-3 text-sm"><p className="mb-2 font-medium">Chỗ điền tự động trong tên phiếu, lời chào và lời kết</p><ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">{d.placeholders.map((p) => <li key={p}><code className="rounded bg-card px-1.5 py-0.5 text-xs">{`{${p}}`}</code> {placeholders[p]}</li>)}</ul></div>} />}</Loaded>
      </div>
    </div>
  );
}

function Form<T extends { version: number }>({ url, title, intro, fields, initial, done, after }: { url: string; title: string; intro: React.ReactNode; fields: Field[]; initial: T; done: string; after?: React.ReactNode }) {
  const [v, setV] = useState<Values>({ ...initial });
  const action = useAction(done);
  const errors = (action.error as ApiError | null)?.fields ?? {};
  const submit = (e: FormEvent) => { e.preventDefault(); action.mutate(() => api.put(url, { ...Object.fromEntries(fields.map((f) => [f.name, f.type === "date" ? v[f.name] || null : v[f.name] ?? ""])), version: initial.version })); };
  return (
    <Panel title={title}><form onSubmit={submit}>
      <p className="mb-4 text-sm text-muted-foreground">{intro}</p>
      <div className="grid grid-cols-2 gap-4">{fields.map((f) => <FieldInput key={f.name} field={f} values={v} set={(p) => setV((x) => ({ ...x, ...p }))} error={errors[f.name]} />)}{after}</div>
      <div className="mt-4 flex items-center justify-end gap-4">{action.error && <p role="alert" className="text-sm text-destructive">{action.error.message}</p>}<Button type="submit" disabled={action.isPending}>{action.isPending ? "Đang lưu…" : "Lưu"}</Button></div>
    </form></Panel>
  );
}

/** Logo và ảnh bìa, dùng cho phiếu in và thư. */
function SlipPhotos() {
  const query = useApi<SitePhoto[]>("/site-photos");
  return <Panel title="Logo và ảnh bìa"><Loaded query={query}>{(list) => <ul className="grid gap-5 sm:grid-cols-2">{list.filter((p) => slipSlots.includes(p.slot)).map((p) => <SlipPhoto key={p.slot} p={p} />)}</ul>}</Loaded></Panel>;
}

function SlipPhoto({ p }: { p: SitePhoto }) {
  const input = useRef<HTMLInputElement>(null);
  const act = useAction("Đã cập nhật ảnh trên phiếu.");
  return (
    <li className="min-w-0">
      <div className="flex aspect-[3/1] items-center justify-center overflow-hidden rounded-lg border bg-white">{p.photo_id ? <img src={sitePhotoUrl(p.photo_id)} alt={p.name} className={p.slot === "LOGO" ? "max-h-full max-w-full object-contain p-2" : "size-full object-cover"} /> : <span className="text-sm text-[#55645e]">Chưa có ảnh</span>}</div>
      <p className="mt-3 text-sm font-medium">{p.name}</p><p className="mt-1 text-sm text-muted-foreground">{p.hint}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label={`Chọn ảnh: ${p.name}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) act.mutate(() => api.upload(`/site-photos/${p.slot}`, f)); }} />
        <Button type="button" size="sm" variant="outline" disabled={act.isPending} onClick={() => input.current?.click()}><IconPhotoUp />{act.isPending ? "Đang lưu…" : p.photo_id ? "Thay ảnh" : "Chọn ảnh"}</Button>
        {p.photo_id && <Button type="button" size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate(() => api.del(`/site-photos/${p.slot}`))}><IconTrash />Bỏ ảnh</Button>}
      </div>
      {act.error && <p role="alert" className="mt-2 text-sm text-destructive">{act.error.message}</p>}
    </li>
  );
}

import { IconArrowDown, IconArrowUp, IconCopy, IconListCheck, IconPlus, IconX } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { MoneyInput } from "@/components/fields";
import { Badge, DataTable, Empty, Loaded, Panel } from "@/components/page";
import { Dropdown } from "@/components/pickers";
import { SaveBar } from "@/components/save-bar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { money, num } from "@/lib/format";
import { assetCondition } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { api, type ApiError } from "@/services/api";
import type { Lookup, Room, RoomAsset, RoomAssets, RoomDetail } from "@/types";

interface Row { key: number; id: number; name: string; name_en: string; quantity: number | ""; condition: string; price: number | ""; note: string; damaged: number; lost: number }

let keys = 0;
const rowOf = (a: RoomAsset): Row => ({ ...a, key: ++keys, price: a.price || "" });
const blank = (l?: Lookup): Row => ({ key: ++keys, id: 0, name: l?.name_vi ?? "", name_en: l?.name_en ?? "", quantity: l?.quantity ?? 1, condition: "GOOD", price: "", note: "", damaged: 0, lost: 0 });
const same = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
const body = (rows: Row[]) => rows.map(({ id, name, name_en, quantity, condition, price, note }) => ({ id, name, name_en, quantity: quantity || 0, condition, price: price || 0, note }));
const conditions = Object.entries(assetCondition).map(([value, label]) => ({ value, label: label.vi }));
const grid = "lg:grid-cols-[4rem_minmax(0,1.3fr)_minmax(0,1.2fr)_4.5rem_10rem_8.5rem_minmax(0,1.2fr)_2.25rem]";

/** Món đang hỏng hoặc đang thiếu của phòng, tính theo việc bảo trì chưa xong. */
export const AssetFlags = ({ a }: { a: { damaged: number; lost: number } }) => <>{a.damaged > 0 && <Badge tone="maintenance">{num(a.damaged)} đang hỏng</Badge>}{a.lost > 0 && <Badge tone="maintenance">{num(a.lost)} đang thiếu</Badge>}</>;

export function RoomAssetsForm({ room }: { room: RoomDetail }) {
  const query = useApi<RoomAssets>(`/rooms/${room.id}/assets`);
  return <Loaded query={query}>{(d) => <Editor room={room} data={d} />}</Loaded>;
}

function Editor({ room, data }: { room: RoomDetail; data: RoomAssets }) {
  const [version, setVersion] = useState(data.version);
  const [saved, setSaved] = useState(() => data.items.map(rowOf));
  const [rows, setRows] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const catalog = useCatalog();
  const { can } = useAuth();
  const copy = useCopyAssets(room);
  const dirty = JSON.stringify(body(rows)) !== JSON.stringify(body(saved));
  // Máy chủ có bản mới mà chưa sửa gì dở thì lấy theo; đang sửa dở thì giữ nguyên chữ đã gõ.
  if (data.version !== version && !dirty) {
    const next = data.items.map(rowOf);
    setVersion(data.version); setSaved(next); setRows(next);
  }
  const change = (next: Row[]) => { setRows(next); setErrors({}); };
  const set = (key: number, p: Partial<Row>) => change(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const move = (from: number, to: number) => { const next = [...rows]; next.splice(to, 0, ...next.splice(from, 1)); change(next); };
  const have = new Set(rows.map((r) => same(r.name)));
  const suggested = catalog.of("ASSET").filter((l) => l.is_active && !have.has(same(l.name_vi)));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await api.put(`/rooms/${room.id}/assets`, { version, items: body(rows) });
      setSaved(rows);
      toast.success("Đã lưu danh sách tài sản.");
      await client.invalidateQueries();
    } catch (e) { const x = e as ApiError; setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <Panel title={`Tài sản trong phòng (${rows.length})`} flush action={<div className="flex flex-wrap gap-2">
        {suggested.length > 0 && rows.length < 100 && <Button size="sm" variant="outline" onClick={() => change([...rows, ...suggested.map(blank)].slice(0, 100))}><IconListCheck />{rows.length ? "Thêm các món gợi ý còn thiếu" : "Lấy danh sách gợi ý"}</Button>}
        {saved.length > 0 && <Button size="sm" variant="outline" disabled={dirty} title={dirty ? "Hãy lưu trước khi chép" : undefined} onClick={() => void copy()}><IconCopy />Chép sang phòng khác</Button>}</div>}>
        <p className="px-4 pt-1 pb-4 text-sm text-muted-foreground md:px-5">Khách nhận phòng thì danh sách này được chép vào biên bản bàn giao. Giá đền để trống nghĩa là chưa đặt. {can("settings:manage") && <Link to="/manage/catalog?kind=ASSET" className="text-primary underline-offset-4 hover:underline">Sửa danh sách gợi ý</Link>}</p>
        {rows.length > 0 && <>
          <div aria-hidden className={cn("hidden gap-2 border-t px-5 py-2 text-xs font-medium text-muted-foreground lg:grid", grid)}><span>Thứ tự</span><span>Tên món</span><span>Tên tiếng Anh</span><span>Số lượng</span><span>Tình trạng</span><span>Giá đền 1 cái</span><span>Ghi chú</span></div>
          <ul className="divide-y border-t">{rows.map((r, i) => {
            const name = r.name || `món ${i + 1}`, err = errors[`items.${i}.name`] ?? errors[`items.${i}.quantity`];
            return (
              <li key={r.key} className="px-4 py-3 md:px-5 lg:py-2">
                <div className={cn("grid grid-cols-[4rem_minmax(0,1fr)_2.25rem] items-center gap-2", grid)}>
                  <span className="flex"><Button size="icon-sm" variant="ghost" aria-label={`Đưa ${name} lên`} disabled={i === 0} onClick={() => move(i, i - 1)}><IconArrowUp /></Button><Button size="icon-sm" variant="ghost" aria-label={`Đưa ${name} xuống`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}><IconArrowDown /></Button></span>
                  <Input aria-label={`Tên món ${i + 1}`} placeholder="Tên món" maxLength={80} aria-invalid={Boolean(err)} value={r.name} onChange={(e) => set(r.key, { name: e.target.value })} />
                  <Button size="icon-sm" variant="ghost" className="lg:order-last" aria-label={`Bỏ ${name}`} onClick={() => change(rows.filter((x) => x.key !== r.key))}><IconX /></Button>
                  <div className="col-span-3 grid grid-cols-2 gap-2 lg:contents">
                    <Input aria-label={`Tên tiếng Anh của ${name}`} placeholder="Tên tiếng Anh" maxLength={80} value={r.name_en} onChange={(e) => set(r.key, { name_en: e.target.value })} />
                    <div className="flex items-center gap-2"><span aria-hidden className="text-xs text-muted-foreground lg:hidden">SL</span><Input aria-label={`Số lượng ${name}`} type="number" min={1} max={999} step={1} inputMode="numeric" value={r.quantity} onChange={(e) => set(r.key, { quantity: e.target.value === "" ? "" : Number(e.target.value) })} /></div>
                    <Dropdown aria-label={`Tình trạng ${name}`} value={r.condition} onChange={(condition) => set(r.key, { condition })} options={conditions} />
                    <MoneyInput aria-label={`Giá đền một cái ${name}`} placeholder="Giá đền" value={r.price} onChange={(price) => set(r.key, { price })} />
                    <Input aria-label={`Ghi chú ${name}`} placeholder="Ghi chú" className="col-span-2 lg:col-span-1" maxLength={200} value={r.note} onChange={(e) => set(r.key, { note: e.target.value })} />
                  </div>
                </div>
                {(r.damaged > 0 || r.lost > 0) && <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground lg:pl-[4.5rem]"><AssetFlags a={r} />Hoàn thành việc này ở Bảo trì thì tự đủ lại.</p>}
                {err && <p role="alert" className="mt-1 text-sm text-destructive lg:pl-[4.5rem]">{err}</p>}
              </li>); })}</ul></>}
        {!rows.length && <Empty>Phòng {room.room_number} chưa có danh sách tài sản. Lấy danh sách gợi ý rồi bỏ bớt món không có, hoặc thêm từng món.</Empty>}
        {rows.length < 100 && <div className="flex flex-wrap gap-2 border-t px-4 py-3 md:px-5"><Button variant="outline" onClick={() => change([...rows, blank()])}><IconPlus />Thêm món</Button>
          {suggested.length > 0 && <Dropdown aria-label="Thêm món gợi ý" className="w-56" value="" placeholder="Thêm món gợi ý" onChange={(id) => { const l = suggested.find((x) => String(x.id) === id); if (l) change([...rows, blank(l)]); }} options={suggested.map((l) => ({ value: String(l.id), label: l.name_vi }))} />}</div>}
      </Panel>
      <SaveBar dirty={dirty} busy={busy} error={errors.form} label="Lưu danh sách" onReset={() => change(saved)} onSave={() => void save()} />
    </div>
  );
}

function useCopyAssets(room: RoomDetail) {
  const open = useForm();
  return async () => {
    const rooms = (await api.get<Room[]>("/rooms")).filter((r) => r.id !== room.id);
    open({
      title: `Chép tài sản của phòng ${room.room_number}`, description: "Phòng nhận được thêm những món còn thiếu, món đang có giữ nguyên. Ghi chú không chép theo.", action: "Chép", initial: { room_ids: [], update: false },
      done: (r: { rooms: number; added: number; updated: number }) => `Đã chép sang ${r.rooms} phòng: thêm ${r.added} món, sửa ${r.updated} món.`,
      fields: [{ name: "room_ids", label: "Phòng nhận", type: "custom", render: (v, set) => {
        const on: number[] = v.room_ids;
        return <fieldset><legend className="mb-2 flex w-full items-center justify-between text-sm font-medium">Phòng nhận<Button type="button" size="sm" variant="ghost" onClick={() => set({ room_ids: on.length === rooms.length ? [] : rooms.map((r) => r.id) })}>{on.length === rooms.length ? "Bỏ chọn" : "Chọn tất cả"}</Button></legend>
          <div className="grid grid-cols-3 gap-x-3 sm:grid-cols-4">{rooms.map((r) => <label key={r.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-muted"><Checkbox checked={on.includes(r.id)} onCheckedChange={(c) => set({ room_ids: c === true ? [...on, r.id] : on.filter((x) => x !== r.id) })} />{r.room_number}</label>)}</div></fieldset>;
      } },
      { name: "update", label: "Sửa cả món trùng tên", type: "checkbox", hint: "Số lượng, giá đền và tên tiếng Anh của món trùng tên đổi theo phòng này." }],
      submit: (v) => (v.room_ids.length ? api.post(`/rooms/${room.id}/assets/copy`, v) : Promise.reject(Object.assign(new Error("Hãy chọn phòng nhận."), { fields: { room_ids: "Hãy chọn phòng nhận." } }))),
    });
  };
}

/** Danh sách để xem, ở phần Tổng quan của phòng. */
export function RoomAssetsPanel({ room, onEdit }: { room: number; onEdit?: () => void }) {
  const { data } = useApi<RoomAssets>(`/rooms/${room}/assets`);
  if (!data || (!data.items.length && !onEdit)) return null;
  return (
    <Panel icon={IconListCheck} tone="teal" title={`Tài sản trong phòng (${data.items.length})`} flush action={onEdit && <Button size="sm" variant="outline" onClick={onEdit}>{data.items.length ? "Sửa" : "Lập danh sách"}</Button>}>
      {data.items.length ? <div className="mt-3 max-h-96 overflow-y-auto border-t"><DataTable rows={data.items} rowKey={(a) => a.id} empty="" columns={[
        { head: "Món", cell: (a) => <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-medium">{a.name}</span><AssetFlags a={a} />{a.note && <span className="w-full text-xs font-normal text-muted-foreground">{a.note}</span>}</span> },
        { head: "Số lượng", right: true, cell: (a) => num(a.quantity) }, { head: "Tình trạng", cell: (a) => assetCondition[a.condition].vi }, { head: "Giá đền 1 cái", right: true, cell: (a) => (a.price ? money(a.price) : "Chưa đặt") }]} /></div>
        : <Empty>Lập danh sách để in biên bản bàn giao và đối chiếu khi khách trả phòng.</Empty>}
    </Panel>
  );
}

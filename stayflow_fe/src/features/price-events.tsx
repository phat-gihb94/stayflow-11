import { IconArrowRight, IconCalendarEvent, IconCalendarStats, IconTrendingDown, IconTrendingUp } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { Values } from "@/components/fields";
import { Chips, Search } from "@/components/filters";
import { Badge, PagedTable, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, money, today } from "@/lib/format";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import type { EventPreview, List, PriceEvent, Room } from "@/types";

export const eventDays = (e: { from_date: string; to_date: string }) => (e.from_date === e.to_date ? date(e.from_date) : `${date(e.from_date)} – ${date(e.to_date)}`);
export const priceRange = (a: number, b: number) => (a === b ? money(a) : `${money(a)} – ${money(b)}`);
/** Mức tăng giảm của một sự kiện, ví dụ +30% hoặc −100.000 ₫. */
export function EventChange({ e }: { e: Pick<PriceEvent, "mode" | "value"> }) {
  const up = e.value > 0, Shape = up ? IconTrendingUp : IconTrendingDown;
  return <Badge tone={up ? "dirty" : "teal"}><Shape className="size-3.5" />{up ? "Tăng " : "Giảm "}{e.mode === "PERCENT" ? `${Math.abs(e.value)}%` : `${money(Math.abs(e.value))} mỗi đêm`}</Badge>;
}

const modes = [{ value: "PERCENT+", label: "Tăng theo %" }, { value: "AMOUNT+", label: "Tăng số tiền mỗi đêm" }, { value: "PERCENT-", label: "Giảm theo %" }, { value: "AMOUNT-", label: "Giảm số tiền mỗi đêm" }];
const input = (v: Values, id = 0) => {
  const mode = String(v.mode).slice(0, -1);
  return { id, name: String(v.name).trim(), from_date: v.from_date, to_date: v.to_date, mode, value: (Number(mode === "PERCENT" ? v.percent : v.amount) || 0) * (String(v.mode).endsWith("-") ? -1 : 1), room_ids: v.room_ids as number[] };
};

export function useEventForm() {
  const open = useForm();
  const rooms = useApi<Room[]>("/rooms").data ?? [];
  return (e?: PriceEvent, ids?: number[]) => open({
    title: e ? `Sửa giá ${e.name}` : "Thêm giá sự kiện", description: "Đặt phòng đã có vẫn giữ giá cũ. Giá mới chỉ dùng cho đặt phòng sau này.", wide: true, action: "Áp dụng", done: "Đã áp dụng giá sự kiện.",
    initial: { name: e?.name ?? "", from_date: e?.from_date ?? today(), to_date: e?.to_date ?? today(), mode: e ? `${e.mode}${e.value < 0 ? "-" : "+"}` : "PERCENT+", percent: e?.mode === "PERCENT" ? Math.abs(e.value) : "", amount: e?.mode === "AMOUNT" ? Math.abs(e.value) : "", room_ids: e?.room_ids ?? (ids?.length ? ids : rooms.map((r) => r.id)) },
    fields: [
      { name: "name", label: "Tên sự kiện", required: true, placeholder: "Tết Dương lịch, lễ hội pháo hoa" },
      { name: "from_date", label: "Từ đêm", type: "date", required: true, half: true }, { name: "to_date", label: "Đến hết đêm", type: "date", required: true, half: true },
      { name: "mode", label: "Cách tính", type: "select", half: true, options: modes },
      { name: "percent", label: "Mức (%)", type: "number", whole: true, min: "1", max: "500", required: true, half: true, show: (v) => String(v.mode).startsWith("PERCENT") },
      { name: "amount", label: "Số tiền mỗi đêm", type: "money", required: true, half: true, show: (v) => String(v.mode).startsWith("AMOUNT") },
      { name: "room_ids", label: "Phòng", type: "custom", render: (v, set) => <RoomPicker rooms={rooms} ids={v.room_ids} onChange={(room_ids) => set({ room_ids })} /> },
      { name: "preview", label: "Giá mới", type: "custom", render: (v) => <Preview v={v} id={e?.id} /> },
    ],
    submit: (v) => (e ? api.put(`/price-events/${e.id}`, input(v, e.id)) : api.post("/price-events", input(v))),
  });
}

function RoomPicker({ rooms, ids, onChange }: { rooms: Room[]; ids: number[]; onChange: (ids: number[]) => void }) {
  const all = ids.length === rooms.length;
  return (
    <fieldset><legend className="mb-2 flex w-full items-center justify-between text-sm font-medium">Áp dụng cho {ids.length} phòng<Button type="button" size="sm" variant="ghost" onClick={() => onChange(all ? [] : rooms.map((r) => r.id))}>{all ? "Bỏ chọn hết" : "Chọn hết"}</Button></legend>
      <div className="flex flex-wrap gap-2">{rooms.map((r) => <label key={r.id} className={cn("flex h-9 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm", ids.includes(r.id) && "border-primary bg-accent")}><Checkbox checked={ids.includes(r.id)} onCheckedChange={(c) => onChange(c ? [...ids, r.id] : ids.filter((x) => x !== r.id))} />{r.room_number}</label>)}</div></fieldset>
  );
}

/** Máy chủ tính thử giá mới của từng phòng, chưa lưu gì. */
function Preview({ v, id }: { v: Values; id?: number }) {
  const now = JSON.stringify({ ...input(v, id), name: "Xem trước" });
  const [body, setBody] = useState(now);
  useEffect(() => { const t = setTimeout(() => setBody(now), 350); return () => clearTimeout(t); }, [now]);
  const data = JSON.parse(body) as ReturnType<typeof input>;
  const ready = Boolean(data.value && data.room_ids.length && data.from_date && data.to_date);
  const query = useQuery({ queryKey: ["price-preview", body], queryFn: () => api.post<EventPreview>("/price-events/preview", data), enabled: ready, retry: false });
  if (!ready) return <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">Điền ngày, mức tăng giảm và chọn phòng để xem giá mới.</p>;
  if (query.isError) return <p role="alert" className="rounded-lg bg-[var(--st-dirty-bg)] px-4 py-3 text-sm">{query.error.message}</p>;
  if (!query.data) return <p className="rounded-lg bg-muted px-4 py-3 text-sm text-muted-foreground">Đang tính giá mới…</p>;
  const { nights, rooms } = query.data;
  const booked = rooms.reduce((a, r) => a + r.booked, 0), replaced = rooms.reduce((a, r) => a + r.replaced, 0);
  return (
    <section aria-label="Giá mới" className="overflow-hidden rounded-lg border text-sm">
      <h3 className="bg-muted px-4 py-2 font-medium">Giá mỗi đêm sau khi áp dụng, {nights} đêm</h3>
      <ul className="max-h-60 divide-y overflow-y-auto">{rooms.map((r) => <li key={r.room_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 tabular-nums"><b className="w-14">{r.room_number}</b><span className="text-muted-foreground">{priceRange(r.old_min, r.old_max)}</span><IconArrowRight aria-label="thành" className="size-4 text-muted-foreground" /><b>{priceRange(r.new_min, r.new_max)}</b></li>)}</ul>
      {(booked > 0 || replaced > 0) && <p className="border-t bg-[var(--st-dirty-bg)] px-4 py-2">{booked > 0 && `${booked} đêm đã có người đặt, giữ giá cũ. `}{replaced > 0 && `${replaced} đêm đang có giá đặt tay, sẽ được thay bằng giá này.`}</p>}
    </section>
  );
}

export function PriceEvents() {
  const f = useFilters("e_");
  const { can } = useAuth();
  const open = useForm();
  const edit = useEventForm();
  const status = f.get("status") || "UPCOMING";
  const rooms = useApi<Room[]>("/rooms").data ?? [];
  const query = useApi<List<PriceEvent>>("/price-events", { ...f.list, status });
  const names = (e: PriceEvent) => (e.room_ids.length >= rooms.length ? "Mọi phòng" : rooms.filter((r) => e.room_ids.includes(r.id)).map((r) => r.room_number).join(", "));
  return (
    <>
      <div className="flex flex-wrap gap-3"><Chips label="Thời gian" value={status} onChange={(v) => f.set({ status: v })} options={[{ value: "UPCOMING", label: "Đang và sắp tới", icon: IconCalendarEvent }, { value: "PAST", label: "Đã qua", icon: IconCalendarStats }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên sự kiện" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(e) => e.id} empty={status === "PAST" ? "Chưa có sự kiện nào đã qua." : "Chưa có sự kiện nào. Thêm Tết, lễ, hội chợ để giá phòng tự đổi trong những đêm đó."} columns={[
        { head: "Sự kiện", cell: (e) => <span className="font-medium">{e.name}</span> }, { head: "Các đêm", cell: (e) => <span className="tabular-nums">{eventDays(e)}</span> }, { head: "Giá", cell: (e) => <EventChange e={e} /> }, { head: "Phòng", cell: names },
        ...(can("rooms:update") ? [{ head: "", right: true, cell: (e: PriceEvent) => <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => open({ title: `Bỏ giá ${e.name}?`, description: `Các đêm ${eventDays(e)} trở lại giá thường và cuối tuần. Đặt phòng đã có không đổi giá.`, action: "Bỏ giá này", danger: true, done: "Đã bỏ giá sự kiện.", submit: () => api.del(`/price-events/${e.id}`) })}>Bỏ</Button>{status !== "PAST" && <Button size="sm" variant="outline" onClick={() => edit(e)}>Sửa</Button>}</span> }] : []),
      ]} /></Panel>
    </>
  );
}

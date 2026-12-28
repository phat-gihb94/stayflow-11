import { IconX } from "@tabler/icons-react";
import { MoneyInput } from "@/components/fields";
import { Dropdown } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/features/useApi";
import { money } from "@/lib/format";
import type { ExtraService } from "@/types";

export interface Fee { name: string; amount: number | ""; quantity: number | "" }

/** Dịch vụ dùng được cho một phòng: đang bật, và là dịch vụ chung hoặc có phòng này trong danh sách riêng. */
export const servicesOf = (list: ExtraService[], billing: ExtraService["billing"], room?: number) => list.filter((s) => s.is_active && s.billing === billing && (!s.room_ids.length || (room !== undefined && s.room_ids.includes(room))));
const feeOf = (s: ExtraService, people: number): Fee => ({ name: s.name_vi, amount: s.price, quantity: s.count_by === "PERSON" ? people : 1 });
export const defaultFees = (list: ExtraService[], room: number | undefined, people = 1) => servicesOf(list, "MONTHLY", room).filter((s) => s.auto_add).map((s) => feeOf(s, people));
export const feesBody = (fees: Fee[]) => fees.filter((f) => f.name.trim()).map((f) => ({ name: f.name.trim(), amount: f.amount || 0, quantity: f.quantity || 1 }));

/** Các khoản cộng vào mỗi phiếu tháng của một khách. */
export function FeeRows({ value, onChange, room, people = 1 }: { value: Fee[]; onChange: (f: Fee[]) => void; room?: number; people?: number }) {
  const services = servicesOf(useApi<ExtraService[]>("/services").data ?? [], "MONTHLY", room).filter((s) => !value.some((f) => f.name === s.name_vi));
  const set = (i: number, p: Partial<Fee>) => onChange(value.map((f, n) => (n === i ? { ...f, ...p } : f)));
  const total = value.reduce((a, f) => a + (Number(f.amount) || 0) * (Number(f.quantity) || 1), 0);
  return (
    <div className="space-y-3">
      {value.length > 0 && <ul className="space-y-3">{value.map((f, i) => (
        <li key={i} className="grid grid-cols-[1fr_4rem_auto] gap-2 rounded-lg border p-2.5">
          <Input aria-label="Tên phí" value={f.name} maxLength={100} placeholder="Tên phí" className="col-span-2" onChange={(e) => set(i, { name: e.target.value })} />
          <Button type="button" variant="ghost" size="icon" aria-label={`Bỏ ${f.name || "phí này"}`} onClick={() => onChange(value.filter((_, n) => n !== i))}><IconX /></Button>
          <MoneyInput aria-label={`Đơn giá ${f.name}`} value={f.amount} onChange={(x) => set(i, { amount: x })} />
          <Input aria-label={`Số lượng ${f.name}`} type="number" min={1} max={100} value={f.quantity} onChange={(e) => set(i, { quantity: e.target.value === "" ? "" : Number(e.target.value) })} />
        </li>))}</ul>}
      {value.length < 20 && <Dropdown aria-label="Thêm phí hằng tháng" value="" placeholder="Thêm phí hằng tháng" onChange={(id) => { const s = services.find((x) => String(x.id) === id); onChange([...value, s ? feeOf(s, people) : { name: "", amount: "", quantity: 1 }]); }} options={[...services.map((s) => ({ value: String(s.id), label: `${s.name_vi}, ${money(s.price)} / ${s.unit}` })), { value: "own", label: "Tự nhập khoản khác" }]} />}
      {value.length > 0 && <p className="flex justify-between text-sm"><span className="text-muted-foreground">Cộng vào mỗi phiếu tháng</span><b className="tabular-nums">{money(total)}</b></p>}
    </div>
  );
}

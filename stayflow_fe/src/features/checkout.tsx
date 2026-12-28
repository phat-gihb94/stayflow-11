import { useQueryClient } from "@tanstack/react-query";
import { IconPlus, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { toast } from "sonner";
import { FieldInput, type Values } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { CheckAssetsDialog, useBookingAssets } from "@/features/booking-assets";
import { setDoorCode } from "@/features/booking-actions";
import { money } from "@/lib/format";
import { api, type ApiError } from "@/services/api";
import type { BookingDetail, InvoiceItem, TaxMode } from "@/types";

interface Settlement { items: InvoiceItem[]; total: number; tax_mode: TaxMode; tax_total: number; old_debt: number; deposit_used: number; deposit_refund: number; rent_credit: { label: string; amount: number }[]; overpaid: number; rent_refund: number; remaining: number; assets_unchecked: boolean }

/** Trả phòng hai bước: nhập liệu, xem quyết toán (máy chủ tính thử), rồi mới xác nhận. */
export function CheckOutDialog({ b, onClose }: { b: BookingDetail; onClose: () => void }) {
  const long = b.type === "LONG_TERM";
  const held = b.money?.deposit_held ?? 0;
  const last = b.readings.at(-1);
  const [v, setV] = useState<Values>({ apply_deposit: held > 0, refund_deposit: true, refund_method: "TRANSFER", electric: "", water: "" });
  const [charges, setCharges] = useState<Values[]>([]);
  const [plan, setPlan] = useState<Settlement | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [door, setDoor] = useState<Values>({});
  const { can } = useAuth();
  const client = useQueryClient();
  const assets = useBookingAssets(b.id).data;
  const [checking, setChecking] = useState(false);
  const set = (p: Values) => { setV((x) => ({ ...x, ...p })); setPlan(null); };
  const send = async (dry_run: boolean) => {
    setBusy(true);
    setErrors({});
    try {
      const body = { ...(long && { electric: v.electric === "" ? undefined : v.electric, water: v.water === "" ? undefined : v.water, apply_deposit: v.apply_deposit, refund_deposit: v.refund_deposit, refund_method: v.refund_method }), charges: charges.filter((c) => c.description).map((c) => ({ type: "DAMAGE", quantity: 1, description: c.description, unit_price: c.unit_price || 0 })), dry_run, confirm: !dry_run };
      const r = await api.post<Settlement>(`/bookings/${b.id}/check-out`, body);
      if (dry_run) { setPlan(r); return; }
      toast.success(door.door_code || !can("rooms:door-code") ? "Đã trả phòng. Phòng chuyển sang chờ dọn." : "Đã trả phòng. Nhớ đổi mã cửa trước khi đón khách mới.");
      await setDoorCode(b.room_id, door.door_code);
      onClose();
      await client.invalidateQueries();
    } catch (e) {
      const x = e as ApiError;
      setErrors({ form: x.message, ...x.fields });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Trả phòng {b.room_number}</DialogTitle><DialogDescription>{b.guest_name}. Kiểm tra phòng xong rồi xem quyết toán trước khi xác nhận.</DialogDescription></DialogHeader>
        {checking && assets && <CheckAssetsDialog b={b} d={assets} onClose={() => { setChecking(false); setPlan(null); }} />}
        {assets && assets.items.length > 0 && <p className="flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3 text-sm"><span className="min-w-44 flex-1">{assets.unchecked ? <><b className="font-medium">Chưa kiểm tra tài sản.</b> Món hỏng hoặc mất tự thành tiền đền trong quyết toán.</> : "Đã kiểm tra tài sản trong phòng."}</span><Button size="sm" variant={assets.unchecked ? "default" : "outline"} onClick={() => setChecking(true)}>{assets.unchecked ? "Kiểm tra tài sản" : "Kiểm tra lại"}</Button></p>}
        <div className="grid grid-cols-2 gap-4">
          {long && <><FieldInput field={{ name: "electric", label: "Số điện cuối", type: "number", required: true, half: true, hint: last && `Lần trước ${last.electric}` }} values={v} set={set} error={errors.electric} /><FieldInput field={{ name: "water", label: "Số nước cuối", type: "number", required: true, half: true, hint: last && `Lần trước ${last.water}` }} values={v} set={set} error={errors.water} /></>}
          <div className="col-span-2 space-y-2">
            {charges.map((c, i) => { const change = (p: Values) => { setCharges(charges.map((x, n) => (n === i ? { ...x, ...p } : x))); setPlan(null); }; return <div key={i} className="grid grid-cols-[1fr_9rem_auto] items-end gap-2 [&>div]:col-span-1"><FieldInput field={{ name: "description", label: "Khoản phải trả thêm", required: true }} values={c} set={change} /><FieldInput field={{ name: "unit_price", label: "Số tiền", type: "money", required: true }} values={c} set={change} /><Button size="icon" variant="ghost" aria-label="Bỏ khoản này" onClick={() => { setCharges(charges.filter((_, n) => n !== i)); setPlan(null); }}><IconTrash /></Button></div>; })}
            <Button variant="outline" size="sm" onClick={() => { setCharges([...charges, {}]); setPlan(null); }}><IconPlus />Thêm khoản hư hỏng, phát sinh</Button>
          </div>
          {long && <>{held > 0 && <FieldInput field={{ name: "apply_deposit", label: `Trừ các khoản còn nợ vào tiền cọc (đang giữ ${money(held)})`, type: "checkbox" }} values={v} set={set} />}<FieldInput field={{ name: "refund_deposit", label: held > 0 ? "Hoàn ngay phần cọc còn lại và tiền phòng trả thừa" : "Hoàn ngay tiền phòng trả thừa, nếu có", type: "checkbox" }} values={v} set={set} />{v.refund_deposit && <FieldInput field={{ name: "refund_method", label: "Hoàn bằng", type: "select", options: [{ value: "TRANSFER", label: "Chuyển khoản" }, { value: "CASH", label: "Tiền mặt" }], half: true }} values={v} set={set} />}</>}
          {can("rooms:door-code") && <FieldInput field={{ name: "door_code", label: "Mã cửa mới", hint: "Đổi trên khóa trước, rồi ghi lại ở đây. Khách cũ còn nhớ mã thì vẫn vào được phòng." }} values={door} set={(p) => setDoor({ ...door, ...p })} />}
        </div>
        {plan && <div className="rounded-lg bg-muted p-4 text-sm"><ul className="space-y-1.5">{plan.items.map((i) => <Line key={i.id} label={i.description} value={i.amount} />)}{plan.tax_mode === "ADDED" && plan.tax_total !== 0 && <Line label="Thuế cộng thêm" value={plan.tax_total} />}{plan.old_debt > 0 && <Line label="Nợ từ hóa đơn trước" value={plan.old_debt} />}{plan.rent_credit.map((c) => <Line key={c.label} label={c.label} value={c.amount} />)}{plan.deposit_used > 0 && <Line label="Trừ vào tiền cọc" value={-plan.deposit_used} />}</ul>
          <p className="mt-3 flex justify-between border-t pt-3 font-semibold"><span>Khách còn phải trả</span><span className={plan.remaining ? "text-destructive" : ""}>{money(plan.remaining)}</span></p>{plan.deposit_refund > 0 && <p className="mt-1.5 flex justify-between font-semibold"><span>Hoàn cọc cho khách</span><span>{money(plan.deposit_refund)}</span></p>}
          {plan.rent_refund > 0 && <p className="mt-1.5 flex justify-between font-semibold"><span>Hoàn tiền phòng trả thừa</span><span>{money(plan.rent_refund)}</span></p>}
          {plan.overpaid > plan.rent_refund && <p className="mt-3">Khách đã trả thừa {money(plan.overpaid - plan.rent_refund)} tiền phòng. Nhớ hoàn lại ở hóa đơn.</p>}
          {plan.remaining > 0 && <p className="mt-3">Khách còn nợ. Nên thu tiền ở hóa đơn trước, hoặc xác nhận để ghi nợ lại.</p>}
          {plan.assets_unchecked && <p className="mt-3">Tài sản trong phòng chưa được kiểm tra. Bạn vẫn trả phòng được, nhật ký sẽ ghi lại điều này.</p>}</div>}
        {errors.form && <p role="alert" className="rounded-md bg-[var(--st-maintenance-bg)] p-3 text-sm text-destructive">{errors.form}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Đóng</Button>{plan ? <Button disabled={busy} onClick={() => void send(false)}>{plan.remaining > 0 ? "Trả phòng, ghi nợ" : "Xác nhận trả phòng"}</Button> : <Button disabled={busy} onClick={() => void send(true)}>Xem quyết toán</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
const Line = ({ label, value }: { label: string; value: number }) => <li className="flex justify-between gap-4"><span>{label}</span><span className="tabular-nums whitespace-nowrap">{money(value)}</span></li>;

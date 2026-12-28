import { IconPrinter, IconX } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { MoneyInput } from "@/components/fields";
import { Badge, Panel } from "@/components/page";
import { Popup } from "@/components/popup";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { dateTime, money, num } from "@/lib/format";
import { assetCondition, assetIssue } from "@/lib/labels";
import { api, type ApiError } from "@/services/api";
import type { BookingAsset, BookingAssets, BookingDetail } from "@/types";

export const useBookingAssets = (id: number | string | undefined) => useApi<BookingAssets>(`/bookings/${id}/assets`);
const left = (a: BookingAsset) => a.quantity - a.issues.reduce((n, i) => n + i.quantity, 0);

/** Tài sản bàn giao cho khách: đã kiểm tra chưa, món nào hỏng hoặc mất, in biên bản. */
export function BookingAssetsPanel({ b }: { b: BookingDetail }) {
  const { can } = useAuth();
  const open = useForm();
  const [checking, setChecking] = useState(false);
  const refresh = useAction("Đã lấy lại danh sách của phòng.");
  const { data: d } = useBookingAssets(b.id);
  if (!d || b.status === "CANCELLED" || b.status === "NO_SHOW") return null;
  const work = can("bookings:check-in-out"), staying = b.status === "CHECKED_IN";
  const issues = d.items.flatMap((a) => a.issues.map((i) => ({ ...i, asset: a })));
  const rooms = new Set(d.items.map((a) => a.room_id)).size;
  if (!d.items.length) {
    if (b.status === "CHECKED_OUT" || !(can("rooms:update") || (work && d.room_count > 0))) return null;
    return (
      <Panel title="Tài sản trong phòng" action={staying && work && d.room_count > 0 && <Button size="sm" variant="outline" disabled={refresh.isPending} onClick={() => refresh.mutate(() => api.post(`/bookings/${b.id}/assets/refresh`))}>Lấy danh sách của phòng</Button>}>
        <p className="mt-3 text-sm text-muted-foreground">{d.room_count > 0 ? "Lúc khách nhận phòng chưa có danh sách nên chưa có gì để đối chiếu." : <>Phòng {b.room_number} chưa có danh sách tài sản. <Link className="text-primary underline-offset-4 hover:underline" to={`/manage/rooms/${b.room_id}?tab=assets`}>Lập danh sách</Link> để in biên bản bàn giao và đối chiếu khi trả phòng.</>}</p>
      </Panel>);
  }
  return (
    <Panel title={`Tài sản trong phòng (${d.items.length})`} flush action={<div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" asChild><Link to={`/print/handover/${b.id}`} target="_blank"><IconPrinter />Biên bản bàn giao</Link></Button>
      {!d.draft && work && <Button size="sm" variant={d.unchecked ? "default" : "outline"} onClick={() => setChecking(true)}>Kiểm tra tài sản</Button>}</div>}>
      {checking && <CheckAssetsDialog b={b} d={d} onClose={() => setChecking(false)} />}
      <div className="mt-3 border-t px-4 py-3 text-sm md:px-5">
        {d.draft ? <p className="text-muted-foreground">Khách nhận phòng thì {d.items.length} món này được ghi vào biên bản. In trước được để hai bên cùng kiểm tra.</p>
          : <p className="flex flex-wrap items-center gap-x-2 gap-y-1">{d.checked_at ? <><Badge tone={d.unchecked ? "dirty" : "ready"}>{d.unchecked ? "Cần kiểm tra lại" : "Đã kiểm tra"}</Badge><span className="text-muted-foreground">Lần gần nhất {dateTime(d.checked_at)}{d.checked_by && `, ${d.checked_by}`}</span></> : <><Badge tone={staying ? "dirty" : "neutral"}>Chưa kiểm tra</Badge>{staying && <span className="text-muted-foreground">Đối chiếu trước khi khách trả phòng.</span>}</>}</p>}
      </div>
      {issues.length > 0 && <ul className="divide-y border-t text-sm">{issues.map((i) => (
        <li key={i.id} className="flex items-center gap-x-3 px-4 py-2.5 md:px-5">
          <span className="min-w-0 flex-1"><b className="font-medium">{i.asset.name}</b>, {assetIssue[i.kind].vi.toLowerCase()} {num(i.quantity)}{rooms > 1 && `, phòng ${i.asset.room_number}`}<span className="block text-xs text-muted-foreground">{[i.note, i.maintenance_status === "DONE" ? (i.kind === "LOST" ? "Đã mua bù" : "Đã sửa xong") : i.maintenance_status && (i.kind === "LOST" ? "Đang chờ mua bù" : "Đang chờ sửa")].filter(Boolean).join(". ")}</span></span>
          <span className="shrink-0 tabular-nums">{i.amount ? money(i.amount) : "Không bắt đền"}</span>
          {work && <Button size="icon-sm" variant="ghost" aria-label={`Bỏ ghi ${i.asset.name}`} onClick={() => open({ title: `Bỏ ghi ${i.asset.name}, ${assetIssue[i.kind].vi.toLowerCase()} ${i.quantity}?`, action: "Bỏ ghi", danger: true, done: "Đã bỏ.",
            description: [i.amount > 0 && (i.billed ? `Hóa đơn có thêm một dòng trừ lại ${money(i.amount)}.` : `Bỏ khoản bồi thường ${money(i.amount)} đang chờ.`), i.maintenance_status === "PENDING" && "Việc bảo trì đi kèm cũng bỏ theo."].filter(Boolean).join(" ") || "Dùng khi ghi nhầm.",
            submit: () => api.del(`/asset-issues/${i.id}`) })}><IconX /></Button>}
        </li>))}</ul>}
      <details className="border-t text-sm"><summary className="cursor-pointer px-4 py-3 font-medium outline-none hover:bg-muted focus-visible:bg-muted md:px-5">Xem {d.items.length} món đã {d.draft ? "ghi cho phòng" : "bàn giao"}</summary>
        <ul className="divide-y border-t">{d.items.map((a) => <li key={a.id} className="flex justify-between gap-4 px-4 py-2 md:px-5"><span className="min-w-0">{a.name}{a.quantity > 1 && ` × ${num(a.quantity)}`}{rooms > 1 && <span className="text-muted-foreground">, phòng {a.room_number}</span>}{a.note && <span className="block text-xs text-muted-foreground">{a.note}</span>}</span><span className="shrink-0 text-muted-foreground">{assetCondition[a.condition].vi}</span></li>)}</ul>
        {staying && work && <p className="border-t px-4 py-3 text-muted-foreground md:px-5">Vừa sửa danh sách của phòng? <Button size="sm" variant="outline" className="ml-1" disabled={refresh.isPending} onClick={() => refresh.mutate(() => api.post(`/bookings/${b.id}/assets/refresh`))}>Lấy lại danh sách</Button></p>}
      </details>
    </Panel>
  );
}

interface Found { key: number; asset: BookingAsset; kind: "DAMAGED" | "LOST"; quantity: number | ""; amount: number | ""; own: boolean; note: string }
let keys = 0;

/** Đối chiếu với bản bàn giao. Mặc định là đủ và tốt, chỉ ghi món hỏng hoặc mất. */
export function CheckAssetsDialog({ b, d, onClose }: { b: BookingDetail; d: BookingAssets; onClose: () => void }) {
  const [found, setFound] = useState<Found[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const rooms = [...new Set(d.items.map((a) => a.room_number))];
  const add = (asset: BookingAsset, kind: Found["kind"]) => setFound([...found, { key: ++keys, asset, kind, quantity: 1, amount: asset.price || "", own: false, note: "" }]);
  // Tiền tự theo số lượng cho tới khi người dùng tự sửa.
  const set = (key: number, p: Partial<Found>) => { setErrors({}); setFound(found.map((f) => { if (f.key !== key) return f; const n = { ...f, ...p }; return n.own ? n : { ...n, amount: n.asset.price * (Number(n.quantity) || 0) || "" }; })); };
  const total = found.reduce((n, f) => n + (Number(f.amount) || 0), 0);

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await api.post(`/bookings/${b.id}/assets/check`, { version: d.version, issues: found.map((f) => ({ id: f.asset.id, kind: f.kind, quantity: f.quantity || 0, amount: f.amount || 0, note: f.note })) });
      toast.success(found.length ? `Đã ghi ${found.length} món. Việc sửa hoặc mua bù nằm ở Bảo trì.` : "Đã ghi: đồ đạc đầy đủ.");
      onClose();
      await client.invalidateQueries();
    } catch (e) { const x = e as ApiError; setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }

  return (
    <Popup open wide flush onClose={onClose} title={`Kiểm tra tài sản, phòng ${rooms.join(" và ")}`} hint="Chỉ bấm vào món hỏng hoặc mất. Món không bấm được ghi là còn đủ."
      footer={<><p className="mr-auto self-center text-sm max-sm:basis-full" role={errors.form ? "alert" : "status"}>{errors.form ? <span className="text-destructive">{errors.form}</span> : total > 0 && <>Bồi thường <b className="whitespace-nowrap tabular-nums">{money(total)}</b></>}</p><Button variant="outline" onClick={onClose}>Đóng</Button><Button disabled={busy} onClick={() => void save()}>{found.length ? `Ghi ${found.length} món` : "Ghi: đủ, không hư hỏng"}</Button></>}>
      <ul className="divide-y text-sm">{d.items.map((a) => {
        const mine = found.filter((f) => f.asset.id === a.id), rest = left(a) - mine.reduce((n, f) => n + (Number(f.quantity) || 0), 0);
        return (
          <li key={a.id} className="px-5 py-2.5 md:px-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="min-w-36 flex-1"><b className="font-medium">{a.name}</b>{a.quantity > 1 && ` × ${num(a.quantity)}`}<span className="block text-xs text-muted-foreground">{[rooms.length > 1 && `Phòng ${a.room_number}`, `Khi giao: ${assetCondition[a.condition].vi.toLowerCase()}`, a.note, a.price ? `đền ${money(a.price)}` : "chưa đặt giá đền", ...a.issues.map((i) => `đã ghi ${assetIssue[i.kind].vi.toLowerCase()} ${i.quantity}`)].filter(Boolean).join(", ")}</span></span>
              {rest > 0 && <span className="flex gap-2">{(["DAMAGED", "LOST"] as const).map((k) => <Button key={k} size="sm" variant="outline" aria-label={`${a.name}: ${assetIssue[k].vi}`} disabled={mine.some((f) => f.kind === k)} onClick={() => add(a, k)}>{assetIssue[k].vi}</Button>)}</span>}
            </div>
            {mine.map((f) => { const label = `${a.name}, ${assetIssue[f.kind].vi.toLowerCase()}`, err = errors[`issues.${found.indexOf(f)}.quantity`]; return (
              <div key={f.key} className="mt-2 rounded-lg bg-[var(--st-maintenance-bg)] p-3">
                <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.25rem] items-end gap-2 sm:grid-cols-[4.5rem_9rem_minmax(0,1fr)_2.25rem]">
                  <label className="space-y-1 text-xs">{assetIssue[f.kind].vi}<Input aria-label={`${label}: số lượng`} aria-invalid={Boolean(err)} className="bg-card" type="number" min={1} max={left(a)} step={1} inputMode="numeric" value={f.quantity} onChange={(e) => set(f.key, { quantity: e.target.value === "" ? "" : Number(e.target.value) })} /></label>
                  <label className="space-y-1 text-xs">Khách đền<MoneyInput aria-label={`${label}: tiền đền`} className="bg-card" placeholder="Không bắt đền" value={f.amount} onChange={(amount) => set(f.key, { amount, own: true })} /></label>
                  <Button size="icon" variant="ghost" className="sm:order-last" aria-label={`Bỏ ${label}`} onClick={() => { setErrors({}); setFound(found.filter((x) => x.key !== f.key)); }}><IconX /></Button>
                  <Input aria-label={`${label}: ghi chú`} className="col-span-3 bg-card sm:col-span-1" placeholder="Ghi chú" maxLength={200} value={f.note} onChange={(e) => set(f.key, { note: e.target.value })} />
                </div>
                {err && <p role="alert" className="mt-1.5 text-destructive">{err}</p>}
              </div>); })}
          </li>); })}</ul>
      <p className="border-t px-5 py-3 text-xs text-muted-foreground md:px-6">Tiền đền đề nghị theo giá trong danh sách, sửa được để trừ hao mòn. {b.type === "LONG_TERM" && b.status === "CHECKED_IN" ? "Khoản này vào phiếu kế tiếp hoặc phiếu cuối." : "Khoản này cộng ngay vào hóa đơn."}</p>
    </Popup>
  );
}

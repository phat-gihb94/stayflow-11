import { DateInput, MonthInput } from "@/components/pickers";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Badge, Empty, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { ExportButton } from "@/features/export-button";
import { useApi } from "@/features/useApi";
import { MeterPhotoPick, uploadMeterPhotos, type MeterPhotos } from "@/features/meter-photos";
import { PriceWarnings } from "@/features/utility-bills";
import { addDays, date, money, month as monthName, nightsBetween, num, today } from "@/lib/format";
import { api, type ApiError } from "@/services/api";
import type { MonthlyRow, UtilityBills } from "@/types";

/** Gấp mấy lần mức dùng mỗi ngày của kỳ trước; 0 khi chưa có kỳ trước để so. */
const jump = (used: number, daily: number, since: string) => (daily > 0 ? used / Math.max(1, nightsBetween(since, today())) / daily : 0);

export default function MonthlyPage() {
  const [month, setMonth] = useState(today().slice(0, 7));
  const [due, setDue] = useState(addDays(today(), 5));
  const [input, setInput] = useState<Record<number, { electric: string; water: string }>>({});
  const [photos, setPhotos] = useState<Record<number, MeterPhotos>>({});
  const [warning, setWarning] = useState("");
  const [preview, setPreview] = useState<MonthlyRow[] | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const query = useApi<MonthlyRow[]>("/monthly", { month: `${month}-01` });
  const { can } = useAuth();
  const bills = useApi<UtilityBills>(can("expenses:view") ? "/utility-bills" : null);
  const client = useQueryClient();
  const forget = () => { setPreview(null); setWarning(""); };
  const set = (id: number, patch: object) => { setInput((x) => ({ ...x, [id]: { ...{ electric: "", water: "" }, ...x[id], ...patch } })); forget(); };
  const ready = (query.data ?? []).filter((r) => !r.billed && input[r.booking_id]?.electric && input[r.booking_id]?.water);
  async function send(dry_run: boolean) {
    setBusy(true);
    setErrors({});
    try {
      const rows = await api.post<MonthlyRow[]>("/monthly", { month: `${month}-01`, due_date: due, dry_run, confirm: warning !== "", readings: ready.map((r) => ({ booking_id: r.booking_id, electric: Number(input[r.booking_id].electric), water: Number(input[r.booking_id].water) })) });
      if (dry_run) setPreview(rows);
      else { for (const r of rows) await uploadMeterPhotos(r.reading_id, photos[r.booking_id], `Phòng ${r.room_number}`); forget(); setInput({}); setPhotos({}); toast.success(`Đã lập ${rows.length} phiếu tháng ${monthName(`${month}-01`)}.`); await client.invalidateQueries(); }
    } catch (e) { const x = e as ApiError; if (x.code === "CONFIRM") setWarning(x.message); else setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }
  return (
    <Page title="Chốt tháng" guide="monthly" actions={<ExportButton url="/monthly/export" params={{ month: `${month}-01` }} />}>
      <div className="flex flex-wrap items-end gap-4"><div className="grid gap-1.5"><Label htmlFor="m">Tháng</Label><MonthInput id="m" className="w-44" value={month} onChange={(m) => { setMonth(m); forget(); setInput({}); setPhotos({}); }} /></div><div className="grid gap-1.5"><Label htmlFor="d">Hạn thanh toán</Label><DateInput id="d" className="w-44" value={due} onChange={(d) => { setDue(d); forget(); }} /></div></div>
      <PriceWarnings bills={bills.data} onPrice={forget} />
      <Loaded query={query}>{(rows) => rows.length === 0 ? <Panel><Empty>Không có khách thuê theo tháng nào ở trong tháng này.</Empty></Panel> : (
        <Panel flush><ul className="divide-y">{rows.map((r) => {
          const p = preview?.find((x) => x.booking_id === r.booking_id);
          const error = errors[`booking_${r.booking_id}`];
          return (
            <li key={r.booking_id} className="p-4 md:px-5"><div className="grid items-start gap-3 md:grid-cols-[1.2fr_1fr_1fr_1fr]">
              <div><b className="mr-2">{r.room_number}</b>{r.guest_name}<span className="block text-xs text-muted-foreground">Chốt gần nhất {date(r.last_date)}</span></div>
              {r.billed ? <p className="md:col-span-3 md:text-right"><Badge tone="ready">Đã lập phiếu</Badge> <Link className="ml-2 font-medium text-primary underline underline-offset-4" to={`/manage/invoices/${r.invoice_id}`}>{money(r.total)}</Link></p> : <>
                {(["electric", "water"] as const).map((k) => { const m = k === "electric" ? "ELECTRIC" : "WATER"; const old = k === "electric" ? r.last_electric : r.last_water; const now = input[r.booking_id]?.[k] ?? ""; const used = Number(now) - old; const times = now ? jump(used, k === "electric" ? r.daily_electric : r.daily_water, r.last_date) : 0; return <div key={k} className="grid gap-1"><Label htmlFor={`${k}${r.booking_id}`} className="text-xs font-normal text-muted-foreground">{k === "electric" ? "Số điện" : "Số nước"}, cũ {num(old)}</Label><div className="flex items-start gap-1.5"><Input id={`${k}${r.booking_id}`} type="number" step="any" min={0} inputMode="decimal" value={now} aria-invalid={Boolean(now) && used < 0} onChange={(e) => set(r.booking_id, { [k]: e.target.value })} /><MeterPhotoPick meter={m} photo={photos[r.booking_id]?.[m]} onChange={(p) => setPhotos((x) => ({ ...x, [r.booking_id]: { ...x[r.booking_id], [m]: p } }))} /></div>{now && <span className={`text-xs ${used < 0 ? "text-destructive" : "text-muted-foreground"}`}>{used < 0 ? "Nhỏ hơn số cũ" : `Dùng ${num(Math.round(used * 100) / 100)} ${k === "electric" ? "kWh" : "m³"}`}</span>}{times > 1.5 && <span role="status" className="rounded-md bg-[var(--st-dirty-bg)] px-2 py-1 text-xs text-[var(--st-dirty)]">Mỗi ngày dùng gấp {num(Math.round(times * 10) / 10)} lần kỳ trước. Hãy xem lại số đồng hồ.</span>}</div>; })}
                <p className="text-right text-lg font-semibold tabular-nums">{p ? money(p.total) : ""}</p></>}
            </div>
            {p?.items && <ul className="mt-3 space-y-1 rounded-md bg-muted p-3 text-sm">{p.items.map((i) => <li key={i.id} className="flex justify-between gap-4"><span>{i.description}</span><span className="shrink-0 whitespace-nowrap tabular-nums">{money(i.amount)}</span></li>)}{p.tax_mode === "ADDED" && p.tax_total !== 0 && <li className="flex justify-between gap-4"><span>Thuế cộng thêm</span><span className="shrink-0 whitespace-nowrap tabular-nums">{money(p.tax_total)}</span></li>}</ul>}
            {error && <p className="mt-2 text-sm text-destructive">{error}</p>}</li>);
        })}</ul></Panel>)}</Loaded>
      {errors.form && <p role="alert" className="rounded-md bg-[var(--st-maintenance-bg)] p-3 text-sm text-destructive">{errors.form}</p>}
      {warning && <p role="alert" className="rounded-md bg-[var(--st-dirty-bg)] p-3 text-sm">{warning}</p>}
      {ready.length > 0 && <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6"><span className="mr-auto text-sm">{ready.length} phòng đã nhập đủ số{preview && <>, tổng <b>{money(preview.reduce((a, r) => a + r.total, 0))}</b></>}</span>{preview ? <Button disabled={busy} onClick={() => void send(false)}>{warning ? "Vẫn lập" : "Lập"} {preview.length} phiếu</Button> : <Button disabled={busy} onClick={() => void send(true)}>Xem trước</Button>}</div>}
    </Page>
  );
}

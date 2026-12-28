import {
  IconBed, IconBrush, IconBuilding, IconCalendarEvent, IconCalendarStats, IconCash, IconChartBar, IconChartPie, IconCheck, IconChecklist, IconChevronRight, IconDoorExit, IconFileCheck, IconFileInvoice, IconHourglass, IconHistory, IconId, IconInbox,
  IconLock, IconLogin2, IconPackage, IconPigMoney, IconSun, IconTool, IconTrendingUp, type Icon, IconReceiptTax, IconBolt,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Donut, ForecastChart, RevenueChart } from "@/components/charts";
import { StateLegend } from "@/components/building";
import { Chips } from "@/components/filters";
import { RangeFilter, presets, type Days } from "@/components/range";
import { AnalyticsView, HistoryView } from "@/features/analytics";
import { ExportButton } from "@/features/export-button";
import { useFilters } from "@/hooks/useFilters";
import { Badge, Empty, IconChip, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { roomPrice, useCatalog } from "@/features/catalog";
import { SharedNotes } from "@/features/shared-notes";
import { useApi } from "@/features/useApi";
import { date, nightsBetween, num, shortDate, shortMoney } from "@/lib/format";
import { assetWork, sharedArea, type Tone } from "@/lib/labels";
import type { Analytics, Dashboard } from "@/types";

function Stat({ label, value, note, to, icon, tone }: { label: string; value: ReactNode; note?: ReactNode; to: string; icon: Icon; tone: Tone }) {
  return (
    <Link to={to} className="rounded-xl border bg-card p-4 outline-none transition-colors hover:border-primary/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 md:p-5">
      <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><IconChip small icon={icon} tone={tone} />{label}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1"><b className="text-2xl font-semibold tracking-tight md:text-3xl">{value}</b></p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </Link>
  );
}

// Sửa danh sách này thì sửa cả jobs() trong dashboard_export.go, để file Excel khớp với màn hình.
function todos(d: Dashboard) {
  const late = d.upcoming.filter((b) => b.status === "CONFIRMED" && b.check_in < d.today);
  const out: { text: string; to: string; icon: Icon; urgent?: boolean }[] = [];
  if (d.overdue_stays) out.push({ text: `${d.overdue_stays} phòng có khách ở quá ngày trả`, icon: IconDoorExit, to: "/manage/building", urgent: true });
  if (d.undeclared) out.push({ text: `${d.undeclared} khách chưa khai báo lưu trú`, icon: IconId, to: "/manage/declarations", urgent: true });
  if (d.new_requests) out.push({ text: `${d.new_requests} yêu cầu đặt phòng mới từ trang giới thiệu`, icon: IconInbox, to: "/manage/requests", urgent: true });
  if (d.receivables?.overdue) out.push({ text: `${d.receivables.overdue} hóa đơn quá hạn chưa thu`, icon: IconFileInvoice, to: "/manage/invoices?status=OVERDUE", urgent: true });
  for (const b of late) out.push({ text: `${b.guest_name} (${b.room_number}) chưa tới, hẹn ngày ${date(b.check_in)}`, icon: IconCalendarEvent, to: `/manage/bookings/${b.id}`, urgent: true });
  for (const b of d.upcoming) if (b.type === "LONG_TERM" && b.status === "CHECKED_IN" && b.check_out >= d.today && nightsBetween(d.today, b.check_out) <= 30) out.push({ text: `${b.guest_name} (${b.room_number}): hợp đồng sắp hết hạn, ngày ${date(b.check_out)}`, icon: IconCalendarEvent, to: `/manage/bookings/${b.id}` });
  for (const p of d.permits ?? []) out.push({ text: `Nhắc ${p.full_name} (${p.room_number}): hạn tạm trú ${date(p.expiry)}`, icon: IconHourglass, to: "/manage/permits?status=REMIND", urgent: p.level === "LATE" || p.level === "URGENT" });
  for (const r of d.data_requests ?? []) out.push({ text: `Yêu cầu dữ liệu của ${r.person_name}: ${r.acked ? "làm xong" : "báo đã nhận"} trước ${date(r.step_due)}`, icon: IconFileCheck, to: "/manage/data-requests", urgent: r.late });
  if (d.price_notice) out.push({ text: d.price_notice, icon: IconBolt, to: "/manage/expenses?view=bills", urgent: true });
  if (d.tax_notice) out.push({ text: d.tax_notice, icon: IconReceiptTax, to: "/manage/reports", urgent: d.report?.tax.level === "OVER" });
  if (d.states.DIRTY) out.push({ text: `${d.states.DIRTY} phòng chờ dọn`, icon: IconBrush, to: "/manage/housekeeping" });
  for (const m of d.maintenance ?? []) if (m.issue_kind && !m.due_date) out.push({ text: `${m.room_number || sharedArea}: ${m.equipment}, ${assetWork[m.issue_kind]}`, icon: IconTool, to: "/manage/maintenance" }); else if (m.due_date && nightsBetween(d.today, m.due_date) <= 7) out.push({ text: `${m.room_number || sharedArea}: ${m.equipment}, hẹn ${date(m.due_date)}`, icon: IconTool, to: "/manage/maintenance", urgent: m.due_date < d.today });
  for (const p of d.low_stock ?? []) out.push({ text: `${p.name} chỉ còn ${p.stock} ${p.unit}`, icon: IconPackage, to: "/manage/inventory" });
  return out;
}

export default function DashboardPage() {
  const { can } = useAuth();
  const { get, set } = useFilters();
  const tab = can("reports:view") ? get("view") : "";
  const month = presets().find((p) => p.value === "month")!;
  const days = { from: get("from") || month.from, to: get("to") || month.to };
  const actions = tab ? <ExportButton url="/analytics/export" params={days} /> : <>{can("reports:view") && <ExportButton url="/dashboard/export" />}{can("bookings:create") && <Button asChild><Link to="/manage/bookings/new">Đặt phòng</Link></Button>}</>;
  return (
    <Page title="Tổng quan" guide="dashboard" actions={actions}>
      {can("reports:view") && <div className="flex flex-wrap items-center gap-3"><Chips label="Xem" value={tab} onChange={(view) => set({ view, search: "", status: "", method: "", limit: "" })} options={[{ value: "", label: "Hôm nay", icon: IconSun }, { value: "analytics", label: "Phân tích", icon: IconChartBar }, { value: "history", label: "Lịch sử thu chi", icon: IconHistory }]} />{tab && <RangeFilter value={days} onChange={(d) => set({ ...d })} />}</div>}
      {tab === "history" ? <HistoryView days={days} /> : tab ? <Period days={days} /> : <Today />}
    </Page>
  );
}

function Period({ days }: { days: Days }) {
  const query = useApi<Analytics>("/analytics", { ...days });
  return <Loaded query={query}>{(a) => <AnalyticsView data={a} />}</Loaded>;
}

function Today() {
  const query = useApi<Dashboard>("/dashboard");
  const { roomTag, legend } = useCatalog();
  return (
      <Loaded query={query}>{(d) => {
        const now = d.report?.months.at(-1);
        const before = d.report?.months.at(-2);
        const monthly = d.rooms.filter((r) => r.state === "OCCUPIED" && r.stay?.type === "LONG_TERM").length;
        const free = (state: string) => d.rooms.filter((r) => r.state === state && !r.reserved).length;
        const jobs = todos(d);
        const soon = d.upcoming.filter((b) => b.check_in >= d.today || b.check_out >= d.today).slice(0, 8);
        return (
          <>
            <div className="grid grid-cols-2 gap-3 *:first:col-span-2 md:gap-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none xl:*:first:col-span-1">
              <Stat icon={IconBed} tone="occupied" label="Đang có khách" value={`${d.states.OCCUPIED} / ${d.rooms.length}`} note={`${d.states.OCCUPIED - monthly} theo đêm, ${monthly} theo tháng`} to="/manage/building" />
              {now && <Stat icon={IconCash} tone="ready" label="Thu tháng này" value={shortMoney(now.revenue)} note={before && `Cả tháng trước ${shortMoney(before.revenue)}`} to="/manage?view=analytics" />}
              {now && <Stat icon={IconPigMoney} tone="teal" label="Lợi nhuận" value={shortMoney(now.profit)} note={`Đã chi ${shortMoney(now.expense)}`} to="/manage?view=analytics" />}
              {d.receivables && <Stat icon={IconFileInvoice} tone="maintenance" label="Còn phải thu" value={shortMoney(d.receivables.amount)} note={`${d.receivables.invoices} hóa đơn`} to="/manage/invoices?status=UNPAID" />}
              {d.deposit_held !== undefined && <Stat icon={IconLock} tone="violet" label="Cọc đang giữ" value={shortMoney(d.deposit_held)} note="Tiền của khách" to="/manage/bookings" />}
            </div>
            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
              {d.report ? <Panel icon={IconTrendingUp} tone="ready" title="Tiền thu 12 tháng"><RevenueChart months={d.report.months} /></Panel> : <Upcoming items={soon} today={d.today} />}
              <Panel icon={IconChecklist} tone="dirty" title={jobs.length ? `Cần làm (${jobs.length})` : "Cần làm"} flush>
                {jobs.length ? <ul className="max-h-80 divide-y overflow-y-auto border-t text-sm">{jobs.map((j) => <li key={j.text}><Link to={j.to} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted md:px-5"><IconChip small icon={j.icon} tone={j.urgent ? "maintenance" : "dirty"} />{j.urgent && <span className="sr-only">Gấp: </span>}<span className="min-w-0 flex-1">{j.text}</span><IconChevronRight className="size-4 text-muted-foreground" /></Link></li>)}</ul>
                  : <Empty><IconCheck className="mx-auto mb-2 text-[var(--st-ready)]" />Không có việc gì gấp.</Empty>}
              </Panel>
            </div>
            <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]"><Panel icon={IconBuilding} tone="occupied" title="Các phòng lúc này" action={<Button variant="ghost" size="sm" asChild><Link to="/manage/building">Mở sơ đồ<IconChevronRight /></Link></Button>}>
              <ul className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-4">{d.rooms.map((r) => {
                const s = roomTag(r), price = roomPrice(r), next = r.next_arrival;
                const line = r.stay?.guest_name || (r.reserved && next ? `Đến ${next.check_in === d.today ? "hôm nay" : shortDate(next.check_in)}` : s.label);
                return <li key={r.id}><Link to={`/manage/building?room=${r.id}`} title={[s.label, s.extra?.label, r.reserved && next?.guest_name].filter(Boolean).join(", ")} className="block rounded-lg px-2.5 py-2 outline-none hover:brightness-95 focus-visible:ring-[3px] focus-visible:ring-ring/50" style={{ background: `var(--st-${s.tone}-bg)` }}><span className="flex items-baseline justify-between gap-1 text-xs"><b className="text-sm">{r.room_number}</b>{price && <span className="whitespace-nowrap tabular-nums">{price.text}<span className="text-muted-foreground max-2xl:sr-only">{price.unit}</span></span>}</span><span className="block truncate text-xs font-medium" style={{ color: `var(--st-${s.tone})` }}>{line}</span></Link></li>;
              })}</ul>
              <StateLegend items={legend(d.rooms)} />
            </Panel>
            <SharedNotes /></div>
            <div className={d.report ? "grid gap-4 lg:grid-cols-2 xl:grid-cols-3" : ""}><Panel icon={IconChartPie} tone="teal" title="Tình trạng phòng"><Donut center={`${d.rooms.length} phòng`} format={num} items={[{ label: "Có khách", value: d.states.OCCUPIED, color: "var(--st-occupied)" }, { label: "Đã đặt trước", value: d.rooms.filter((r) => r.reserved).length, color: "var(--st-violet)" }, { label: "Trống, đã dọn", value: free("READY"), color: "var(--st-ready)" }, { label: "Chờ dọn", value: free("DIRTY"), color: "var(--st-dirty)" }, { label: "Đang khóa, sửa", value: d.states.MAINTENANCE, color: "var(--st-maintenance)" }]} /></Panel>
            {d.report && (
              <>
                {d.forecast && <Panel icon={IconCalendarStats} tone="occupied" title="Phòng đã đặt 30 ngày tới"><ForecastChart days={d.forecast} rooms={d.rooms.length} /></Panel>}
                <Upcoming items={soon} today={d.today} />
              </>
            )}</div>
          </>
        );
      }}</Loaded>
  );
}

function Upcoming({ items, today }: { items: Dashboard["upcoming"]; today: string }) {
  return (
    <Panel icon={IconCalendarEvent} tone="violet" title="Sắp đến và sắp đi" flush>
      {items.length ? <ul className="divide-y border-t text-sm">{items.map((b) => {
        const going = b.status === "CHECKED_IN";
        const on = going ? b.check_out : b.check_in;
        return <li key={b.id}><Link to={`/manage/bookings/${b.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted md:px-5"><b className="w-12 shrink-0">{b.room_number}</b><span className="min-w-0 flex-1 truncate">{b.guest_name}</span><Badge tone={going ? "neutral" : "occupied"}>{going ? <IconDoorExit className="size-3.5" /> : <IconLogin2 className="size-3.5" />}{going ? "Trả" : "Nhận"}</Badge><span className="w-16 text-right tabular-nums">{on === today ? "Hôm nay" : shortDate(on)}</span></Link></li>;
      })}</ul> : <Empty>Không có khách đến hay đi trong 7 ngày tới.</Empty>}
    </Panel>
  );
}

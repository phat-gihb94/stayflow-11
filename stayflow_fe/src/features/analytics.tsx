import {
  IconAlertTriangle, IconArrowBackUp, IconArrowDownLeft, IconArrowDownRight, IconArrowsExchange, IconArrowUpRight, IconBed, IconBuildingBank, IconCalendar, IconCalendarPlus, IconCalendarWeek, IconCalendarX, IconCash, IconChartBar,
  IconClock, IconCoins, IconCreditCard, IconDeviceMobile, IconDoor, IconFileInvoice, IconHourglass, IconLock, IconLogin2, IconMoon, IconPigMoney, IconReceipt, IconTable, IconTag, IconTrendingUp, IconUsers, IconWorld, type Icon,
} from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CashChart, CompareChart, Donut, HeatCalendar, OccupancyChart, RankBars, RevenueChart, WeekBars } from "@/components/charts";
import { Chips, Search } from "@/components/filters";
import { Badge, DataTable, IconChip, PagedTable, Panel } from "@/components/page";
import { Dropdown } from "@/components/pickers";
import type { Days } from "@/components/range";
import { Button } from "@/components/ui/button";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { country, date, money, month, num, shortMoney } from "@/lib/format";
import { method, options, type Tone } from "@/lib/labels";
import type { Analytics, Entries, Entry, Totals } from "@/types";

const items: Record<string, string> = { ROOM: "Tiền phòng", ELECTRIC: "Điện", WATER: "Nước", SERVICE: "Dịch vụ", EXTRA: "Hàng bán và phụ thu", DAMAGE: "Bồi thường", DISCOUNT: "Giảm giá" };

interface Kpi { key: keyof Totals; label: string; icon: Icon; tone: Tone; show: (n: number) => string; note?: (t: Totals) => string; worse?: boolean; points?: boolean; base?: keyof Totals }
const percent = (n: number) => `${num(n)}%`;
const main: Kpi[] = [
  { key: "revenue", label: "Tiền thực thu", icon: IconCash, tone: "ready", show: shortMoney },
  { key: "expense", label: "Tiền chi", icon: IconReceipt, tone: "maintenance", show: shortMoney, worse: true },
  { key: "profit", label: "Lợi nhuận", icon: IconPigMoney, tone: "teal", show: shortMoney },
  { key: "occupancy", label: "Công suất phòng", icon: IconBed, tone: "occupied", show: percent, points: true, base: "nights" },
];
const more: { title: string; items: Kpi[] }[] = [
  { title: "Giá bán", items: [
    { key: "night_price", label: "Giá trung bình một đêm", icon: IconTag, tone: "dirty", show: money, note: () => "Chỉ khách theo đêm" },
    { key: "per_available", label: "Thu trên mỗi đêm có thể bán", icon: IconCoins, tone: "dirty", show: money, note: () => "Tính cả đêm trống" },
    { key: "short_nights", label: "Đêm bán theo đêm", icon: IconMoon, tone: "dirty", show: num, note: (t) => `Theo tháng ${num(t.long_nights)} đêm` },
  ] },
  { title: "Đặt phòng", items: [
    { key: "made", label: "Đặt phòng mới", icon: IconCalendarPlus, tone: "occupied", show: num, note: (t) => `Hủy ${t.cancelled}, không đến ${t.no_show}` },
    { key: "cancel_rate", label: "Hủy và không đến", icon: IconCalendarX, tone: "occupied", show: percent, worse: true, points: true, base: "made" },
    { key: "lead_days", label: "Đặt trước trung bình", icon: IconHourglass, tone: "occupied", show: (n) => `${num(n)} ngày` },
  ] },
  { title: "Khách", items: [
    { key: "arrivals", label: "Lượt khách đến", icon: IconLogin2, tone: "violet", show: num },
    { key: "foreign_percent", label: "Khách nước ngoài", icon: IconWorld, tone: "violet", show: percent, points: true, base: "arrivals" },
    { key: "stay_nights", label: "Ở trung bình", icon: IconClock, tone: "violet", show: (n) => `${num(n)} đêm`, note: () => "Chỉ khách theo đêm" },
  ] },
];

/** So với kỳ trước: phần trăm thay đổi, riêng chỉ số vốn là phần trăm thì so bằng điểm. */
function Change({ kpi, now, before, none }: { kpi: Kpi; now: number; before: number; none: boolean }) {
  const diff = Math.round((kpi.points ? now - before : before ? ((now - before) / Math.abs(before)) * 100 : 0) * 10) / 10;
  if (none) return <span className="text-xs text-muted-foreground">Chưa có kỳ trước</span>;
  if (!diff) return <span className="text-xs text-muted-foreground">Bằng kỳ trước</span>;
  const good = diff > 0 !== !!kpi.worse, Icon = diff > 0 ? IconArrowUpRight : IconArrowDownRight;
  return <span title={`Kỳ trước: ${kpi.show(before)}`}><Badge tone={good ? "ready" : "maintenance"}><Icon className="size-3.5" aria-hidden /><span className="sr-only">{diff > 0 ? "Tăng" : "Giảm"}</span>{num(Math.abs(diff))}{kpi.points ? " điểm" : "%"}</Badge></span>;
}

export function AnalyticsView({ data: a }: { data: Analytics }) {
  const { source, expense } = useCatalog();
  const [view, setView] = useState("chart");
  const f = useFilters("t_");
  const points = a.series.map((p) => ({ ...p, month: p.date }));
  const change = (k: Kpi) => <Change kpi={k} now={a.now[k.key]} before={a.before[k.key]} none={!a.before[k.base ?? k.key]} />;
  const debt = [{ label: "Chưa tới hạn", value: a.debt.not_due }, { label: "Quá hạn tới 30 ngày", value: a.debt.late30 }, { label: "Quá hạn 31 tới 60 ngày", value: a.debt.late60 }, { label: "Quá hạn trên 60 ngày", value: a.debt.older }];
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">{main.map((k) => (
        <div key={k.key} className="min-w-0 rounded-xl border bg-card p-4 md:p-5"><dt className="flex items-center gap-2.5 text-sm text-muted-foreground"><IconChip small icon={k.icon} tone={k.tone} />{k.label}</dt><dd className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1"><b className="text-2xl font-semibold tracking-tight md:text-3xl">{k.show(a.now[k.key])}</b>{change(k)}</dd></div>))}</dl>
      <div className="grid gap-4 lg:grid-cols-3">{more.map((g) => (
        <Panel key={g.title} title={g.title}><dl className="-my-1 divide-y">{g.items.map((k) => <div key={k.key} className="flex items-center gap-3 py-2.5"><IconChip small icon={k.icon} tone={k.tone} /><dt className="min-w-0 flex-1 text-sm">{k.label}{k.note && <span className="block text-xs text-muted-foreground">{k.note(a.now)}</span>}</dt><dd className="text-right"><b className="block font-semibold tabular-nums">{k.show(a.now[k.key])}</b>{change(k)}</dd></div>)}</dl></Panel>))}</div>
      <div className="flex flex-wrap items-center gap-3"><Chips label="Cách xem" value={view} onChange={setView} options={[{ value: "chart", label: "Biểu đồ", icon: IconChartBar }, { value: "table", label: "Bảng số", icon: IconTable }]} /><p className="text-sm text-muted-foreground">So với {date(a.prev_from)} – {date(a.prev_to)}</p></div>
      {view === "chart" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel icon={IconTrendingUp} tone="ready" title="Tiền thu cộng dồn so với kỳ trước"><CompareChart points={points} step={a.step} /></Panel>
          <Panel icon={IconCalendar} tone="occupied" title="Lịch kín phòng"><HeatCalendar days={a.days} rooms={a.rooms_total} /></Panel>
          <Panel icon={IconUsers} tone="violet" title="Tiền thu theo loại khách"><RevenueChart months={points} step={a.step} /></Panel>
          <Panel icon={IconArrowsExchange} tone="teal" title="Thu và chi"><CashChart months={points} step={a.step} /></Panel>
          <Panel icon={IconBed} tone="occupied" title="Công suất phòng"><OccupancyChart months={points} step={a.step} /></Panel>
          <Panel icon={IconDeviceMobile} tone="occupied" title="Tiền thu theo kênh"><Donut center={shortMoney(a.now.revenue)} items={a.sources.map((r) => ({ label: source[r.source] ?? r.source, value: r.revenue }))} /></Panel>
          <Panel icon={IconCreditCard} tone="dirty" title="Khách trả bằng gì"><Donut center={shortMoney(a.now.revenue)} items={Object.entries(a.methods).map(([k, value]) => ({ label: method[k] ?? k, value }))} /></Panel>
          <Panel icon={IconCalendarWeek} tone="occupied" title="Công suất theo thứ"><WeekBars values={a.weekdays} /></Panel>
        </div>
      ) : (
        <Panel title={a.step === "day" ? "Theo ngày" : "Theo tháng"} flush><PagedTable query={{ data: { items: a.series.slice((f.page - 1) * f.limit, f.page * f.limit), total: a.series.length } }} filters={f} rowKey={(p) => p.date} empty="" columns={[{ head: a.step === "day" ? "Ngày" : "Tháng", cell: (p) => <b>{a.step === "day" ? date(p.date) : month(p.date)}</b> }, { head: "Thu theo đêm", right: true, cell: (p) => money(p.short_term) }, { head: "Thu theo tháng", right: true, cell: (p) => money(p.long_term) }, { head: "Tổng thu", right: true, cell: (p) => <b>{money(p.revenue)}</b> }, { head: "Thu kỳ trước", right: true, cell: (p) => money(p.previous) }, { head: "Chi", right: true, cell: (p) => money(p.expense) }, { head: "Đêm có khách", right: true, cell: (p) => p.nights }, { head: "Công suất", right: true, cell: (p) => percent(p.occupancy) }]} /></Panel>
      )}
      <div className="gap-4 lg:columns-2 [&>section]:mb-4 [&>section]:break-inside-avoid">
        <Panel icon={IconDeviceMobile} tone="occupied" title="Kênh đặt phòng" flush><DataTable rows={a.sources} rowKey={(r) => r.source} empty="Chưa có đặt phòng nào trong khoảng này." columns={[{ head: "Kênh", cell: (r) => source[r.source] ?? r.source }, { head: "Đặt mới", right: true, cell: (r) => r.made }, { head: "Hủy", right: true, cell: (r) => r.cancelled }, { head: "Tiền thu", right: true, cell: (r) => <b>{money(r.revenue)}</b> }]} /></Panel>
        <Panel icon={IconWorld} tone="violet" title="Khách đến theo quốc tịch"><RankBars items={a.origins.map((g) => ({ label: country(g.nationality), value: g.arrivals }))} format={(n) => `${num(n)} lượt`} /></Panel>
        <Panel icon={IconFileInvoice} tone="ready" title="Tiền lên hóa đơn theo khoản"><RankBars items={a.items.map((i) => ({ label: items[i.type] ?? i.type, value: i.amount }))} /></Panel>
        <Panel icon={IconDoor} tone="occupied" title="Từng phòng" flush><DataTable rows={a.rooms} rowKey={(r) => r.room_number} empty="Chưa có phòng." columns={[{ head: "Phòng", cell: (r) => <b>{r.room_number}</b> }, { head: "Đêm", right: true, cell: (r) => r.nights }, { head: "Công suất", right: true, cell: (r) => percent(r.occupancy) }, { head: "Tiền thu", right: true, cell: (r) => <b>{money(r.revenue)}</b> }]} /></Panel>
        <Panel icon={IconReceipt} tone="maintenance" title="Chi theo loại"><RankBars items={Object.entries(a.expenses).map(([k, value]) => ({ label: expense[k] ?? k, value }))} /></Panel>
        <Panel icon={IconAlertTriangle} tone="dirty" title="Khách còn nợ, tính tới lúc này" action={<Button variant="ghost" size="sm" asChild><Link to="/manage/invoices?status=OVERDUE">Xem hóa đơn</Link></Button>}><RankBars items={debt} /></Panel>
      </div>
    </>
  );
}

const kinds: Record<Entry["kind"], { label: string; tone: Tone; icon: Icon }> = {
  IN: { label: "Thu", tone: "ready", icon: IconArrowDownLeft }, REFUND: { label: "Hoàn tiền", tone: "dirty", icon: IconArrowBackUp }, FORFEITED: { label: "Giữ cọc", tone: "teal", icon: IconLock }, EXPENSE: { label: "Chi", tone: "maintenance", icon: IconArrowUpRight },
};
const methodIcon: Record<string, Icon> = { CASH: IconCash, TRANSFER: IconBuildingBank, CARD: IconCreditCard, OTA: IconDeviceMobile, DEPOSIT: IconLock };
const stay = (e: Entry) => (e.type === "LONG_TERM" ? "Thuê theo tháng" : "Ở theo đêm");

/** Mọi khoản tiền vào và ra, máy chủ lọc và chia trang. */
export function HistoryView({ days }: { days: Days }) {
  const { expense } = useCatalog();
  const f = useFilters();
  const query = useApi<Entries>("/analytics/entries", { ...f.list, ...days, status: f.get("status"), method: f.get("method") });
  const sum = query.data;
  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-3 md:gap-4">{([["Tiền vào", sum?.in, IconArrowDownLeft, "ready"], ["Tiền chi", sum?.out, IconArrowUpRight, "maintenance"], ["Còn lại", sum && sum.in - sum.out, IconPigMoney, "teal"]] as const).map(([k, v, icon, tone]) => <div key={k} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4"><IconChip icon={icon} tone={tone} /><div><dt className="text-sm text-muted-foreground">{k}</dt><dd className="text-lg font-semibold tabular-nums md:text-xl">{v === undefined ? "…" : money(v)}</dd></div></div>)}</dl>
      <div className="flex flex-wrap gap-3">
        <Chips label="Loại" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "IN", label: "Tiền vào", icon: IconArrowDownLeft }, { value: "OUT", label: "Tiền chi", icon: IconArrowUpRight }]} />
        <Search value={f.get("search")} onChange={f.search} placeholder="Số hóa đơn, phòng, nội dung chi" />
        <Dropdown aria-label="Cách trả" className="w-full sm:w-48" value={f.get("method")} onChange={(v) => f.set({ method: v })} options={[{ value: "", label: "Mọi cách trả" }, ...options(method, "DEPOSIT")]} />
      </div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(e) => `${e.kind}${e.id}`} empty="Không có khoản nào trong khoảng này." columns={[
        { head: "Loại", cell: (e) => { const k = kinds[e.kind]; return <Badge tone={k.tone}><k.icon className="size-3.5" />{k.label}</Badge>; } },
        { head: "Nội dung", cell: (e) => (e.kind === "EXPENSE" ? <span className="font-medium">{expense[e.category] ?? e.category}{e.text && <span className="block text-xs font-normal text-muted-foreground">{e.text}</span>}</span> : <Link className="font-medium underline-offset-4 hover:underline" to={`/manage/bookings/${e.booking_id}`}>{stay(e)}<span className="block text-xs font-normal text-muted-foreground">{e.number}</span></Link>) },
        { head: "Phòng", cell: (e) => <b>{e.room || "Cả tòa"}</b> },
        { head: "Cách trả", cell: (e) => { const Shape = methodIcon[e.method]; return e.method ? <span className="inline-flex items-center gap-1.5">{Shape && <Shape aria-hidden className="size-4 text-muted-foreground" />}{method[e.method]}</span> : "–"; } },
        { head: "Ngày", cell: (e) => <span className="tabular-nums">{date(e.date)}</span> },
        { head: "Số tiền", right: true, cell: (e) => <b className={e.amount < 0 ? "text-[var(--st-maintenance)]" : "text-[var(--st-ready)]"}>{e.amount > 0 && "+"}{money(e.amount)}</b> },
      ]} /></Panel>
    </>
  );
}

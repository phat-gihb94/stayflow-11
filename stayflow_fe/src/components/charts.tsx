import { Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { useState } from "react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { date, money, month, shortDate, shortMoney } from "@/lib/format";
import type { MonthRow } from "@/types";

/** Một điểm trên trục thời gian. month là ngày đầu tháng, hoặc một ngày khi step là "day". */
type Point = Pick<MonthRow, "month" | "short_term" | "long_term" | "revenue" | "expense" | "occupancy">;
export type Step = "month" | "day";

const tick = (step: Step) => (m: string) => (step === "day" ? shortDate(m) : `T${Number(m.slice(5, 7))}`);
const axis = { tickLine: false, axisLine: false, tickMargin: 8 } as const;

interface Series { key: string; label: string; color: string }
interface TipProps<P> { active?: boolean; payload?: readonly { payload?: P }[] }

function Tip<P extends { month: string } = Point>({ active, payload, series, format, total, step }: TipProps<P> & { step: Step; series: Series[]; format: (n: number) => string; total?: (r: P) => string }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="min-w-44 rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold">{step === "day" ? date(row.month) : `Tháng ${month(row.month)}`}</p>
      {series.map((s) => <p key={s.key} className="flex items-center gap-2 py-0.5"><span className="size-2 rounded-full" style={{ background: s.color }} /><span className="text-muted-foreground">{s.label}</span><b className="ml-auto tabular-nums">{format(Number(row[s.key as keyof P]))}</b></p>)}
      {total && <p className="mt-1 flex justify-between gap-4 border-t pt-1.5"><span className="text-muted-foreground">Tổng</span><b className="tabular-nums">{total(row)}</b></p>}
    </div>
  );
}

const Legend = ({ series }: { series: Series[] }) => <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">{series.map((s) => <li key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: s.color }} />{s.label}</li>)}</ul>;
const config = (s: Series[]): ChartConfig => Object.fromEntries(s.map((x) => [x.key, { label: x.label, color: x.color }]));

const revenueSeries: Series[] = [{ key: "long_term", label: "Theo tháng", color: "var(--chart-1)" }, { key: "short_term", label: "Theo đêm", color: "var(--chart-2)" }];
export function RevenueChart({ months, step = "month" }: { months: Point[]; step?: Step }) {
  return (
    <div className="space-y-3">
      <Legend series={revenueSeries} />
      <ChartContainer config={config(revenueSeries)} className="aspect-auto h-64 w-full">
        <BarChart data={months} margin={{ left: 0, right: 4, top: 4 }}>
          <CartesianGrid vertical={false} /><XAxis dataKey="month" tickFormatter={tick(step)} {...axis} /><YAxis tickFormatter={shortMoney} width={52} {...axis} />
          <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<Tip step={step} series={revenueSeries} format={money} total={(r) => money(r.revenue)} />} />
          <Bar dataKey="long_term" stackId="a" fill="var(--chart-1)" maxBarSize={28} stroke="var(--card)" strokeWidth={1} isAnimationActive={false} />
          <Bar dataKey="short_term" stackId="a" fill="var(--chart-2)" maxBarSize={28} radius={[4, 4, 0, 0]} stroke="var(--card)" strokeWidth={1} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}

const cashSeries: Series[] = [{ key: "revenue", label: "Thu", color: "var(--chart-1)" }, { key: "expense", label: "Chi", color: "var(--chart-4)" }];
export function CashChart({ months, step = "month" }: { months: Point[]; step?: Step }) {
  return (
    <div className="space-y-3">
      <Legend series={cashSeries} />
      <ChartContainer config={config(cashSeries)} className="aspect-auto h-64 w-full">
        <BarChart data={months} margin={{ left: 0, right: 4, top: 4 }} barGap={2}>
          <CartesianGrid vertical={false} /><XAxis dataKey="month" tickFormatter={tick(step)} {...axis} /><YAxis tickFormatter={shortMoney} width={52} {...axis} />
          <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<Tip step={step} series={cashSeries} format={money} />} />
          {cashSeries.map((s) => <Bar key={s.key} dataKey={s.key} fill={s.color} maxBarSize={16} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
        </BarChart>
      </ChartContainer>
    </div>
  );
}

const occupancy: Series[] = [{ key: "occupancy", label: "Công suất", color: "var(--chart-3)" }];
export function OccupancyChart({ months, step = "month" }: { months: Point[]; step?: Step }) {
  return (
    <ChartContainer config={config(occupancy)} className="aspect-auto h-52 w-full">
      <LineChart data={months} margin={{ left: 0, right: 12, top: 8 }}>
        <CartesianGrid vertical={false} /><XAxis dataKey="month" tickFormatter={tick(step)} {...axis} /><YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} width={52} {...axis} />
        <ChartTooltip content={<Tip step={step} series={occupancy} format={(n) => `${n}%`} />} />
        <Line dataKey="occupancy" type="linear" stroke="var(--chart-3)" strokeWidth={2} dot={false} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </ChartContainer>
  );
}

/** Thanh ngang so độ lớn, số ghi thẳng bên cạnh nên không cần trục. */
export function RankBars({ items, format = money }: { items: { label: string; value: number }[]; format?: (n: number) => string }) {
  const rows = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const max = rows[0]?.value ?? 1;
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">Chưa có số liệu trong khoảng này.</p>;
  return <ul className="space-y-3 text-sm">{rows.map((r) => <li key={r.label}><div className="mb-1 flex justify-between gap-3"><span>{r.label}</span><b className="font-medium tabular-nums">{format(r.value)}</b></div><div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-chart-1" style={{ width: `${Math.max((r.value / max) * 100, 1)}%` }} /></div></li>)}</ul>;
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** Công suất theo thứ, bắt đầu từ thứ Hai. Số ghi thẳng trên cột nên không cần trục. */
export function WeekBars({ values }: { values: number[] }) {
  const names = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  return <ul className="flex h-52 items-stretch gap-2 text-center text-xs">{WEEK.map((d) => <li key={d} className="flex min-w-0 flex-1 flex-col gap-1.5"><div className="flex min-h-0 flex-1 flex-col justify-end gap-1"><b className="font-medium tabular-nums">{Math.round(values[d])}%</b><div className="mx-auto w-full max-w-9 rounded-t bg-chart-3" style={{ height: `${Math.max(values[d] * 0.85, 1)}%` }} /></div><span className="border-t pt-1.5 text-muted-foreground">{names[d]}</span></li>)}</ul>;
}

/** Tiền thu cộng dồn từ đầu khoảng ngày, đặt cạnh kỳ trước: nhìn khoảng cách hai đường là biết đang hơn hay kém. */
export function CompareChart({ points, step }: { points: { month: string; revenue: number; previous: number }[]; step: Step }) {
  const rows = points.map((p, i) => ({ month: p.month, now: points.slice(0, i + 1).reduce((a, x) => a + x.revenue, 0), before: points.slice(0, i + 1).reduce((a, x) => a + x.previous, 0) }));
  const series: Series[] = [{ key: "now", label: "Kỳ này", color: "var(--chart-1)" }, { key: "before", label: "Kỳ trước", color: "var(--muted-foreground)" }];
  return (
    <div className="space-y-3">
      <Legend series={series} />
      <ChartContainer config={config(series)} className="aspect-auto h-64 w-full">
        <LineChart data={rows} margin={{ left: 0, right: 12, top: 8 }}>
          <CartesianGrid vertical={false} /><XAxis dataKey="month" tickFormatter={tick(step)} {...axis} /><YAxis tickFormatter={shortMoney} width={52} {...axis} />
          <ChartTooltip content={<Tip step={step} series={series} format={money} />} />
          <Line dataKey="before" type="linear" stroke="var(--muted-foreground)" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
          <Line dataKey="now" type="linear" stroke="var(--chart-1)" strokeWidth={2} dot={rows.length === 1} activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ChartContainer>
    </div>
  );
}

/** Số phòng đã có người đặt từng đêm sắp tới. Trục dọc cao đúng bằng số phòng, phần trống phía trên là phòng còn bán được. */
export function ForecastChart({ days, rooms }: { days: { date: string; short_term: number; long_term: number }[]; rooms: number }) {
  const count = (n: number) => `${n} phòng`;
  return (
    <div className="space-y-3">
      <Legend series={revenueSeries} />
      <ChartContainer config={config(revenueSeries)} className="aspect-auto h-52 w-full">
        <BarChart data={days.map((d) => ({ ...d, month: d.date }))} margin={{ left: 0, right: 4, top: 4 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} /><XAxis dataKey="month" tickFormatter={tick("day")} minTickGap={24} {...axis} /><YAxis domain={[0, rooms]} ticks={[0, Math.round(rooms / 2), rooms]} width={28} {...axis} />
          <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<Tip step="day" series={revenueSeries} format={count} total={(r) => `${r.long_term + r.short_term} / ${rooms}`} />} />
          <Bar dataKey="long_term" stackId="a" fill="var(--chart-1)" maxBarSize={24} stroke="var(--card)" strokeWidth={1} isAnimationActive={false} />
          <Bar dataKey="short_term" stackId="a" fill="var(--chart-2)" maxBarSize={24} radius={[4, 4, 0, 0]} stroke="var(--card)" strokeWidth={1} isAnimationActive={false} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}

export interface Slice { label: string; value: number; color?: string }
const slots = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"];
/** Tỷ trọng của một tổng. Quá bốn phần thì gộp phần nhỏ thành "Khác". Số ghi ngay cạnh nên không phải đoán theo màu. */
export function Donut({ items, center, format = money }: { items: Slice[]; center: string; format?: (n: number) => string }) {
  const sorted = items.some((i) => i.color) ? items.filter((i) => i.value > 0) : items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const rest = sorted.slice(4);
  const rows = (items.some((i) => i.color) || sorted.length <= 4 ? sorted : [...sorted.slice(0, 4), { label: "Khác", value: rest.reduce((a, x) => a + x.value, 0), color: "var(--muted-foreground)" }]).map((r, i) => ({ ...r, fill: r.color ?? slots[i] }));
  const total = rows.reduce((a, r) => a + r.value, 0);
  if (!total) return <p className="py-6 text-center text-sm text-muted-foreground">Chưa có số liệu trong khoảng này.</p>;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="relative mx-auto size-40 shrink-0" aria-hidden>
        <ChartContainer config={{}} className="aspect-square size-40"><PieChart><Pie data={rows} dataKey="value" nameKey="label" innerRadius={54} outerRadius={78} startAngle={90} endAngle={-270} stroke="var(--card)" strokeWidth={2} isAnimationActive={false} /></PieChart></ChartContainer>
        <b className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg tabular-nums">{center}</b>
      </div>
      <ul className="min-w-44 flex-1 space-y-2.5 text-sm">{rows.map((r) => <li key={r.label} className="flex items-center gap-2.5"><span className="size-2.5 shrink-0 rounded-full" style={{ background: r.fill }} /><span className="min-w-0 flex-1 truncate">{r.label}</span><span className="text-right tabular-nums"><b className="font-medium">{format(r.value)}</b><span className="ml-2 inline-block w-10 text-muted-foreground">{Math.round((r.value / total) * 100)}%</span></span></li>)}</ul>
    </div>
  );
}

/** Lịch kín phòng: mỗi ô một đêm, càng đậm càng nhiều phòng có khách. */
export function HeatCalendar({ days, rooms }: { days: { date: string; rooms: number }[]; rooms: number }) {
  const [at, setAt] = useState<number | null>(null);
  if (!days.length || !rooms) return <p className="py-6 text-center text-sm text-muted-foreground">Chưa có đêm nào trong khoảng này.</p>;
  const shade = (n: number) => (n ? `color-mix(in oklab, var(--chart-3) ${Math.round(18 + (n / rooms) * 82)}%, var(--card))` : "var(--muted)");
  const blank = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7; // tuần bắt đầu từ thứ Hai
  const long = days.length > 62;
  const now = at === null ? null : days[at];
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto pb-1" onMouseLeave={() => setAt(null)}>
        <div role="img" aria-label={`Số phòng có khách từng đêm, từ ${date(days[0].date)} đến ${date(days[days.length - 1].date)}. Số chi tiết xem ở Bảng số.`} className={long ? "grid w-max grid-flow-col grid-rows-7 gap-[3px]" : "grid grid-cols-7 gap-1"}>
          {!long && ["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => <span key={d} className="text-center text-xs text-muted-foreground">{d}</span>)}
          {Array.from({ length: blank }, (_, i) => <span key={`b${i}`} className={long ? "size-3.5" : ""} />)}
          {days.map((d, i) => <span key={d.date} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} className={long ? "size-3.5 rounded-[3px] hover:ring-2 hover:ring-foreground/50" : "flex h-8 items-center justify-center rounded-md text-xs tabular-nums hover:ring-2 hover:ring-foreground/50"} style={{ background: shade(d.rooms), color: d.rooms / rooms > 0.8 ? "#fff" : undefined }}>{!long && Number(d.date.slice(8))}</span>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground"><span className="tabular-nums">{now ? <><b className="text-foreground">{date(now.date)}</b>: {now.rooms} / {rooms} phòng có khách</> : "Chỉ vào một ô để xem số phòng"}</span><span className="flex items-center gap-1">Trống{[0, 0.25, 0.5, 0.75, 1].map((x) => <span key={x} className="size-3 rounded-[3px]" style={{ background: shade(x * rooms) }} />)}Kín</span></div>
    </div>
  );
}

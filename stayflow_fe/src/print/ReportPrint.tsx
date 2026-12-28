import { useSearchParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { addMonths, date, money, month, num, shortMoney, today } from "@/lib/format";
import { Heading, Letterhead, PrintPage, Printed, Signatures, Table, Title } from "@/print/kit";
import { Range } from "@/print/RegisterPrint";
import type { MonthRow, Report } from "@/types";

// Màu đậm nhạt khác hẳn nhau để in đen trắng vẫn phân biệt được.
const DARK = "#17483a", LIGHT = "#e0a63a", RED = "#b9533b";
interface Bar { key: "long_term" | "short_term" | "revenue" | "expense"; label: string; color: string }

function step(max: number) {
  const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw || 1));
  return p * ([1, 2, 2.5, 5, 10].find((x) => x * p >= raw) ?? 10);
}
/** Biểu đồ cột SVG tĩnh: chồng hoặc đứng cạnh nhau. Không dùng recharts vì nó đo bề rộng màn hình, in ra dễ lệch. */
function Bars({ title, months, bars, stacked }: { title: string; months: MonthRow[]; bars: Bar[]; stacked?: boolean }) {
  const W = 340, H = 170, L = 40, B = 18, T = 6, plot = H - B - T, slot = (W - L) / months.length;
  const top = Math.max(1, ...months.map((m) => (stacked ? bars.reduce((a, b) => a + m[b.key], 0) : Math.max(...bars.map((b) => m[b.key])))));
  const s = step(top), max = Math.ceil(top / s) * s, y = (v: number) => T + plot - (v / max) * plot;
  const w = Math.min(stacked ? 20 : 11, (slot * 0.68) / (stacked ? 1 : bars.length)), skip = Math.ceil(months.length / 12);
  return (
    <figure className="keep min-w-0">
      <figcaption className="mb-1 flex flex-wrap justify-between gap-x-3 text-xs"><b>{title}</b><span className="flex gap-3">{bars.map((b) => <span key={b.key} className="flex items-center gap-1"><i className="size-2.5" style={{ background: b.color }} />{b.label}</span>)}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title} fontSize="9" fill="#55645e">
        {Array.from({ length: Math.round(max / s) + 1 }, (_, i) => <g key={i}><line x1={L} x2={W} y1={y(i * s)} y2={y(i * s)} stroke={i ? "#dfe5e2" : "#14201c"} strokeWidth={i ? 0.6 : 0.9} /><text x={L - 4} y={y(i * s) + 3} textAnchor="end">{shortMoney(i * s)}</text></g>)}
        {months.map((m, i) => {
          const x = L + slot * i + slot / 2;
          let base = 0;
          return <g key={m.month}>{bars.map((b, n) => { const v = Math.max(m[b.key], 0), from = stacked ? base : 0; base += v; return <rect key={b.key} x={stacked ? x - w / 2 : x + (n - bars.length / 2) * w} y={y(from + v)} width={w - (stacked ? 0 : 0.8)} height={(v / max) * plot} fill={b.color} />; })}
            {i % skip === 0 && <text x={x} y={H - 5} textAnchor="middle">{months.length > 12 || slot > 34 ? month(m.month).replace("/20", "/") : `T${Number(m.month.slice(5, 7))}`}</text>}</g>;
        })}
      </svg>
    </figure>
  );
}

function Rank({ title, items }: { title: string; items: [string, number][] }) {
  const list = items.filter(([, v]) => v).sort((a, b) => b[1] - a[1]), max = Math.max(1, ...list.map(([, v]) => v)), sum = list.reduce((a, [, v]) => a + v, 0);
  return <section className="keep min-w-0"><Heading vi={title} /><Table dense cols={[{ vi: "Loại" }, { vi: "Tỷ trọng", w: "30%" }, { vi: "Số tiền", right: true, w: "32%" }]} foot={["Cộng", "", money(sum)]}
    rows={list.map(([k, v]) => [k, <span className="flex items-center gap-1.5"><i className="h-2 bg-[#17483a]" style={{ width: `${(v / max) * 55}%` }} /><span className="tabular-nums">{num(Math.round((v / sum) * 1000) / 10)}%</span></span>, money(v)])} /></section>;
}

export default function ReportPrint() {
  const [q] = useSearchParams();
  const from = (q.get("from") ?? addMonths(today(), -11)).slice(0, 7), to = (q.get("to") ?? today()).slice(0, 7);
  const query = useApi<Report>("/reports", { from: `${from}-01`, to: `${to}-01` });
  const { expense, source } = useCatalog();
  const neg = (n: number) => <span className={n < 0 ? "text-[#b23b2a]" : ""}>{money(n)}</span>;
  return (
    <PrintPage title={`Báo cáo thu chi ${month(from)} – ${month(to)}`} foot="Báo cáo thu chi" back="/manage/reports" tools={<Range type="month" from={from} to={to} />}>
      <Loaded query={query}>{(r) => <>
        <Letterhead meta={[["Từ ngày", date(r.from)], ["Đến ngày", date(r.to)]]} />
        <Title vi="Báo cáo thu chi" sub={from === to ? `Tháng ${month(from)}` : `Từ tháng ${month(from)} đến tháng ${month(to)}`} />
        <dl className="keep mt-4 grid grid-cols-2 border border-[#17483a] @lg:grid-cols-4">{([["Tổng thu", money(r.total.revenue)], ["Tổng chi", money(r.total.expense)], ["Lợi nhuận", neg(r.total.profit)], ["Công suất phòng", `${num(r.total.occupancy)}%`]] as const).map(([k, v]) => <div key={k} className="border-[#d6deda] px-3 py-2 not-last:border-r"><dt className="text-[11px] text-[#55645e]">{k}</dt><dd className="mt-0.5 text-[16px] font-bold whitespace-nowrap tabular-nums">{v}</dd></div>)}</dl>
        <div className="mt-4 grid gap-5 @lg:grid-cols-2">
          <Bars title="Tiền thu theo loại khách" months={r.months} stacked bars={[{ key: "long_term", label: "Theo tháng", color: DARK }, { key: "short_term", label: "Theo đêm", color: LIGHT }]} />
          <Bars title="Thu và chi" months={r.months} bars={[{ key: "revenue", label: "Thu", color: DARK }, { key: "expense", label: "Chi", color: RED }]} />
        </div>
        <Heading vi="Theo tháng" />
        <Table dense minWidth="560px" cols={[{ vi: "Tháng", w: "11%" }, ...["Thu theo đêm", "Thu theo tháng", "Tổng thu", "Chi", "Lợi nhuận"].map((vi) => ({ vi, right: true })), { vi: "Công suất", right: true, w: "11%" }]}
          rows={r.months.map((m) => [<b>{month(m.month)}</b>, money(m.short_term), money(m.long_term), <b>{money(m.revenue)}</b>, money(m.expense), <b>{neg(m.profit)}</b>, `${num(m.occupancy)}%`])}
          foot={["Tổng", money(r.total.short_term), money(r.total.long_term), money(r.total.revenue), money(r.total.expense), neg(r.total.profit), `${num(r.total.occupancy)}%`]} />
        <div className="grid gap-x-6 @lg:grid-cols-2"><Rank title="Chi theo loại" items={Object.entries(r.total.expenses).map(([k, v]) => [expense[k] ?? k, v])} /><Rank title="Thu theo kênh" items={Object.entries(r.sources).map(([k, v]) => [source[k] ?? k, v])} /></div>
        <section className="keep"><Heading vi="Theo phòng" />
          <Table dense cols={[{ vi: "Phòng", w: "14%" }, { vi: "Loại phòng" }, { vi: "Số đêm có khách", right: true, w: "20%" }, { vi: "Công suất", right: true, w: "16%" }, { vi: "Tiền thu", right: true, w: "22%" }]} rows={r.rooms.map((x) => [<b>{x.room_number}</b>, x.room_type, num(x.nights), `${num(x.occupancy)}%`, money(x.revenue)])} foot={["Cộng", "", num(r.rooms.reduce((a, x) => a + x.nights, 0)), `${num(r.total.occupancy)}%`, money(r.rooms.reduce((a, x) => a + x.revenue, 0))]} /></section>
        <div className="keep mt-4 text-xs"><p>Đến hôm nay: khách còn nợ <b>{money(r.receivable)}</b>, đang giữ tiền cọc <b>{money(r.deposit_held)}</b>.</p><p className="mt-1 text-[#55645e]">Doanh thu là tiền thực thu, tính theo ngày thu. Tiền cọc đang giữ chưa tính vào doanh thu.</p></div>
        <Signatures day gap="18mm" people={[["Người lập", ""], ["Chủ nhà", ""]]} />
        <Printed />
      </>}</Loaded>
    </PrintPage>
  );
}

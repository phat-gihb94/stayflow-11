import { MonthInput } from "@/components/pickers";
import { IconFileSpreadsheet, IconPrinter } from "@tabler/icons-react";
import { useState } from "react";
import { CashChart, OccupancyChart, RankBars, RevenueChart } from "@/components/charts";
import { DataTable, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useCatalog } from "@/features/catalog";
import { useAction, useApi } from "@/features/useApi";
import { addMonths, money, month, num, shortMoney, today } from "@/lib/format";
import type { MonthRow, Report } from "@/types";
import { api } from "@/services/api";

export default function ReportsPage() {
  const [from, setFrom] = useState(addMonths(today(), -11).slice(0, 7));
  const [to, setTo] = useState(today().slice(0, 7));
  const range = { from: `${from}-01`, to: `${to}-01` };
  const query = useApi<Report>("/reports", range);
  const download = useAction();
  const { expense, source } = useCatalog();
  return (
    <Page title="Báo cáo" guide="reports" actions={<><Button variant="outline" asChild><a href={`/print/report?from=${range.from}&to=${range.to}`} target="_blank" rel="noreferrer"><IconPrinter />In</a></Button><Button disabled={download.isPending} onClick={() => download.mutate(() => api.download("/reports/export", range))}><IconFileSpreadsheet />Xuất Excel</Button></>}>
      <div className="flex items-center gap-2 text-sm"><MonthInput aria-label="Từ tháng" className="w-40" value={from} onChange={setFrom} />đến<MonthInput aria-label="Đến tháng" className="w-40" value={to} min={from} onChange={setTo} /></div>
      <Loaded query={query}>{(r) => { const total: MonthRow = { ...r.total, month: "" }; return <>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">{([["Tổng thu", shortMoney(r.total.revenue)], ["Tổng chi", shortMoney(r.total.expense)], ["Lợi nhuận", shortMoney(r.total.profit)], ["Công suất phòng", `${num(r.total.occupancy)}%`]] as const).map(([k, v]) => <div key={k} className="bg-card p-4 md:p-5"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-2xl font-semibold">{v}</dd></div>)}</dl>
        <Panel title={`Từ đầu năm ${today().slice(0, 4)} tới nay`}>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
            {([["Thu từ khách theo đêm", r.year_short], ["Thu từ khách theo tháng", r.year_long]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{money(v)}</dd><dd className="mt-2"><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, v / r.threshold * 100))}%` }} /></div><span className="mt-1 block text-xs text-muted-foreground">Bằng {num(Math.round(v / r.threshold * 1000) / 10)}% của {shortMoney(r.threshold)}</span></dd></div>)}
            {([["Tiền cọc đang giữ", r.deposit_held, "Tiền của khách, chưa phải doanh thu"], ["Khách còn nợ", r.receivable, "Các hóa đơn chưa thu đủ"]] as const).map(([k, v, note]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{money(v)}</dd><dd className="mt-1 text-xs text-muted-foreground">{note}, tính tới lúc này</dd></div>)}
          </dl>
          <p className="mt-4 rounded-md bg-muted p-3 text-sm">So với mức {money(r.threshold)} mỗi năm, sửa ở Cấu hình, mục Thông số hệ thống. App không tính số thuế phải nộp. Hai loại thu này có cộng gộp khi xét ngưỡng hay không thì phải hỏi cơ quan thuế.</p>
        </Panel>
        <div className="grid gap-5 lg:grid-cols-2"><Panel title="Tiền thu theo loại khách"><RevenueChart months={r.months} /></Panel><Panel title="Thu và chi"><CashChart months={r.months} /></Panel><Panel title="Công suất phòng"><OccupancyChart months={r.months} /></Panel><Panel title="Chi theo loại"><RankBars items={Object.entries(r.total.expenses).map(([k, value]) => ({ label: expense[k] ?? k, value }))} /></Panel></div>
        <Panel title="Theo tháng" flush><DataTable rows={[...r.months, total]} rowKey={(m) => m.month || "total"} empty="" columns={[{ head: "Tháng", cell: (m) => <b>{m.month ? month(m.month) : "Tổng"}</b> }, { head: "Theo đêm", right: true, cell: (m) => money(m.short_term) }, { head: "Theo tháng", right: true, cell: (m) => money(m.long_term) }, { head: "Tổng thu", right: true, cell: (m) => <b>{money(m.revenue)}</b> }, { head: "Chi", right: true, cell: (m) => money(m.expense) }, { head: "Lợi nhuận", right: true, cell: (m) => <b className={m.profit < 0 ? "text-destructive" : ""}>{money(m.profit)}</b> }, { head: "Công suất", right: true, cell: (m) => `${num(m.occupancy)}%` }]} /></Panel>
        <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]"><Panel title="Theo phòng" flush><DataTable rows={r.rooms} rowKey={(x) => x.room_number} empty="Chưa có phòng." columns={[{ head: "Phòng", cell: (x) => <b>{x.room_number}</b> }, { head: "Loại", cell: (x) => x.room_type }, { head: "Tiền thu", right: true, cell: (x) => money(x.revenue) }, { head: "Số đêm có khách", right: true, cell: (x) => x.nights }, { head: "Công suất", right: true, cell: (x) => `${num(x.occupancy)}%` }]} /></Panel><Panel title="Tiền thu theo kênh"><RankBars items={Object.entries(r.sources).map(([k, value]) => ({ label: source[k] ?? k, value }))} /></Panel></div>
      </>; }}</Loaded>
    </Page>
  );
}

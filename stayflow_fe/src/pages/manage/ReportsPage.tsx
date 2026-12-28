import { MonthInput } from "@/components/pickers";
import { IconFileSpreadsheet, IconPrinter } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { CashChart, OccupancyChart, RankBars, RevenueChart } from "@/components/charts";
import { DataTable, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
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
  const { can } = useAuth();
  const { expense, source } = useCatalog();
  return (
    <Page title="Báo cáo" guide="reports" actions={<><Button variant="outline" asChild><a href={`/print/report?from=${range.from}&to=${range.to}`} target="_blank" rel="noreferrer"><IconPrinter />In</a></Button><Button disabled={download.isPending} onClick={() => download.mutate(() => api.download("/reports/export", range))}><IconFileSpreadsheet />Xuất Excel</Button></>}>
      <div className="flex items-center gap-2 text-sm"><MonthInput aria-label="Từ tháng" className="w-40" value={from} onChange={setFrom} />đến<MonthInput aria-label="Đến tháng" className="w-40" value={to} min={from} onChange={setTo} /></div>
      <Loaded query={query}>{(r) => { const total: MonthRow = { ...r.total, month: "" }; return <>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border lg:grid-cols-4">{([["Tổng thu", shortMoney(r.total.revenue)], ["Tổng chi", shortMoney(r.total.expense)], ["Lợi nhuận", shortMoney(r.total.profit)], ["Công suất phòng", `${num(r.total.occupancy)}%`]] as const).map(([k, v]) => <div key={k} className="bg-card p-4 md:p-5"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-2xl font-semibold">{v}</dd></div>)}</dl>
        <Panel title={`Doanh thu tính thuế năm ${r.tax.year}`} action={can("tax:manage") && <Link className="text-sm font-medium underline underline-offset-4" to="/manage/tax-form">Mở tờ khai thuế</Link>}>
          {r.tax.level !== "OK" && <p role="alert" className={`mb-4 rounded-md p-3 text-sm ${r.tax.level === "OVER" ? "bg-[var(--st-maintenance-bg)]" : "bg-[var(--st-dirty-bg)]"}`}>Doanh thu năm {r.tax.year} là <b>{money(r.tax.total)}</b>, {r.tax.level === "OVER" ? "đã vượt" : "đã gần tới"} ngưỡng {money(r.tax.threshold)}. {r.tax.level === "OVER" ? "Hãy hỏi cơ quan thuế về việc kê khai và hóa đơn điện tử." : "Nên hỏi cơ quan thuế trước khi vượt."}</p>}
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
            {([["Khách theo đêm", r.tax.short_term, "Tính khi khách trả phòng"], ["Khách theo tháng", r.tax.long_term, "Tính theo phiếu từng tháng"], ["Tiền cọc đang giữ", r.deposit_held, "Tiền của khách, không phải doanh thu"], ["Khách còn nợ", r.receivable, "Các hóa đơn chưa thu đủ tới lúc này"]] as const).map(([k, v, note]) => <div key={k}><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{money(v)}</dd><dd className="mt-1 text-xs text-muted-foreground">{note}</dd></div>)}
          </dl>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${r.tax.level === "OK" ? "bg-primary" : r.tax.level === "NEAR" ? "bg-[var(--st-dirty)]" : "bg-[var(--st-maintenance)]"}`} style={{ width: `${Math.min(100, Math.max(0, r.tax.total / r.tax.threshold * 100))}%` }} /></div>
          <p className="mt-2 text-sm">Cộng hai loại khách: <b>{money(r.tax.total)}</b>, bằng {num(Math.round(r.tax.total / r.tax.threshold * 1000) / 10)}% ngưỡng {money(r.tax.threshold)} mỗi năm.</p>
          <p className="mt-1 max-w-prose text-xs text-muted-foreground">Số này tính cả tiền khách chưa trả, nên khác Tổng thu ở trên là tiền thực thu. Ngưỡng sửa ở Cấu hình, mục Thông số hệ thống. Hai loại khách có phải cộng chung khi xét ngưỡng hay không thì hỏi cơ quan thuế.</p>
        </Panel>
        <div className="grid gap-5 lg:grid-cols-2"><Panel title="Tiền thu theo loại khách"><RevenueChart months={r.months} /></Panel><Panel title="Thu và chi"><CashChart months={r.months} /></Panel><Panel title="Công suất phòng"><OccupancyChart months={r.months} /></Panel><Panel title="Chi theo loại"><RankBars items={Object.entries(r.total.expenses).map(([k, value]) => ({ label: expense[k] ?? k, value }))} /></Panel></div>
        <Panel title="Theo tháng" flush><DataTable rows={[...r.months, total]} rowKey={(m) => m.month || "total"} empty="" columns={[{ head: "Tháng", cell: (m) => <b>{m.month ? month(m.month) : "Tổng"}</b> }, { head: "Theo đêm", right: true, cell: (m) => money(m.short_term) }, { head: "Theo tháng", right: true, cell: (m) => money(m.long_term) }, { head: "Tổng thu", right: true, cell: (m) => <b>{money(m.revenue)}</b> }, { head: "Chi", right: true, cell: (m) => money(m.expense) }, { head: "Lợi nhuận", right: true, cell: (m) => <b className={m.profit < 0 ? "text-destructive" : ""}>{money(m.profit)}</b> }, { head: "Công suất", right: true, cell: (m) => `${num(m.occupancy)}%` }]} /></Panel>
        <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]"><Panel title="Theo phòng" flush><DataTable rows={r.rooms} rowKey={(x) => x.room_number} empty="Chưa có phòng." columns={[{ head: "Phòng", cell: (x) => <b>{x.room_number}</b> }, { head: "Loại", cell: (x) => x.room_type }, { head: "Tiền thu", right: true, cell: (x) => money(x.revenue) }, { head: "Số đêm có khách", right: true, cell: (x) => x.nights }, { head: "Công suất", right: true, cell: (x) => `${num(x.occupancy)}%` }]} /></Panel><Panel title="Tiền thu theo kênh"><RankBars items={Object.entries(r.sources).map(([k, value]) => ({ label: source[k] ?? k, value }))} /></Panel></div>
      </>; }}</Loaded>
    </Page>
  );
}

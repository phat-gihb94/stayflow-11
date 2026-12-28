import { useNavigate } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { RangeFilter } from "@/components/range";
import { Page, PagedTable, Panel, Status } from "@/components/page";
import { ExportButton } from "@/features/export-button";
import { useApi } from "@/features/useApi";
import { date, dateOf, money, today } from "@/lib/format";
import { invoiceStatus } from "@/lib/labels";
import { useFilters } from "@/hooks/useFilters";
import type { Invoice, List } from "@/types";

export default function InvoicesPage() {
  const f = useFilters();
  const { get, set, search } = f;
  const query = useApi<List<Invoice>>("/invoices", { ...f.list, status: get("status"), from: get("from"), to: get("to") });
  const navigate = useNavigate();
  const owed = (i: Invoice) => i.status === "UNPAID" || i.status === "PARTIAL";
  return (
    <Page title="Hóa đơn" guide="invoices" actions={<ExportButton url="/invoices/export" params={{ status: get("status"), search: get("search"), from: get("from"), to: get("to") }} />}>
      <div className="flex flex-wrap gap-3"><Chips label="Trạng thái" value={get("status")} onChange={(v) => set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "UNPAID", label: "Còn phải thu" }, { value: "OVERDUE", label: "Quá hạn" }, { value: "PAID", label: "Đã thu đủ" }]} /><Search value={get("search")} onChange={search} placeholder="Tên khách, số hóa đơn, phòng" /><RangeFilter all value={{ from: get("from"), to: get("to") }} onChange={(d) => set({ from: d.from, to: d.to })} /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(i) => i.id} onRow={(i) => navigate(`/manage/invoices/${i.id}`)} faded={(i) => i.status === "VOID"} empty="Không có hóa đơn nào." columns={[
        { head: "Hóa đơn", cell: (i) => <span className="font-medium">{i.title}<span className="block text-xs font-normal text-muted-foreground">{i.number}</span></span> }, { head: "Khách", cell: (i) => i.guest_name }, { head: "Phòng", cell: (i) => <b>{i.room_number}</b> },
        { head: "Lập ngày", cell: (i) => dateOf(i.created_at) }, { head: "Hạn trả", cell: (i) => <span className={owed(i) && i.due_date < today() ? "font-medium text-destructive" : ""}>{date(i.due_date)}</span> }, { head: "Trạng thái", cell: (i) => <Status value={i.status} map={invoiceStatus} /> }, { head: "Tổng", right: true, cell: (i) => money(i.total) }, { head: "Còn lại", right: true, cell: (i) => (owed(i) ? <b>{money(i.total - i.paid)}</b> : "–") },
      ]} /></Panel>
    </Page>
  );
}

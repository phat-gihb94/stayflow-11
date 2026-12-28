import { IconBolt, IconChartPie, IconReceipt } from "@tabler/icons-react";
import { clean } from "@/components/fields";
import { Dropdown } from "@/components/pickers";
import { Chips, Search } from "@/components/filters";
import { RankBars } from "@/components/charts";
import { RangeFilter } from "@/components/range";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { ExportButton } from "@/features/export-button";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { useAddUtilityBill, UtilityBillsPanel } from "@/features/utility-bills";
import { date, money, monthStart, today } from "@/lib/format";
import { api } from "@/services/api";
import type { Expense, Expenses, Room } from "@/types";

export default function ExpensesPage() {
  const f = useFilters();
  const { get, set } = f;
  const tab = get("view") || "book";
  const from = get("from") || monthStart(today()), to = get("to") || today(), category = get("category");
  const query = useApi<Expenses>("/expenses", { ...f.list, from, to, category });
  const { can } = useAuth();
  const open = useForm();
  const { expense, expenses } = useCatalog();
  const addBill = useAddUtilityBill();
  const edit = can("expenses:manage");
  const create = async () => {
    const rooms = can("rooms:view") ? await api.get<Room[]>("/rooms") : [];
    open({ title: "Ghi chi phí", done: "Đã ghi chi phí.", initial: { date: today(), category: "OTHER", room_id: "" }, submit: (v) => { const b = clean(v); return api.post("/expenses", { ...b, ...(b.room_id && { room_id: Number(b.room_id) }) }); },
      fields: [{ name: "category", label: "Loại", type: "select", options: expenses(), half: true }, { name: "date", label: "Ngày", type: "date", required: true, half: true }, { name: "amount", label: "Số tiền", type: "money", required: true, half: true }, { name: "room_id", label: "Cho phòng", type: "select", options: [{ value: "", label: "Cả tòa nhà" }, ...rooms.map((r) => ({ value: String(r.id), label: r.room_number }))], half: true }, { name: "description", label: "Nội dung" }] });
  };
  return (
    <Page title="Chi phí" guide="expenses" actions={<>{tab === "book" && <ExportButton url="/expenses/export" params={{ from, to, category, search: get("search") }} />}{edit && (tab === "book" ? <Button onClick={() => void create()}>Ghi chi phí</Button> : <Button onClick={addBill}>Nhập hóa đơn</Button>)}</>}>
      <div className="flex"><Chips label="Xem" value={tab} onChange={(v) => set({ view: v === "book" ? "" : v, search: "", limit: "" })} options={[{ value: "book", label: "Sổ chi", icon: IconReceipt }, { value: "bills", label: "Hóa đơn điện nước tòa nhà", icon: IconBolt }]} /></div>
      {tab === "bills" ? <UtilityBillsPanel /> : <>
      <div className="flex flex-wrap items-center gap-2"><Search value={get("search")} onChange={f.search} placeholder="Nội dung, loại chi, phòng" /><RangeFilter value={{ from, to }} onChange={(d) => set({ ...d })} /><Dropdown aria-label="Loại chi" className="w-full sm:w-48" value={category} onChange={(v) => set({ category: v })} options={[{ value: "", label: "Mọi loại chi" }, ...Object.entries(expense).map(([value, label]) => ({ value, label }))]} /></div>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel flush><PagedTable query={query} filters={f} rowKey={(e) => e.id} empty="Không có khoản chi nào trong khoảng này." columns={[{ head: "Nội dung", cell: (e) => <span className="font-medium">{e.description || expense[e.category]}</span> }, { head: "Ngày", cell: (e) => date(e.date) }, { head: "Loại", cell: (e) => <Badge tone="dirty">{expense[e.category] ?? e.category}</Badge> }, { head: "Phòng", cell: (e) => e.room_number ?? "Cả tòa nhà" }, { head: "Số tiền", right: true, cell: (e) => <b>{money(e.amount)}</b> },
          ...(edit ? [{ head: "", right: true, cell: (e: Expense) => <Button size="sm" variant="ghost" onClick={() => open({ title: "Xóa khoản chi này?", description: `${expense[e.category]}, ${money(e.amount)}, ngày ${date(e.date)}.`, action: "Xóa khoản chi", danger: true, done: "Đã xóa khoản chi.", submit: () => api.del(`/expenses/${e.id}`) })}>Xóa</Button> }] : [])]} /></Panel>
        {query.data && <Panel icon={IconChartPie} tone="dirty" title={`Tổng ${money(query.data.totals.reduce((a, e) => a + e.amount, 0))}`}><RankBars items={query.data.totals.map((x) => ({ label: expense[x.category] ?? x.category, value: x.amount }))} /></Panel>}
      </div></>}
    </Page>
  );
}

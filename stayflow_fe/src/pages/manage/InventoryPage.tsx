import { IconAlertTriangle, IconArrowDownLeft, IconArrowUpRight, IconClipboardCheck, IconHistory, IconPackage, IconShoppingCart, type Icon } from "@tabler/icons-react";
import { clean, type Field } from "@/components/fields";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import type { Tone } from "@/lib/labels";
import { Dropdown } from "@/components/pickers";
import { RangeFilter } from "@/components/range";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { ExportButton } from "@/features/export-button";
import { useApi } from "@/features/useApi";
import { useFilters, type Filters } from "@/hooks/useFilters";
import { addMonths, dateTime, money, monthStart, num, today } from "@/lib/format";
import { stockType } from "@/lib/labels";
import { api } from "@/services/api";
import type { List, Movement, Product, Room, StockSummary } from "@/types";

const typeTone: Record<string, Tone> = { IN: "ready", OUT: "dirty", SALE: "occupied", ADJUST: "neutral" };

export default function InventoryPage() {
  const f = useFilters();
  const query = useApi<List<Product>>("/products", { ...f.list, status: f.get("status") });
  const { can } = useAuth();
  const open = useForm();
  const h = useFilters("h_");
  const tab = f.get("view");
  const filter: Filter = { from: h.get("from") || monthStart(today()), to: h.get("to") || today(), product_id: h.get("product_id"), type: h.get("type"), search: h.get("search") };
  const history = (p: Product) => f.set({ view: "history", h_from: addMonths(today(), -12), h_to: today(), h_product_id: String(p.id), h_type: "", h_search: "", h_page: "" });
  const edit = can("inventory:manage");
  const save = (p?: Product) => open({ title: p ? `Sửa ${p.name}` : "Thêm sản phẩm", done: "Đã lưu sản phẩm.", initial: p ? { ...p } : { unit: "chai", min_stock: 10, is_active: true }, submit: (v) => { const b = { sale_price: 0, min_stock: 0, ...clean(v) }; return p ? api.put(`/products/${p.id}`, b) : api.post("/products", b); },
    fields: [{ name: "name", label: "Tên", required: true }, { name: "unit", label: "Đơn vị", required: true, half: true }, { name: "sale_price", label: "Giá bán", type: "money", half: true, hint: "Để trống nếu không bán." }, { name: "min_stock", label: "Nhắc khi còn từ", type: "number", whole: true, half: true }, ...(p ? [{ name: "is_active", label: "Đang dùng", type: "checkbox" as const }] : [])] });
  const move = async (p: Product, type: string) => {
    const stays = can("rooms:view") ? (await api.get<Room[]>("/rooms")).filter((r) => r.stay) : [];
    const types: Field = { name: "type", label: "Việc cần làm", type: "select", options: [{ value: "IN", label: "Nhập kho" }, { value: "OUT", label: "Xuất dùng" }, ...(stays.length && can("bookings:update") ? [{ value: "SALE", label: "Bán cho khách" }] : []), { value: "COUNT", label: "Kiểm kho" }] };
    open({ title: p.name, description: `Đang có ${p.stock} ${p.unit}.`, done: "Đã cập nhật kho.", initial: { type, booking_id: String(stays[0]?.stay?.id ?? ""), quantity: "" },
      fields: [types, { name: "booking_id", label: "Khách", type: "select", show: (v) => v.type === "SALE", options: stays.map((r) => ({ value: String(r.stay!.id), label: `${r.room_number}, ${r.stay!.guest_name}` })), hint: `Tính ${money(p.sale_price)} mỗi ${p.unit} vào hóa đơn của khách.` }, { name: "quantity", label: "Số lượng", type: "number", whole: true, required: true, half: true, hint: "Kiểm kho: nhập số đếm được." }, { name: "unit_cost", label: "Giá nhập mỗi đơn vị", type: "money", half: true, show: (v) => v.type === "IN", hint: "Tự ghi vào sổ chi." }, { name: "notes", label: "Ghi chú" }],
      submit: (v) => { const { booking_id, ...b } = clean(v); return api.post(`/products/${p.id}/stock`, { ...b, ...(v.type === "SALE" && { booking_id: Number(booking_id) }) }); } });
  };
  return (
    <Page title="Kho" guide="inventory" actions={<><ExportButton url="/inventory/export" params={tab === "history" ? { ...filter } : undefined} />{edit && <Button onClick={() => save()}>Thêm sản phẩm</Button>}</>}>
      <div className="flex"><Chips label="Xem" value={tab} onChange={(v) => f.set({ view: v })} options={[{ value: "", label: "Tồn kho", icon: IconPackage }, { value: "history", label: "Lịch sử nhập xuất", icon: IconHistory }]} /></div>
      {tab === "history" ? <History filter={filter} filters={h} /> : <>
      <div className="flex flex-wrap gap-3"><Chips label="Tình trạng" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "LOW", label: "Sắp hết", icon: IconAlertTriangle }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên sản phẩm" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(p) => p.id} empty="Kho còn trống. Bấm Thêm sản phẩm để bắt đầu." columns={[
        { head: "Sản phẩm", cell: (p) => <span className="font-medium">{p.name}{!p.is_active && <Badge className="ml-2">Ngừng dùng</Badge>}</span> }, { head: "Tồn", right: true, cell: (p) => <span><b>{p.stock}</b> {p.unit}</span> }, { head: "Tình trạng", cell: (p) => (p.stock <= p.min_stock && p.is_active ? <Badge tone="dirty"><IconAlertTriangle className="size-3.5" />Sắp hết</Badge> : <Badge tone="ready">Đủ</Badge>) }, { head: "Nhập gần nhất", cell: (p) => (p.last_in_at ? <span>{dateTime(p.last_in_at)}<span className="block text-xs text-muted-foreground">+{num(p.last_in_quantity ?? 0)} {p.unit}</span></span> : "Chưa nhập") }, { head: "Giá bán", right: true, cell: (p) => (p.sale_price ? money(p.sale_price) : "Không bán") },
        { head: "", right: true, cell: (p) => <span className="flex flex-wrap justify-end gap-1.5"><Button size="sm" variant="ghost" onClick={() => history(p)}>Lịch sử</Button>{edit && <><Button size="sm" variant="outline" onClick={() => void move(p, "IN")}>Nhập</Button><Button size="sm" variant="outline" onClick={() => void move(p, "OUT")}>Xuất</Button><Button size="sm" variant="ghost" onClick={() => save(p)}>Sửa</Button></>}</span> },
      ]} /></Panel></>}
    </Page>
  );
}

interface Filter { from: string; to: string; product_id: string; type: string; search: string }
const signed = (n: number) => (n > 0 ? `+${num(n)}` : num(n));
const typeIcon: Record<string, Icon> = { IN: IconArrowDownLeft, OUT: IconArrowUpRight, SALE: IconShoppingCart, ADJUST: IconClipboardCheck };

function History({ filter, filters: f }: { filter: Filter; filters: Filters }) {
  const products = useApi<Product[]>("/products").data ?? [];
  const sums = useFilters("s_");
  const summary = useApi<List<StockSummary>>("/inventory/summary", { from: filter.from, to: filter.to, product_id: filter.product_id, page: sums.page, limit: sums.limit });
  const query = useApi<List<Movement>>("/inventory/history", { ...filter, page: f.page, limit: f.limit });
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Search value={filter.search} onChange={f.search} placeholder="Sản phẩm, ghi chú, người làm" />
        <RangeFilter value={filter} onChange={(d) => f.set({ ...d })} />
        <Dropdown aria-label="Sản phẩm" className="w-full sm:w-52" value={filter.product_id} onChange={(product_id) => f.set({ product_id })} options={[{ value: "", label: "Mọi sản phẩm" }, ...products.map((p) => ({ value: String(p.id), label: p.name }))]} />
        <Dropdown aria-label="Loại" className="w-full sm:w-44" value={filter.type} onChange={(type) => f.set({ type })} options={[{ value: "", label: "Nhập và xuất" }, ...Object.entries(stockType).map(([value, label]) => ({ value, label }))]} />
      </div>
      <Panel icon={IconHistory} tone="occupied" title="Từng lần nhập, xuất" flush><PagedTable query={query} filters={f} rowKey={(m) => m.id} empty="Không có lần nhập, xuất nào khớp bộ lọc." columns={[
        { head: "Lúc", cell: (m) => dateTime(m.created_at) }, { head: "Sản phẩm", cell: (m) => <span className="font-medium">{m.product_name}</span> }, { head: "Việc", cell: (m) => { const Shape = typeIcon[m.type]; return <Badge tone={typeTone[m.type]}>{Shape && <Shape className="size-3.5" />}{stockType[m.type]}</Badge>; } }, { head: "Số lượng", right: true, cell: (m) => <b className={m.quantity > 0 ? "text-[var(--st-ready)]" : "text-[var(--st-maintenance)]"}>{signed(m.quantity)}</b> }, { head: "Tồn sau đó", right: true, cell: (m) => `${num(m.balance)} ${m.unit}` }, { head: "Giá nhập", right: true, cell: (m) => (m.type === "IN" && m.unit_cost ? money(m.unit_cost) : "") }, { head: "Người làm", cell: (m) => m.user_name }, { head: "Ghi chú", cell: (m) => [m.booking_code, m.notes].filter(Boolean).join(", ") },
      ]} /></Panel>
      <Panel icon={IconPackage} tone="ready" title="Nhập, xuất, tồn trong khoảng này" flush><PagedTable query={summary} filters={sums} rowKey={(r) => r.id} empty="Chưa có hàng nào trong kho tới ngày này." columns={[
        { head: "Sản phẩm", cell: (r) => <span className="font-medium">{r.name}</span> }, { head: "Đầu kỳ", right: true, cell: (r) => num(r.opening) }, { head: "Nhập", right: true, cell: (r) => num(r.stock_in) }, { head: "Bán", right: true, cell: (r) => num(r.sold) }, { head: "Xuất dùng", right: true, cell: (r) => num(r.used) }, { head: "Kiểm kho lệch", right: true, cell: (r) => signed(r.adjusted) }, { head: "Cuối kỳ", right: true, cell: (r) => <span><b>{num(r.closing)}</b> {r.unit}</span> }, { head: "Tiền nhập", right: true, cell: (r) => money(r.cost) },
      ]} /></Panel>
    </>
  );
}

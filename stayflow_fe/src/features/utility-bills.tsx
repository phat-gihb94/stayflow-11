import { MonthInput } from "@/components/pickers";
import { IconAlertTriangle, IconBolt, IconDroplet } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Badge, Loaded, PagedTable, Panel } from "@/components/page";
import { Chips, Search } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { addMonths, money, month, num, today } from "@/lib/format";
import { api } from "@/services/api";
import type { UtilityBill, UtilityBills } from "@/types";

const kinds = { ELECTRIC: { label: "Điện", unit: "kWh" }, WATER: { label: "Nước", unit: "m³" } } as const;

/** Thu tiền điện của khách cao hơn hóa đơn điện lực là vi phạm, nên phải hiện thật rõ. */
export function PriceWarnings({ warnings }: { warnings: string[] }) {
  const { can } = useAuth();
  if (!warnings.length) return null;
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-[var(--st-maintenance)] bg-[var(--st-maintenance-bg)] p-4 text-sm">
      <IconAlertTriangle className="size-6 shrink-0 text-[var(--st-maintenance)]" />
      <div className="min-w-0 space-y-1.5">
        <p className="font-semibold text-[var(--st-maintenance)]">Đang thu của khách cao hơn hóa đơn</p>
        {warnings.map((w) => <p key={w}>{w}</p>)}
        {warnings.some((w) => w.startsWith("Giá điện")) && <p>Thu tiền điện cao hơn hóa đơn điện lực là vi phạm pháp luật: có thể bị phạt và phải trả lại phần thu dư. Hãy giảm đơn giá trước khi lập phiếu.</p>}
        {can("settings:manage") && <Link to="/manage/settings" className="inline-block font-medium underline underline-offset-4">Sửa đơn giá trong Cấu hình</Link>}
      </div>
    </div>
  );
}

export function useAddUtilityBill() {
  const open = useForm();
  return () => open({
    title: "Nhập hóa đơn điện nước", description: "Lấy số trên hóa đơn của điện lực hoặc công ty nước, tính cho cả tòa nhà.", done: "Đã lưu hóa đơn.",
    initial: { type: "ELECTRIC", month: addMonths(today(), -1).slice(0, 7), add_expense: true },
    submit: (v) => api.post("/utility-bills", { ...v, month: `${v.month}-01` }),
    fields: [
      { name: "type", label: "Loại", type: "select", options: Object.entries(kinds).map(([value, k]) => ({ value, label: k.label })) },
      { name: "month", label: "Tháng", type: "custom", render: (v, set) => <div className="grid gap-1.5"><Label htmlFor="bill-month">Tháng trên hóa đơn</Label><MonthInput id="bill-month" required max={today().slice(0, 7)} value={v.month} onChange={(month) => set({ month })} /></div> },
      { name: "usage", label: "Tổng lượng dùng", type: "number", required: true, half: true, hint: "Điện tính bằng kWh, nước tính bằng m³." },
      { name: "amount", label: "Tổng tiền phải trả", type: "money", required: true, half: true, hint: "Gồm cả thuế." },
      { name: "add_expense", label: "Ghi luôn vào sổ chi", type: "checkbox", hint: "Bỏ chọn nếu khoản này đã có trong sổ chi." },
    ],
  });
}

export function UtilityBillsPanel() {
  const f = useFilters();
  const query = useApi<UtilityBills>("/utility-bills", { ...f.list, status: f.get("status") });
  const { can } = useAuth();
  const open = useForm();
  const remove = (b: UtilityBill) => open({ title: "Xóa hóa đơn này?", description: `${kinds[b.type].label} tháng ${month(b.month)}, ${money(b.amount)}.${b.expense_id ? " Khoản chi ghi kèm trong sổ chi cũng bị xóa." : ""}`, action: "Xóa hóa đơn", danger: true, done: "Đã xóa hóa đơn.", submit: () => api.del(`/utility-bills/${b.id}`) });
  return (
    <Loaded query={query}>{(d) => <>
      <PriceWarnings warnings={d.warnings} />
      <div className="grid gap-4 md:grid-cols-2">{(["ELECTRIC", "WATER"] as const).map((type) => {
        const { label, unit } = kinds[type];
        const last = d.latest.find((b) => b.type === type);
        const price = type === "ELECTRIC" ? d.electric_price : d.water_price;
        const over = last && price !== null ? price - last.average : null;
        return (
          <Panel key={type} title={`Giá ${label.toLowerCase()} bình quân mỗi ${unit}`} action={over !== null && <Badge tone={over > 0 ? "maintenance" : "ready"}>{over > 0 ? `Thu cao hơn ${money(over)}` : "Không cao hơn hóa đơn"}</Badge>}>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div><dt className="text-muted-foreground">{last ? `Hóa đơn ${month(last.month)}` : "Theo hóa đơn"}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{last ? money(last.average) : "Chưa có"}</dd></div>
              <div><dt className="text-muted-foreground">Đang thu của khách</dt><dd className={`mt-1 text-xl font-semibold tabular-nums ${over !== null && over > 0 ? "text-destructive" : ""}`}>{price !== null ? money(price) : "Chưa nhập"}</dd></div>
            </dl>
          </Panel>);
      })}</div>
      <div className="flex flex-wrap gap-3"><Chips label="Loại" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "ELECTRIC", label: "Điện", icon: IconBolt }, { value: "WATER", label: "Nước", icon: IconDroplet }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tháng, ví dụ 11/2026" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(b) => b.id} empty="Chưa nhập hóa đơn nào. Nhập hóa đơn mỗi tháng để biết giá đang thu của khách có cao hơn không." columns={[
        { head: "Tháng", cell: (b) => <b>{month(b.month)}</b> }, { head: "Loại", cell: (b) => kinds[b.type].label },
        { head: "Lượng dùng", right: true, cell: (b) => `${num(b.usage)} ${kinds[b.type].unit}` }, { head: "Tổng tiền", right: true, cell: (b) => <b>{money(b.amount)}</b> },
        { head: "Giá bình quân", right: true, cell: (b) => `${money(b.average)}/${kinds[b.type].unit}` }, { head: "Sổ chi", cell: (b) => (b.expense_id ? "Đã ghi" : "Không ghi kèm") },
        ...(can("expenses:manage") ? [{ head: "", right: true, cell: (b: UtilityBill) => <Button size="sm" variant="ghost" onClick={() => remove(b)}>Xóa</Button> }] : []),
      ]} /></Panel>
    </>}</Loaded>
  );
}

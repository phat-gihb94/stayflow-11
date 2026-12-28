import { DateInput, Dropdown } from "@/components/pickers";
import { addDays, addMonths, monthStart, today } from "@/lib/format";

export interface Days { from: string; to: string }

const quarter = (d: string) => `${d.slice(0, 5)}${String(Math.floor((Number(d.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, "0")}-01`;
/** Các khoảng ngày hay dùng, tính theo ngày Việt Nam. */
export function presets(): (Days & { value: string; label: string })[] {
  const t = today(), m = monthStart(t), q = quarter(t), y = `${t.slice(0, 4)}-01-01`;
  const before = (value: string, label: string, start: string, months: number) => ({ value, label, from: addMonths(start, -months), to: addDays(start, -1) });
  return [
    { value: "today", label: "Hôm nay", from: t, to: t }, { value: "7", label: "7 ngày qua", from: addDays(t, -6), to: t }, { value: "30", label: "30 ngày qua", from: addDays(t, -29), to: t },
    { value: "month", label: "Tháng này", from: m, to: t }, before("month-1", "Tháng trước", m, 1), { value: "quarter", label: "Quý này", from: q, to: t }, before("quarter-1", "Quý trước", q, 3),
    { value: "year", label: "Năm nay", from: y, to: t }, before("year-1", "Năm trước", y, 12),
  ];
}

/** Chọn nhanh một khoảng, hoặc tự chọn hai ngày. all: cho phép bỏ trống cả hai để lấy mọi ngày. */
export function RangeFilter({ value, onChange, all }: { value: Days; onChange: (d: Days) => void; all?: boolean }) {
  const list = presets();
  const now = all && !value.from && !value.to ? "all" : (list.find((p) => p.from === value.from && p.to === value.to)?.value ?? "custom");
  return (
    <div className="flex w-full flex-wrap items-center gap-2 text-sm sm:w-auto">
      <Dropdown aria-label="Khoảng ngày" className="w-full sm:w-40" value={now} onChange={(v) => { const p = list.find((x) => x.value === v); if (p) onChange({ from: p.from, to: p.to }); else if (v === "all") onChange({ from: "", to: "" }); }}
        options={[...(all ? [{ value: "all", label: "Mọi ngày" }] : []), ...list.map(({ value: v, label }) => ({ value: v, label })), ...(now === "custom" ? [{ value: "custom", label: "Tự chọn" }] : [])]} />
      <DateInput aria-label="Từ ngày" className="min-w-0 flex-1 sm:w-40 sm:flex-none" value={value.from} max={value.to || undefined} onChange={(from) => from && onChange({ from, to: value.to || (from > today() ? from : today()) })} />
      <span className="text-muted-foreground">đến</span>
      <DateInput aria-label="Đến ngày" className="min-w-0 flex-1 sm:w-40 sm:flex-none" value={value.to} min={value.from || undefined} onChange={(to) => to && onChange({ from: value.from || monthStart(to), to })} />
    </div>
  );
}

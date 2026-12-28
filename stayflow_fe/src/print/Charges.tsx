import { Table, type Col } from "@/print/kit";
import { money, num } from "@/lib/format";
import type { InvoiceDetail } from "@/types";

const grey = "text-[#55645e]";
/** Làm tròn từng dòng giống máy chủ (nửa đồng thì ra xa số 0), nên các dòng thuế luôn cộng lại đúng tax_total. */
const round = (n: number) => Math.sign(n) * Math.round(Math.abs(n));
const itemTax = (mode: string, amount: number, rate: number) => (mode === "ADDED" ? round((amount * rate) / 100) : mode === "INCLUDED" ? round((amount * rate) / (100 + rate)) : 0);

/** Thuế gộp theo từng mức: tiền trước thuế và tiền thuế. Rỗng khi hóa đơn không ghi thuế. */
export function taxLines(d: InvoiceDetail) {
  const sums = new Map<number, { base: number; tax: number }>();
  if (d.tax_mode === "NONE" || !d.items.some((x) => x.tax_rate > 0)) return [];
  for (const x of d.items) {
    const tax = itemTax(d.tax_mode, x.amount, x.tax_rate), s = sums.get(x.tax_rate) ?? { base: 0, tax: 0 };
    sums.set(x.tax_rate, { base: s.base + x.amount - (d.tax_mode === "INCLUDED" ? tax : 0), tax: s.tax + tax });
  }
  return [...sums].map(([rate, s]) => ({ rate, ...s })).sort((a, b) => b.rate - a.rate);
}

/** Tên khoản bằng tiếng Anh để khách nước ngoài hiểu mình trả tiền gì. */
const itemTypeEn: Record<string, string> = { ROOM: "Room charge", ELECTRIC: "Electricity", WATER: "Water", SERVICE: "Service", EXTRA: "Extra charge", DAMAGE: "Damage", DISCOUNT: "Discount" };

/** Các khoản của một hóa đơn. Có ghi thuế thì thêm cột thuế suất. */
export function Charges({ d }: { d: InvoiceDetail }) {
  const taxed = taxLines(d).length > 0;
  const cols: Col[] = [{ vi: "Nội dung", en: "Description" }, { vi: "SL", en: "Qty", right: true, w: "9%" }, { vi: "Đơn giá", en: "Unit price", right: true, w: "19%" }, ...(taxed ? [{ vi: "Thuế", en: "Tax", right: true, w: "9%" }] : []), { vi: "Thành tiền", en: "Amount", right: true, w: "20%" }];
  return <Table even cols={cols} rows={d.items.map((x) => [
    <><span className="font-medium">{x.description}</span><span className={`block ${grey}`}>{itemTypeEn[x.type]}</span>{x.old_reading !== null && <span className={`block ${grey}`}>Số cũ {num(x.old_reading)}, số mới {num(x.new_reading ?? 0)} / Previous, current reading</span>}</>,
    num(x.quantity), money(x.unit_price), ...(taxed ? [`${num(x.tax_rate)}%`] : []), <b className="font-semibold">{money(x.amount)}</b>])} />;
}

/** Bảng thuế theo từng mức, chỉ cần khi hóa đơn có từ hai mức trở lên. */
export function TaxTable({ d }: { d: InvoiceDetail }) {
  const lines = taxLines(d);
  if (lines.length < 2) return null;
  return <table className="keep w-full text-[13px] tabular-nums @md:w-72"><thead><tr className={`border-b border-[#b9c7c1] ${grey}`}><th className="py-1 text-left font-normal">{d.texts.tax_vi} {d.texts.tax_en}</th><th className="py-1 text-right font-normal">Trước thuế</th><th className="py-1 text-right font-normal">Tiền thuế</th></tr></thead><tbody>{lines.map((l) => <tr key={l.rate} className="border-b border-[#d6deda]"><td className="py-1">{num(l.rate)}%</td><td className="py-1 text-right">{money(l.base)}</td><td className="py-1 text-right">{money(l.tax)}</td></tr>)}</tbody></table>;
}

/** Các dòng tổng của một hóa đơn, từ tiền hàng tới tổng cộng. */
export function sumRows(d: InvoiceDetail): [string, string, number][] {
  const lines = taxLines(d), rates = lines.filter((l) => l.rate > 0);
  if (!lines.length) return [["Tổng cộng", "Total", d.total]];
  const name = rates.length === 1 ? `${d.texts.tax_vi} ${num(rates[0].rate)}%` : d.texts.tax_vi;
  // Trước thuế + thuế = tổng, kể cả khi giá đã gồm thuế: đọc từ trên xuống là cộng khớp.
  return [["Tiền trước thuế", "Before tax", d.total - d.tax_total], [name, d.texts.tax_en, d.tax_total], d.tax_mode === "INCLUDED" ? ["Tổng đã gồm thuế", "Total incl. tax", d.total] : ["Tổng cộng", "Total", d.total]];
}

import { addDays, formatDay, weekdayOf } from "./dates";

/**
 * Quy tắc thuế của hộ, cá nhân kinh doanh, áp dụng từ kỳ 2026. Nguồn ghi ở SPEC mục 9 "Thuế".
 * - Nghị định 68/2026/NĐ-CP, sửa bởi Nghị định 141/2026/NĐ-CP (ngưỡng 1 tỷ đồng/năm).
 * - Luật Thuế GTGT 48/2024/QH15 Điều 12; Luật Thuế TNCN 109/2025/QH15 Điều 7.
 * - Nghị quyết 43/2026/QH16, Nghị định 398/2026/NĐ-CP (giảm 30% thuế TNCN kỳ 2026 và 2027).
 * - Luật 33/2026/QH16 (từ kỳ 2027, mức được chọn cách tính lên 10 tỷ đồng).
 */
const BILLION = 1_000_000_000;
export const RATE = {
  goods: { vat: 0.01, pit: 0.005 },
  lodging: { vat: 0.05, pit: 0.02 },
  rental: { vat: 0.05, pit: 0.05 },
} as const;
/** Doanh thu cao nhất còn được tính thuế TNCN theo tỷ lệ trên doanh thu. */
export const revenueMethodMax = (year: number) => (year >= 2027 ? 10 : 3) * BILLION;
const pitCut = (year: number, revenue: number) => ((year === 2026 || year === 2027) && revenue <= 10 * BILLION ? 0.3 : 0);

// ───────────── Kỳ khai ─────────────

export const TAX_PERIOD = { Y: "Cả năm", H1: "6 tháng đầu năm", H2: "6 tháng cuối năm" } as const;
export type TaxPeriod = keyof typeof TAX_PERIOD;
export const isTaxPeriod = (v: unknown): v is TaxPeriod => typeof v === "string" && Object.hasOwn(TAX_PERIOD, v);
export const taxRange = (year: number, period: TaxPeriod) => ({
  from: period === "H2" ? `${year}-07-01` : `${year}-01-01`,
  to: period === "H1" ? `${year}-07-01` : `${year + 1}-01-01`,
  label: period === "Y" ? `năm ${year}` : `${TAX_PERIOD[period]} ${year}`,
});

/** Hạn rơi vào thứ Bảy, Chủ nhật thì lùi sang ngày làm việc kế tiếp. Chưa xét ngày lễ. */
export function workday(day: string) {
  const w = weekdayOf(day);
  return w === 6 ? addDays(day, 2) : w === 0 ? addDays(day, 1) : day;
}
export const taxDeadline = (year: number, period: TaxPeriod) => workday(period === "H1" ? `${year}-07-31` : `${year + 1}-01-31`);

/** Hộ mở trong năm khai theo từng nửa năm; các năm sau khai một lần cho cả năm (Điều 8, Điều 9 NĐ 68/2026). */
export function periodsFor(year: number, startDate: string): TaxPeriod[] {
  if (startDate.slice(0, 4) !== String(year)) return ["Y"];
  return startDate < `${year}-07-01` ? ["H1", "H2"] : ["H2"];
}

/** Tháng 1 vẫn đang làm tờ khai của năm trước. */
export function defaultTaxPeriod(day: string, startDate: string): { year: number; period: TaxPeriod } {
  const year = Number(day.slice(0, 4)) - (day.slice(5, 7) === "01" ? 1 : 0);
  const [first, second] = periodsFor(year, startDate);
  return { year, period: second && day > taxDeadline(year, "H1") ? second : first };
}

// ───────────── Thông tin trên tờ khai ─────────────

/** Tiền cho thuê theo tháng khai ở đâu. Luật chưa nói rõ cho nhà vừa lưu trú vừa cho thuê nên quản lý chọn. */
export const LONG_TERM_AS = {
  SEPARATE: "Cho thuê bất động sản, khai riêng ở mẫu 01/BĐS",
  IN_FORM: "Cho thuê bất động sản, khai ở mục II của tờ này",
  LODGING: "Dịch vụ lưu trú, gộp với khách ngắn hạn",
} as const;
export type LongTermAs = keyof typeof LONG_TERM_AS;

export type TaxProfile = {
  taxName: string;
  taxAddress: string;
  wardCode: string;
  wardName: string;
  provinceCode: string;
  provinceName: string;
  officeCode: string;
  officeName: string;
  placeCode: string;
  placeName: string;
  startDate: string;
  longTermAs: LongTermAs;
};
export const EMPTY_PROFILE: TaxProfile = { taxName: "", taxAddress: "", wardCode: "", wardName: "", provinceCode: "", provinceName: "", officeCode: "", officeName: "", placeCode: "00001", placeName: "", startDate: "", longTermAs: "SEPARATE" };

// ───────────── Doanh thu ─────────────

/** lodging: khách trả tại chỗ; goods: bán đồ uống; platformSelf: đặt qua sàn, trả tại chỗ; platformPaid: sàn thu hộ; rental: cho thuê theo tháng. */
export const BUCKETS = ["lodging", "goods", "platformSelf", "platformPaid", "rental"] as const;
export type Bucket = (typeof BUCKETS)[number];
export type Amounts = Record<Bucket, number>;
export const noAmounts = (): Amounts => ({ lodging: 0, goods: 0, platformSelf: 0, platformPaid: 0, rental: 0 });
export const sumAmounts = (rows: Amounts[]) => rows.reduce((s, r) => Object.fromEntries(BUCKETS.map((b) => [b, s[b] + r[b]])) as Amounts, noAmounts());
/** Doanh thu kinh doanh, không gồm cho thuê bất động sản. */
export const businessOf = (a: Amounts) => a.lodging + a.goods + a.platformSelf + a.platformPaid;

/** Phần quản lý nhập tay. null: dùng số app tính. */
export type TaxInput = Record<Bucket, number | null> & { withheldVat: number; withheldPit: number; amend: number; note: string };
export const EMPTY_INPUT: TaxInput = { lodging: null, goods: null, platformSelf: null, platformPaid: null, rental: null, withheldVat: 0, withheldPit: 0, amend: 0, note: "" };
export const applyInput = (app: Amounts, input: TaxInput) => Object.fromEntries(BUCKETS.map((b) => [b, input[b] ?? app[b]])) as Amounts;

// ───────────── Tờ khai 01/TKN-CNKD, mục A ─────────────

/** Cột (2) đến (16) của mục A. */
export type Cells = number[];
/**
 * Hộ từ 1 tỷ trở xuống chỉ thông báo doanh thu (ghi chú cuối mẫu): cột (2), (6), (7) bằng doanh thu, thuế phải nộp bằng 0.
 * Thuế sàn đã trừ ghi cột (11), (12); vì không phải nộp nên cũng là số nộp thừa, cột (15), (16).
 */
const cells = (revenue: number, vat = 0, pit = 0): Cells => [revenue, 0, 0, 0, revenue, revenue, 0, 0, 0, vat, pit, 0, 0, vat, pit];
const add = (a: Cells, b: Cells) => a.map((v, i) => v + b[i]);

export type FormLine = { code: string; group: "01" | "02"; name: string; cells: Cells };
export function buildSectionA(a: Amounts, withheldVat: number, withheldPit: number, withRental: boolean) {
  const fixed: FormLine[] = [
    { code: "[08.1]", group: "01" as const, name: "Phân phối, cung cấp hàng hóa", cells: cells(a.goods) },
    { code: "[08.2]", group: "02" as const, name: "Dịch vụ, xây dựng không bao thầu nguyên vật liệu", cells: cells(a.lodging) },
  ].filter((l) => l.cells[0] > 0);
  const c08 = cells(a.goods + a.lodging);
  const c09 = cells(a.platformSelf + a.platformPaid, withheldVat, withheldPit);
  return { fixed, c08, c09, c12: cells(0), c13: add(c08, c09), c18: withheldPit, c19: cells(withRental ? a.rental : 0) };
}
export type SectionA = ReturnType<typeof buildSectionA>;

// ───────────── Nhóm và số thuế ước tính ─────────────

export type TaxGroup = { key: 1 | 2 | 3 | 4; range: string; duties: string[] };
const billions = (n: number) => `${n / BILLION} tỷ`;
export function taxGroups(year: number, threshold: number): TaxGroup[] {
  const choose = revenueMethodMax(year);
  return [
    { key: 1, range: `Từ ${billions(threshold)} trở xuống`, duties: ["Không phải nộp thuế GTGT và TNCN", year < 2026 ? "Áp dụng từ kỳ 2026" : "Thông báo doanh thu mẫu 01/TKN-CNKD", "Ghi sổ doanh thu S1a-HKD"] },
    { key: 2, range: `Trên ${billions(threshold)} đến ${billions(choose)}`, duties: ["GTGT tính trên toàn bộ doanh thu", `TNCN: chọn tỷ lệ trên phần vượt ${billions(threshold)}, hoặc tính trên lãi`, "Khai theo quý mẫu 01/CNKD, dùng hóa đơn điện tử"] },
    { key: 3, range: `Trên ${billions(choose)} đến 50 tỷ`, duties: ["GTGT tính trên toàn bộ doanh thu", "TNCN bắt buộc tính trên lãi, quyết toán cuối năm", "Khai theo quý mẫu 01/CNKD, dùng hóa đơn điện tử"] },
    { key: 4, range: "Trên 50 tỷ", duties: ["GTGT tính trên toàn bộ doanh thu", "TNCN tính 20% trên lãi, quyết toán cuối năm", "Khai theo tháng mẫu 01/CNKD, dùng hóa đơn điện tử"] },
  ];
}
export const groupOf = (year: number, threshold: number, revenue: number): TaxGroup["key"] => (revenue <= threshold ? 1 : revenue <= revenueMethodMax(year) ? 2 : revenue <= 50 * BILLION ? 3 : 4);

export type Estimate = { vat: number; pit: number; total: number };
type Part = { amount: number; vat: number; pit: number };

/** Thuế tính trên doanh thu: GTGT trên toàn bộ, TNCN trên phần còn lại sau khi trừ ngưỡng vào phần có thuế suất cao nhất. */
function onRevenue(parts: Part[], threshold: number, cut: number): Estimate {
  const revenue = parts.reduce((s, p) => s + p.amount, 0);
  if (revenue <= threshold) return { vat: 0, pit: 0, total: 0 };
  let left = threshold;
  let pit = 0;
  for (const p of [...parts].sort((a, b) => b.pit - a.pit)) {
    const off = Math.min(left, p.amount);
    left -= off;
    pit += (p.amount - off) * p.pit;
  }
  const vat = Math.round(parts.reduce((s, p) => s + p.amount * p.vat, 0));
  pit = Math.round(pit * (1 - cut));
  return { vat, pit, total: vat + pit };
}
const plus = (a: Estimate, b: Estimate): Estimate => ({ vat: a.vat + b.vat, pit: a.pit + b.pit, total: a.total + b.total });

/**
 * Ước tính cho cả năm. `separate`: mỗi loại doanh thu có ngưỡng riêng. `combined`: cộng chung rồi mới xét ngưỡng.
 * Chưa có văn bản nói rõ cách nào đúng khi vừa lưu trú vừa cho thuê theo tháng, nên app đưa ra cả hai.
 * `onProfit`: thuế TNCN của phần kinh doanh nếu tính trên lãi, null khi không áp dụng.
 */
export function estimateTax({ year, threshold, amounts, cost }: { year: number; threshold: number; amounts: Amounts; cost: number }) {
  const business = businessOf(amounts);
  const total = business + amounts.rental;
  const cut = pitCut(year, total);
  const parts: Part[] = [
    { amount: business - amounts.goods, ...RATE.lodging },
    { amount: amounts.goods, ...RATE.goods },
  ];
  const rental: Part[] = [{ amount: amounts.rental, ...RATE.rental }];
  const profitRate = business > 50 * BILLION ? 0.2 : business > 3 * BILLION ? 0.17 : 0.15;
  return {
    business,
    rental: amounts.rental,
    total,
    group: groupOf(year, threshold, business),
    /** Riêng phần kinh doanh đã vượt ngưỡng: không còn dùng tờ 01/TKN-CNKD. */
    over: business > threshold,
    rentalOver: amounts.rental > threshold,
    /** Từng loại chưa vượt nhưng cộng lại thì vượt. */
    unclear: business <= threshold && amounts.rental <= threshold && total > threshold,
    cut,
    separate: plus(onRevenue(parts, threshold, cut), onRevenue(rental, threshold, cut)),
    combined: onRevenue([...parts, ...rental], threshold, cut),
    onProfit: business > threshold && amounts.rental === 0 ? { rate: profitRate, cost, pit: Math.round(Math.max(0, business - cost) * profitRate * (1 - cut)), required: business > revenueMethodMax(year) } : null,
  };
}

/** Các quý phải khai 01/CNKD: từ quý có doanh thu lũy kế vượt ngưỡng (điểm a khoản 1 Điều 8 NĐ 68/2026). */
export function quartersDue(year: number, threshold: number, byQuarter: number[]) {
  let sum = 0;
  return byQuarter.flatMap((amount, i) => {
    sum += amount;
    if (sum <= threshold) return [];
    const deadline = workday(["04-30", "07-31", "10-31"].map((d) => `${year}-${d}`)[i] ?? `${year + 1}-01-31`);
    return [{ quarter: i + 1, amount, sum, deadline }];
  });
}

export const isTaxCode = (v: string) => /^(\d{10}(-?\d{3})?|\d{12})$/.test(v);
export const describeDeadline = (year: number, period: TaxPeriod) => formatDay(taxDeadline(year, period));

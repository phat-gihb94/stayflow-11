import { addDays, addMonths, daysBetween, formatDay } from "./dates";

export type OddMonthTier = { maxNights: number; percent: number };

/** Tháng dương lịch dạng "YYYY-MM". */
export const monthOf = (day: string) => day.slice(0, 7);
export const monthStart = (month: string) => `${month}-01`;
export const shiftMonth = (month: string, n: number) => monthOf(addMonths(monthStart(month), n));
export const monthEnd = (month: string) => monthStart(shiftMonth(month, 1));
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
/** "2027-02" → "02/2027" */
export const formatMonth = (month: string) => month.split("-").reverse().join("/");
/** [from, to) → "20/01/2027 đến 31/01/2027", tính cả ngày cuối. */
export const formatPeriod = (from: string, to: string) => `${formatDay(from)} đến ${formatDay(addDays(to, -1))}`;

const later = (a: string, b: string) => (a > b ? a : b);
const earlier = (a: string, b: string) => (a < b ? a : b);

/** Số đêm của [from, to) nằm trong tháng. */
export const nightsInMonth = (month: string, from: string, to: string) =>
  Math.max(0, daysBetween(later(from, monthStart(month)), earlier(to, monthEnd(month))));

/** Các tháng có ít nhất một đêm trong [from, to). */
export function monthsOfStay(from: string, to: string) {
  const months: string[] = [];
  for (let m = monthOf(from); monthStart(m) < to; m = shiftMonth(m, 1)) months.push(m);
  return months;
}

/** Phần trăm tiền phòng của tháng (SPEC 4.4): ở đủ tháng thì 100%, tháng lẻ tính theo bậc. */
export function rentPercent(month: string, from: string, to: string, tiers: OddMonthTier[]) {
  const nights = nightsInMonth(month, from, to);
  if (nights === 0) return 0;
  if (nights === daysBetween(monthStart(month), monthEnd(month))) return 100;
  return tiers.find((t) => nights <= t.maxNights)?.percent ?? 100;
}

export type PriceStep = { priceFrom: string; oldPrice: number; newPrice: number };
/** Các phụ lục gia hạn còn hiệu lực, dùng trong `include` và `select` của Prisma. */
export const LIVE_RENEWALS = { where: { cancelledAt: null }, orderBy: { number: "asc" } } as const;

/**
 * Tiền thuê một tháng đầy đủ. Booking giữ giá mới nhất, nên tháng trước khi giá mới có hiệu lực
 * lấy giá cũ ghi trong phụ lục đầu tiên áp dụng sau tháng đó. `renewals` xếp theo số phụ lục.
 */
export const rentAt = (b: { monthlyPrice: number | null; renewals: PriceStep[] }, month: string) =>
  b.renewals.find((r) => r.newPrice !== r.oldPrice && month < r.priceFrom)?.oldPrice ?? b.monthlyPrice ?? 0;

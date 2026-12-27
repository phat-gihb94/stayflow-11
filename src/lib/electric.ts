import { addDays, daysBetween } from "./dates";
import { monthOf } from "./rent";

type Average = { month: string; price: number } | null | undefined;

/** Giá đang thu cao hơn giá bình quân trên hóa đơn điện lực gần nhất. */
export const isOverPrice = (price: number | null, average: Average) => price !== null && !!average && price > average.price;

/** Tháng của một lần ghi: lấy ngày giữa kỳ, vì kỳ ghi hiếm khi trùng tháng dương lịch. */
export const usageMonth = (from: string, to: string) => monthOf(addDays(from, Math.floor(daysBetween(from, to) / 2)));

export type Collected = { lines: number; usage: number; amount: number };

/**
 * So tiền điện đã tính cho khách với hóa đơn cả tòa. Khách thuê tháng chỉ dùng một phần số điện, nên mức được thu
 * là số kWh của khách nhân giá bình quân trên hóa đơn. Mỗi dòng phiếu làm tròn riêng nên cho lệch 1 đồng mỗi dòng.
 */
export function compareBill(bill: { totalUsage: number; totalAmount: number }, c: Collected) {
  const allowed = Math.round((c.usage * bill.totalAmount) / bill.totalUsage);
  const over = c.amount - allowed;
  return { allowed, over: over > c.lines ? over : 0, tooMuchUsage: c.usage > bill.totalUsage };
}

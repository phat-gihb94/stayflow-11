import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { nightlyPrices } from "@/lib/pricing";
import { monthOf, rentAt, type PriceStep } from "@/lib/rent";

type Stay = { type: "SHORT_TERM" | "LONG_TERM"; monthlyPrice: number | null; nights: { date: string; price: number }[]; renewals: PriceStep[] };

/** Giá niêm yết đêm nay của một phòng, có tính giá lễ và cuối tuần. */
export async function tonightPricer(day: string) {
  const [setting, rates] = await Promise.all([db.setting.findUnique({ where: { id: 1 }, select: { weekendDays: true } }), db.roomRate.findMany({ where: { date: day } })]);
  const weekendDays = (setting?.weekendDays ?? "5,6").split(",").filter(Boolean).map(Number);
  return (room: { id: number; dailyPrice: number; weekendPrice: number }) => nightlyPrices({ from: day, to: addDays(day, 1), room, rates: rates.filter((r) => r.roomId === room.id), weekendDays })[0];
}

/** Giá khách đang trả: theo tháng, hoặc giá của đêm nay (ở quá ngày thì lấy đêm cuối). `nights` xếp theo ngày. */
export function payingPrice(stay: Stay, day: string) {
  if (stay.type === "LONG_TERM") return { price: rentAt(stay, monthOf(day)), unit: "tháng" };
  const night = stay.nights.find((n) => n.date === day) ?? stay.nights.at(-1);
  return night ? { price: night.price, unit: "đêm" } : null;
}

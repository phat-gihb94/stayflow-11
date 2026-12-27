import { z } from "zod";
import { compareBill, isOverPrice, usageMonth, type Collected } from "@/lib/electric";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { formatMonth } from "@/lib/rent";
import { parse, STALE, zMoney } from "@/lib/validate";
import { audit } from "./audit";
import { latestAverage, listUtilityBills } from "./invoices";
import { round2, usageSegments } from "./readings";

/** Tiền điện đã đưa vào phiếu của khách dài hạn, gom theo tháng dùng điện. Sửa số tiền trên phiếu thì số ở đây đổi theo. */
async function collectedByMonth() {
  const bookings = await db.booking.findMany({
    where: { type: "LONG_TERM", invoices: { some: { status: { not: "VOID" } } } },
    select: { readings: true, invoices: { where: { status: { not: "VOID" } }, select: { id: true, items: { where: { type: "ELECTRIC" } } } } },
  });
  const months = new Map<string, Collected>();
  for (const b of bookings) {
    const items = b.invoices.flatMap((i) => i.items.map((x) => ({ ...x, invoiceId: i.id })));
    for (const s of usageSegments(b.readings)) {
      if (s.utility !== "electric" || s.invoiceId === null) continue;
      const at = items.findIndex((i) => i.invoiceId === s.invoiceId && i.oldReading === s.oldReading && i.newReading === s.newReading);
      if (at < 0) continue;
      const [item] = items.splice(at, 1);
      const key = usageMonth(s.from, s.to);
      const sum = months.get(key) ?? { lines: 0, usage: 0, amount: 0 };
      months.set(key, { lines: sum.lines + 1, usage: round2(sum.usage + item.quantity), amount: sum.amount + item.amount });
    }
  }
  return months;
}

/** Các hóa đơn điện nước cả tòa; hóa đơn điện kèm phần so với tiền đã tính cho khách. */
export async function billsWithCheck(actor: Actor) {
  assertCan(actor, "operate");
  const [bills, months] = await Promise.all([listUtilityBills(actor), collectedByMonth()]);
  return bills.map((b) => {
    const collected = b.type === "ELECTRIC" ? months.get(`${b.year}-${String(b.month).padStart(2, "0")}`) : undefined;
    return { ...b, check: collected ? { ...collected, ...compareBill(b, collected) } : null };
  });
}

/** Cảnh báo cho trang tổng quan. Người chỉ xem không cần thấy. */
export async function electricAlert(actor: Actor) {
  assertCan(actor, "operate");
  const [setting, average] = await Promise.all([db.setting.findUnique({ where: { id: 1 }, select: { electricUnitPrice: true } }), latestAverage("ELECTRIC")]);
  const price = setting?.electricUnitPrice ?? null;
  return isOverPrice(price, average) ? { price: price!, average: average! } : null;
}

/** Lấy giá bình quân của hóa đơn gần nhất làm giá thu. Chỉ dùng để đặt lần đầu hoặc hạ giá: tăng giá phải báo khách trước nên làm ở Cấu hình. */
export async function applySuggestedPrice(actor: Actor, raw: unknown) {
  assertCan(actor, "settings");
  const { price } = parse(z.object({ price: zMoney }), raw);
  await db.$transaction(async (tx) => {
    const [setting, average] = await Promise.all([tx.setting.findUniqueOrThrow({ where: { id: 1 } }), latestAverage("ELECTRIC", tx)]);
    // Giá trên màn hình phải đúng với hóa đơn lúc bấm.
    if (!average || average.price !== price) throw new AppError(STALE);
    const old = setting.electricUnitPrice;
    if (old !== null && old <= price) throw new AppError("Giá đang thu không cao hơn hóa đơn. Muốn tăng giá, hãy báo khách trước rồi sửa ở Cấu hình.");
    await tx.setting.update({ where: { id: 1 }, data: { electricUnitPrice: price, version: { increment: 1 } } });
    await audit(tx, actor, {
      action: "UPDATE",
      entity: "Setting",
      entityId: 1,
      summary: `Đổi giá điện ${old === null ? "" : `từ ${formatVnd(old)} `}thành ${formatVnd(price)}/kWh theo hóa đơn điện tháng ${formatMonth(average.month)}`,
    });
  });
}

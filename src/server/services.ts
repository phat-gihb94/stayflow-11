import { z } from "zod";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { SERVICE_UNIT, type ServiceUnit } from "@/lib/labels";
import { formatAmount, formatReading, formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { parse, STALE, zCheck, zId, zMoney, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import type { Period } from "./reports";

const zPrice = zMoney.refine((v) => v > 0, "Giá phải lớn hơn 0.");
const serviceSchema = z.object({
  name: zText(80).refine((v) => v !== "", "Hãy nhập tên dịch vụ."),
  nameEn: zText(80),
  unit: z.enum(Object.keys(SERVICE_UNIT) as ServiceUnit[], "Hãy chọn đơn vị."),
  price: zPrice,
});

export async function listServices(actor: Actor) {
  assertCan(actor, "operate");
  const rows = await db.service.findMany({ orderBy: [{ isActive: "desc" }, { id: "asc" }] });
  return rows.map((s) => ({ ...s, unit: s.unit as ServiceUnit }));
}
export type ServiceItem = Awaited<ReturnType<typeof listServices>>[number];

export async function addService(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const data = parse(serviceSchema, raw);
  await db.$transaction(async (tx) => {
    const s = await tx.service.create({ data });
    await audit(tx, actor, { action: "CREATE", entity: "Service", entityId: s.id, summary: `Thêm dịch vụ ${s.name}, ${formatVnd(s.price)}/${SERVICE_UNIT[data.unit][0]}` });
  });
}

/** Đổi giá chỉ áp dụng cho lần ghi sau. Khoản đã ghi giữ số lượng và đơn giá lúc đó. */
export async function updateService(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { id, version, selling } = parse(z.object({ id: zId, version: zVersion, selling: zCheck }), raw);
  const data = { ...parse(serviceSchema, raw), isActive: selling };
  await db.$transaction(async (tx) => {
    const before = await tx.service.findUnique({ where: { id } });
    const { count } = await tx.service.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
    if (!before || count === 0) throw new AppError(STALE);
    await audit(tx, actor, { action: "UPDATE", entity: "Service", entityId: id, summary: `Sửa dịch vụ ${data.name}, ${formatVnd(data.price)}/${SERVICE_UNIT[data.unit][0]}${selling ? "" : ", ngừng bán"}`, before, after: data });
  });
}

const zQuantity = z
  .string("Hãy nhập số lượng.")
  .trim()
  .refine((v) => /^\d{1,4}([.,]\d{1,2})?$/.test(v), "Nhập như 2 hoặc 1,5.")
  .transform((v) => Number(v.replace(",", ".")))
  .refine((v) => v > 0, "Số lượng phải lớn hơn 0.");

/** Ghi dịch vụ vào booking: chốt tên, số lượng và đơn giá tại lúc này. */
export async function chargeService(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, serviceId: zId, quantity: zQuantity, unitPrice: zPrice }), raw);
  await db.$transaction(async (tx) => {
    const [b, s] = await Promise.all([
      tx.booking.findUnique({ where: { id: input.bookingId }, include: { primaryGuest: { select: { fullName: true } }, room: { select: { roomNumber: true } } } }),
      tx.service.findUnique({ where: { id: input.serviceId } }),
    ]);
    if (!b) throw new AppError("Không tìm thấy booking.");
    if (b.status === "CANCELLED" || b.status === "NO_SHOW") throw new AppError("Booking này đã hủy.");
    if (!s || !s.isActive) throw new AppError("Dịch vụ này đã ngừng bán.", { serviceId: "Hãy chọn dịch vụ khác." });
    const amount = Math.round(input.quantity * input.unitPrice);
    const [vi, one, many] = SERVICE_UNIT[s.unit as ServiceUnit];
    const price = formatAmount(input.unitPrice);
    const description = `${s.name}: ${formatReading(input.quantity)} ${vi} x ${price}`;
    const descriptionEn = s.nameEn && `${s.nameEn}: ${input.quantity} ${input.quantity === 1 ? one : many} x ${price.replace(/\./g, ",")}`;
    await tx.bookingExtra.create({ data: { ...input, type: "SERVICE", description, descriptionEn, amount, date: today() } });
    await audit(tx, actor, { action: "EXTRA", entity: "Booking", entityId: b.id, summary: `Dịch vụ ${description} = ${formatVnd(amount)} cho ${b.code} (${b.primaryGuest.fullName}, ${b.room.roomNumber})` });
  });
}

/** Mỗi dịch vụ đã bán bao nhiêu trong kỳ, theo ngày ghi. Không tính booking đã hủy. */
export async function serviceSales(actor: Actor, { from, to }: Pick<Period, "from" | "to">) {
  assertCan(actor, "view");
  const rows = await db.bookingExtra.findMany({
    where: { serviceId: { not: null }, date: { gte: from, lt: to }, booking: { status: { notIn: ["CANCELLED", "NO_SHOW"] } } },
    select: { quantity: true, amount: true, service: { select: { id: true, name: true, unit: true } } },
  });
  const sales = new Map<number, { name: string; unit: string; quantity: number; times: number; amount: number }>();
  for (const { service, quantity, amount } of rows) {
    if (!service) continue;
    const s = sales.get(service.id) ?? { name: service.name, unit: SERVICE_UNIT[service.unit as ServiceUnit][0], quantity: 0, times: 0, amount: 0 };
    sales.set(service.id, { ...s, quantity: Math.round((s.quantity + quantity) * 100) / 100, times: s.times + 1, amount: s.amount + amount });
  }
  return [...sales.values()].sort((a, b) => b.amount - a.amount);
}

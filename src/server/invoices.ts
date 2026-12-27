import { z } from "zod";
import { addDays, formatDay, today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { isOverPrice } from "@/lib/electric";
import { formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { formatMonth, formatPeriod, isMonth, LIVE_RENEWALS, monthEnd, monthOf, monthsOfStay, monthStart, nightsInMonth, rentAt, rentPercent, shiftMonth } from "@/lib/rent";
import { parse, STALE, zCheck, zDay, zId, zMoney, zReading, zText, zVersion } from "@/lib/validate";
import type { InvoiceItemType, InvoiceStatus } from "@/generated/prisma/client";
import { audit } from "./audit";
import { openMonthly, round2, saveMonthlyReading, usageSegments, UTILITIES } from "./readings";
import { tiersOf } from "./settings";

export type Line = {
  type: InvoiceItemType;
  description: string;
  descriptionEn?: string;
  month?: string;
  quantity: number;
  unitPrice: number;
  amount: number;
  oldReading?: number;
  newReading?: number;
};
export const sumLines = (lines: { amount: number }[]) => lines.reduce((sum, l) => sum + l.amount, 0);
export const signedExtra = (e: { type: InvoiceItemType; amount: number }) => (e.type === "DISCOUNT" ? -e.amount : e.amount);

/** Đã thu ròng của phiếu: thu trừ hoàn, bỏ các dòng đã hủy. */
export const netPaid = (payments: { direction: "IN" | "REFUND"; amount: number; voidedAt: Date | null }[]) =>
  payments.reduce((sum, p) => (p.voidedAt ? sum : sum + (p.direction === "IN" ? p.amount : -p.amount)), 0);

const LIVE = { status: { not: "VOID" } } as const;
const forBilling = {
  room: { select: { roomNumber: true } },
  primaryGuest: { select: { fullName: true } },
  fees: { where: { isActive: true }, orderBy: { id: "asc" } },
  extras: { where: { invoiceId: null }, orderBy: { id: "asc" } },
  readings: true,
  renewals: LIVE_RENEWALS,
  invoices: { where: LIVE, include: { items: { where: { type: "ROOM" } } }, orderBy: { id: "asc" } },
} as const;

const loadForBilling = (tx: Pick<Tx, "booking">, id: number) => tx.booking.findUniqueOrThrow({ where: { id }, include: forBilling });
type Billing = Awaited<ReturnType<typeof loadForBilling>>;
type Prices = { electricUnitPrice: number | null; waterUnitPrice: number | null; oddMonthTiers: string };
const settingOf = (tx: Pick<Tx, "setting">) => tx.setting.findUniqueOrThrow({ where: { id: 1 } });

// ───────────── Tính các dòng của phiếu ─────────────

/**
 * Tiền phòng tới hết tháng `through`. So phần trăm nên tính với phần trăm ĐÃ tính của từng tháng,
 * nên tháng bị bỏ sót được thu bù, và đổi ngày sau khi đã lập phiếu sinh ra dòng điều chỉnh.
 * So theo phần trăm chứ không theo tiền: đổi giá hoặc sửa tay số tiền không làm tính lại tháng cũ.
 */
function rentLines(b: Billing, through: string, setting: Prices): Line[] {
  const billed = new Map<string, { percent: number; unitPrice: number }>();
  for (const inv of b.invoices)
    for (const i of inv.items)
      if (i.month) billed.set(i.month, { percent: (billed.get(i.month)?.percent ?? 0) + Math.round(i.quantity * 100), unitPrice: i.unitPrice });
  const months = new Set([...monthsOfStay(b.checkInDate, b.checkOutDate).filter((m) => m <= through), ...billed.keys()]);
  const lines: Line[] = [];
  for (const month of [...months].sort()) {
    const expected = rentPercent(month, b.checkInDate, b.checkOutDate, tiersOf(setting));
    const before = billed.get(month);
    const percent = expected - (before?.percent ?? 0);
    if (percent === 0) continue;
    const unitPrice = before?.unitPrice ?? rentAt(b, month);
    const nights = nightsInMonth(month, b.checkInDate, b.checkOutDate);
    const detail = before ? ` (điều chỉnh từ ${before.percent}% thành ${expected}%, ở ${nights} đêm)` : expected < 100 ? ` (${nights} đêm, tính ${expected}%)` : "";
    lines.push({ type: "ROOM", description: `Tiền phòng tháng ${formatMonth(month)}${detail}`, month, quantity: percent / 100, unitPrice, amount: Math.round((unitPrice * percent) / 100) });
    if (!before) for (const f of b.fees) lines.push(feeLine(f, month, expected));
  }
  return lines;
}

const feeLine = (f: { name: string; amount: number }, month: string, percent: number): Line => ({
  type: "SERVICE",
  description: `${f.name} tháng ${formatMonth(month)}${percent < 100 ? ` (tính ${percent}%)` : ""}`,
  month,
  quantity: percent / 100,
  unitPrice: f.amount,
  amount: Math.round((f.amount * percent) / 100),
});

const UTILITY = {
  electric: { type: "ELECTRIC", label: "Điện", price: "electricUnitPrice" },
  water: { type: "WATER", label: "Nước", price: "waterUnitPrice" },
} as const;

function utilityLines(b: Billing, setting: Prices, roomNumbers: Map<number, string>, exceptReadingId?: number): Line[] {
  return usageSegments(b.readings)
    .filter((s) => s.invoiceId === null && s.readingId !== exceptReadingId)
    .map((s) => {
      const { type, label, price } = UTILITY[s.utility];
      const unitPrice = setting[price];
      if (unitPrice === null) throw new AppError(`Chưa có giá ${label.toLowerCase()}. Quản lý cần nhập ở Cấu hình trước.`);
      const quantity = round2(s.newReading - s.oldReading);
      return {
        type,
        description: `${label} ${roomNumbers.get(s.roomId)}, ${formatDay(s.from)} đến ${formatDay(s.to)}`,
        quantity,
        unitPrice,
        amount: Math.round(quantity * unitPrice),
        oldReading: s.oldReading,
        newReading: s.newReading,
      };
    });
}

const extraLines = (b: Billing): Line[] =>
  b.extras.map((e) => ({ type: e.type, description: e.description, descriptionEn: e.descriptionEn, quantity: e.quantity, unitPrice: e.unitPrice ?? signedExtra(e), amount: signedExtra(e) }));

const roomNames = async (tx: Pick<Tx, "room">) => new Map((await tx.room.findMany({ select: { id: true, roomNumber: true } })).map((r) => [r.id, r.roomNumber]));

// ───────────── Lập phiếu ─────────────

async function nextNumber(tx: Tx) {
  const t = today();
  const prefix = `HD${t.slice(2, 4)}${t.slice(5, 7)}`;
  const last = await tx.invoice.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: "desc" }, select: { number: true } });
  return `${prefix}${String(last ? Number(last.number.slice(prefix.length)) + 1 : 1).padStart(3, "0")}`;
}

const statusOf = (total: number, paid: number): InvoiceStatus => (paid === total ? "PAID" : paid !== 0 ? "PARTIAL" : "UNPAID");

/** Gọi sau mỗi lần thu, hoàn, hủy khoản thu hoặc sửa số tiền. */
export async function syncInvoice(tx: Tx, id: number) {
  const inv = await tx.invoice.findUniqueOrThrow({ where: { id }, include: { items: true, payments: true } });
  if (inv.status === "VOID") return;
  const total = sumLines(inv.items);
  await tx.invoice.update({ where: { id }, data: { total, status: statusOf(total, netPaid(inv.payments)), version: { increment: 1 } } });
}

async function createInvoice(tx: Tx, actor: Actor, b: Billing, opt: { month: string | null; dueDate: string }) {
  // Phát hiện hư hỏng sau phiếu cuối thì lập thêm phiếu nữa. Không sợ trùng vì phiếu chỉ gồm khoản chưa tính.
  const finals = b.invoices.filter((i) => i.month === null).length;
  const liveKey = `${b.id}:${opt.month ?? `FINAL${finals || ""}`}`;
  if (await tx.invoice.findUnique({ where: { liveKey } }))
    throw new AppError(`${b.primaryGuest.fullName} (${b.room.roomNumber}) đã có phiếu ${opt.month ? `tháng ${formatMonth(opt.month)}` : "cuối. Hãy tải lại trang"}.`);
  const setting = await settingOf(tx);
  const through = opt.month ?? "9999-12";
  const lines = [...rentLines(b, through, setting), ...utilityLines(b, setting, await roomNames(tx)), ...extraLines(b)];
  if (lines.length === 0) return null;
  const months = lines.filter((l) => l.type === "ROOM").map((l) => l.month!);
  const first = months[0] ?? opt.month ?? monthOf(b.checkOutDate);
  const last = months.at(-1) ?? first;
  const total = sumLines(lines);
  const periodEnd = [monthEnd(last), b.checkOutDate].sort()[0];
  const periodStart = [[monthStart(first), b.checkInDate].sort().at(-1)!, addDays(periodEnd, -1)].sort()[0];
  const invoice = await tx.invoice.create({
    data: {
      number: await nextNumber(tx),
      bookingId: b.id,
      title: opt.month ? `Phiếu báo tiền tháng ${formatMonth(opt.month)}` : "Phiếu quyết toán trả phòng",
      month: opt.month,
      liveKey,
      periodStart,
      periodEnd,
      total,
      status: statusOf(total, 0),
      dueDate: opt.dueDate,
      items: { create: lines },
    },
  });
  await tx.utilityReading.updateMany({ where: { bookingId: b.id, invoiceId: null, kind: { in: ["MONTHLY", "MOVE_OUT", "METER_OLD_END"] } }, data: { invoiceId: invoice.id } });
  await tx.bookingExtra.updateMany({ where: { bookingId: b.id, invoiceId: null }, data: { invoiceId: invoice.id } });
  await audit(tx, actor, { action: "CREATE", entity: "Invoice", entityId: invoice.id, summary: `Lập phiếu ${invoice.number} cho ${b.primaryGuest.fullName} (${b.room.roomNumber}): ${formatVnd(total)}`, after: lines });
  return invoice;
}

/** Phiếu tháng đầu, thu ngay khi nhận phòng. Gọi trong giao dịch nhận phòng, hoặc trước đó để khách trả trước. */
export async function createFirstInvoice(tx: Tx, actor: Actor, bookingId: number) {
  const b = await loadForBilling(tx, bookingId);
  const month = monthOf([b.checkInDate, today()].sort().at(-1)!);
  if (b.invoices.some((i) => i.month === month)) return null;
  return createInvoice(tx, actor, b, { month, dueDate: [b.checkInDate, today()].sort().at(-1)! });
}

export async function createFirstInvoiceNow(actor: Actor, bookingId: number) {
  assertCan(actor, "operate");
  return db.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: bookingId } });
    if (!b || b.type !== "LONG_TERM" || !["CONFIRMED", "CHECKED_IN"].includes(b.status)) throw new AppError("Chỉ lập được cho booking dài hạn đang mở.");
    const invoice = await createFirstInvoice(tx, actor, bookingId);
    if (!invoice) throw new AppError("Phiếu này đã được lập.");
    return invoice;
  });
}

export async function createFinalInvoice(actor: Actor, bookingId: number) {
  assertCan(actor, "operate");
  return db.$transaction(async (tx) => {
    const b = await loadForBilling(tx, bookingId);
    if (b.type !== "LONG_TERM" || b.status !== "CHECKED_OUT") throw new AppError("Chỉ lập phiếu cuối sau khi khách dài hạn trả phòng.");
    const invoice = await createInvoice(tx, actor, b, { month: null, dueDate: today() });
    if (!invoice) throw new AppError("Không còn khoản nào cần tính.");
    return invoice;
  });
}

/** Các khoản chưa vào phiếu nào của khách đã trả phòng. */
export async function unbilledLines(tx: Pick<Tx, "booking" | "setting" | "room">, bookingId: number) {
  const [b, setting] = await Promise.all([loadForBilling(tx, bookingId), settingOf(tx)]);
  return [...rentLines(b, "9999-12", setting), ...utilityLines(b, setting, await roomNames(tx)), ...extraLines(b)];
}

// ───────────── Chốt hằng tháng ─────────────

/** Cuối tháng thì chốt cho tháng sau. */
export const defaultCloseMonth = (day = today()) => (Number(day.slice(8)) >= 25 ? shiftMonth(monthOf(day), 1) : monthOf(day));

function assertCloseMonth(month: unknown): asserts month is string {
  const now = monthOf(today());
  if (!isMonth(month) || month > shiftMonth(now, 1) || month < shiftMonth(now, -12)) throw new AppError("Chỉ chốt được từ 12 tháng trước đến tháng sau.");
}

export async function getCloseSheet(actor: Actor, month: string) {
  assertCan(actor, "operate");
  assertCloseMonth(month);
  const [setting, names, bookings, bill] = await Promise.all([
    settingOf(db),
    roomNames(db),
    db.booking.findMany({
      where: { type: "LONG_TERM", status: "CHECKED_IN", checkInDate: { lt: monthEnd(month) }, checkOutDate: { gt: monthStart(month) } },
      include: forBilling,
      orderBy: { room: { roomNumber: "asc" } },
    }),
    latestAverage("ELECTRIC"),
  ]);
  const missingPrice = setting.electricUnitPrice === null || setting.waterUnitPrice === null;
  const rows = bookings.map((b) => {
    const base = { bookingId: b.id, code: b.code, roomNumber: b.room.roomNumber, guestName: b.primaryGuest.fullName };
    const invoice = b.invoices.find((i) => i.month === month);
    if (invoice) return { ...base, invoice: { id: invoice.id, number: invoice.number, total: invoice.total } };
    const open = openMonthly(b.readings);
    const segments = usageSegments(b.readings).filter((s) => s.readingId !== open?.id);
    const previous = Object.fromEntries(
      UTILITIES.map((u) => {
        const last = b.readings
          .filter((r) => r.id !== open?.id && r.roomId === b.roomId && r[u] !== null)
          .sort((x, y) => x.readDate.localeCompare(y.readDate) || x.id - y.id)
          .at(-1);
        const usage = segments.filter((s) => s.utility === u && s.roomId === b.roomId).at(-1);
        return [u, { value: last?.[u] ?? null, date: last?.readDate ?? null, usage: usage ? round2(usage.newReading - usage.oldReading) : null }];
      }),
    ) as Record<(typeof UTILITIES)[number], { value: number | null; date: string | null; usage: number | null }>;
    const lines = [...rentLines(b, month, setting), ...(missingPrice ? [] : utilityLines(b, setting, names, open?.id)), ...extraLines(b)];
    return { ...base, invoice: null, lines: lines.map(({ description, amount }) => ({ description, amount })), previous, open: open && { electric: open.electric, water: open.water } };
  });
  const due = [`${month}-05`, today()].sort().at(-1)!;
  return { month, rows, missingPrice, prices: { electric: setting.electricUnitPrice, water: setting.waterUnitPrice }, average: bill, defaults: { readDate: today(), dueDate: due } };
}

const closeSchema = z.object({
  month: z.string(),
  acceptOverPrice: zCheck,
  readDate: zDay.refine((v) => v <= today(), "Không chọn ngày trong tương lai."),
  dueDate: zDay,
  rows: z.record(z.string(), z.unknown()),
});
const closeRow = z.object({ chosen: zCheck, acceptJump: zCheck, electric: z.unknown().optional(), water: z.unknown().optional() });

/** Tất cả hoặc không: một phòng sai thì không phiếu nào được lập. */
export async function createMonthlyInvoices(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(closeSchema, raw);
  const { month } = input;
  assertCloseMonth(month);
  const chosen = Object.entries(input.rows).flatMap(([key, value]) => {
    const row = parse(closeRow, value);
    return row.chosen ? [{ bookingId: Number(key), field: `rows.${key}`, ...row }] : [];
  });
  if (chosen.length === 0) throw new AppError("Hãy chọn ít nhất một phòng.");
  const fieldErrors: Record<string, string> = {};
  const rows = chosen.map((r) => {
    const read = (u: "electric" | "water") => {
      const v = zReading.safeParse(r[u]);
      if (!v.success) fieldErrors[`${r.field}.${u}`] = v.error.issues[0].message;
      return v.data ?? 0;
    };
    return { ...r, electric: read("electric"), water: read("water") };
  });
  if (Object.keys(fieldErrors).length) throw new AppError("Hãy nhập đủ chỉ số của các phòng đã chọn.", fieldErrors);
  return db.$transaction(async (tx) => {
    const [setting, bill] = await Promise.all([settingOf(tx), latestAverage("ELECTRIC", tx)]);
    if (isOverPrice(setting.electricUnitPrice, bill) && !input.acceptOverPrice)
      throw new AppError(`Giá điện đang thu cao hơn giá trên hóa đơn điện (${formatVnd(bill!.price)}/kWh). Hãy hạ giá, hoặc tick vào ô vẫn lập phiếu.`, { acceptOverPrice: "Cần xác nhận." });
    const created: number[] = [];
    for (const r of rows) {
      const b = await tx.booking.findUnique({ where: { id: r.bookingId }, include: { room: true } });
      if (!b || b.type !== "LONG_TERM" || b.status !== "CHECKED_IN" || b.checkInDate >= monthEnd(month) || b.checkOutDate <= monthStart(month))
        throw new AppError("Có booking không còn thuộc kỳ này. Hãy tải lại trang.");
      await saveMonthlyReading(tx, { bookingId: b.id, roomId: b.roomId, readDate: input.readDate, electric: r.electric, water: r.water, acceptJump: r.acceptJump, field: r.field });
      const invoice = await createInvoice(tx, actor, await loadForBilling(tx, b.id), { month, dueDate: input.dueDate });
      if (invoice) created.push(invoice.id);
    }
    return created;
  });
}

// ───────────── Sửa và hủy phiếu ─────────────

export async function changeItemAmount(actor: Actor, raw: unknown) {
  assertCan(actor, "void");
  const input = parse(z.object({ itemId: zId, version: zVersion, amount: zMoney, reason: zText(200) }), raw);
  if (!input.reason) throw new AppError("Hãy nhập lý do.", { reason: "Cần lý do." });
  await db.$transaction(async (tx) => {
    const item = await tx.invoiceItem.findUnique({ where: { id: input.itemId }, include: { invoice: true } });
    if (!item || item.invoice.status === "VOID") throw new AppError("Phiếu này đã hủy.");
    if (item.invoice.version !== input.version) throw new AppError(STALE);
    // Dòng âm (giảm giá, điều chỉnh giảm) giữ nguyên dấu; người dùng chỉ nhập số tiền.
    const amount = item.amount < 0 || (item.amount === 0 && item.unitPrice * item.quantity < 0) ? -input.amount : input.amount;
    if (amount === item.amount) throw new AppError("Số tiền chưa thay đổi.");
    await tx.invoiceItem.update({ where: { id: item.id }, data: { amount, note: input.reason } });
    await syncInvoice(tx, item.invoiceId);
    await audit(tx, actor, { action: "UPDATE", entity: "Invoice", entityId: item.invoiceId, summary: `Sửa phiếu ${item.invoice.number}, ${item.description}: ${formatVnd(item.amount)} → ${formatVnd(amount)}. Lý do: ${input.reason}` });
  });
}

/** Trả lại chỉ số và phụ thu về trạng thái chưa tính, để lập phiếu khác. */
export async function voidInvoicesIn(tx: Tx, actor: Actor, ids: number[], reason: string) {
  const invoices = await tx.invoice.findMany({ where: { id: { in: ids }, ...LIVE } });
  const invoiceId = { in: invoices.map((i) => i.id) };
  await tx.utilityReading.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
  await tx.bookingExtra.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
  await tx.invoice.updateMany({ where: { id: invoiceId }, data: { status: "VOID", liveKey: null, voidReason: reason, version: { increment: 1 } } });
  for (const i of invoices) await audit(tx, actor, { action: "VOID", entity: "Invoice", entityId: i.id, summary: `Hủy phiếu ${i.number}: ${reason}` });
}

export async function voidInvoice(actor: Actor, raw: unknown) {
  assertCan(actor, "void");
  const input = parse(z.object({ id: zId, version: zVersion, reason: zText(200) }), raw);
  if (!input.reason) throw new AppError("Hãy nhập lý do.", { reason: "Cần lý do." });
  await db.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id: input.id }, include: { payments: true } });
    if (!inv || inv.status === "VOID") throw new AppError("Phiếu này đã hủy.");
    if (inv.version !== input.version) throw new AppError(STALE);
    if (inv.payments.some((p) => !p.voidedAt)) throw new AppError("Phiếu đã có khoản thu. Hãy hủy khoản thu trước.");
    // Phiếu sau đã tính tiếp từ chỉ số và số tháng của phiếu này, hủy phiếu giữa sẽ làm lệch.
    const newer = await tx.invoice.findFirst({ where: { bookingId: inv.bookingId, id: { gt: inv.id }, ...LIVE } });
    if (newer) throw new AppError(`Hãy hủy phiếu mới hơn (${newer.number}) trước.`);
    await voidInvoicesIn(tx, actor, [inv.id], input.reason);
  });
}

// ───────────── Xem ─────────────

export async function getInvoice(actor: Actor, id: number) {
  assertCan(actor, "operate");
  if (!Number.isInteger(id)) return null;
  const inv = await db.invoice.findUnique({
    where: { id },
    include: {
      items: { orderBy: { id: "asc" } },
      payments: { orderBy: { id: "asc" }, include: { receivedBy: { select: { fullName: true } } } },
      booking: { select: { id: true, code: true, status: true, room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } },
    },
  });
  if (!inv) return null;
  const paid = netPaid(inv.payments);
  return { ...inv, paid, due: inv.status === "VOID" ? 0 : inv.total - paid, period: formatPeriod(inv.periodStart, inv.periodEnd) };
}

export async function listInvoices(actor: Actor, month: string) {
  assertCan(actor, "operate");
  const rows = await db.invoice.findMany({
    where: { OR: [{ month }, { month: null, periodEnd: { gt: monthStart(month), lte: monthEnd(month) } }] },
    orderBy: [{ booking: { room: { roomNumber: "asc" } } }, { id: "asc" }],
    include: { payments: true, booking: { select: { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } } },
  });
  return rows.map(({ payments, ...i }) => ({ ...i, paid: netPaid(payments) }));
}

// ───────────── Hóa đơn điện nước của cả tòa ─────────────

export async function latestAverage(type: "ELECTRIC" | "WATER", tx: Pick<Tx, "utilityBill"> = db) {
  const bill = await tx.utilityBill.findFirst({ where: { type }, orderBy: [{ year: "desc" }, { month: "desc" }] });
  return bill && { month: `${bill.year}-${String(bill.month).padStart(2, "0")}`, price: Math.floor(bill.totalAmount / bill.totalUsage) };
}

export async function saveUtilityBill(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ month: z.string().refine(isMonth, "Hãy chọn tháng."), type: z.enum(["ELECTRIC", "WATER"]), totalUsage: zReading.refine((v) => v > 0, "Phải lớn hơn 0."), totalAmount: zMoney.refine((v) => v > 0, "Phải lớn hơn 0.") }), raw);
  const [year, month] = input.month.split("-").map(Number);
  const data = { totalUsage: input.totalUsage, totalAmount: input.totalAmount };
  await db.$transaction(async (tx) => {
    const key = { year_month_type: { year, month, type: input.type } };
    const before = await tx.utilityBill.findUnique({ where: key });
    await tx.utilityBill.upsert({ where: key, create: { year, month, type: input.type, ...data }, update: data });
    await audit(tx, actor, { action: "UPDATE", entity: "UtilityBill", summary: `Nhập hóa đơn ${input.type === "ELECTRIC" ? "điện" : "nước"} cả tòa tháng ${formatMonth(input.month)}: ${formatVnd(data.totalAmount)}`, before, after: data });
  });
}

export async function listUtilityBills(actor: Actor) {
  assertCan(actor, "operate");
  const rows = await db.utilityBill.findMany({ orderBy: [{ year: "desc" }, { month: "desc" }, { type: "asc" }], take: 24 });
  return rows.map((b) => ({ ...b, average: Math.floor(b.totalAmount / b.totalUsage) }));
}

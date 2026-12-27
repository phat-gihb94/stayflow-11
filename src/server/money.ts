import { randomUUID } from "node:crypto";
import { z } from "zod";
import { addDays, formatDay, today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { DEPOSIT_ENTRY, EXTRA_TYPES, ITEM_TYPE, MANUAL_METHODS, PAYMENT_METHOD } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import { assertCan, can, type Actor } from "@/lib/permissions";
import { LIVE_RENEWALS, monthOf, rentAt } from "@/lib/rent";
import { parse, zDay, zId, zMoney, zText } from "@/lib/validate";
import type { DepositEntryType } from "@/generated/prisma/client";
import { audit } from "./audit";
import { listServices } from "./services";
import { netPaid, signedExtra, syncInvoice, unbilledLines, voidInvoicesIn } from "./invoices";

const MAX_BACKDATE = 366;
export const zManualMethod = z.enum(MANUAL_METHODS, "Hãy chọn hình thức.");
const zPaidDay = zDay
  .refine((v) => v <= today(), "Không chọn ngày trong tương lai.")
  .refine((v) => v >= addDays(today(), -MAX_BACKDATE), "Ngày này đã quá xa.");
const zPositive = zMoney.refine((v) => v > 0, "Số tiền phải lớn hơn 0.");
const zReason = zText(200).refine((v) => v !== "", "Hãy nhập lý do.");

// ───────────── Số dư ─────────────

const forBalance = {
  room: { select: { roomNumber: true } },
  primaryGuest: { select: { fullName: true } },
  nights: true,
  renewals: LIVE_RENEWALS,
  extras: { orderBy: { id: "asc" } },
  payments: { orderBy: { id: "asc" }, include: { receivedBy: { select: { fullName: true } } } },
  depositEntries: { orderBy: { id: "asc" } },
  invoices: { orderBy: { id: "asc" }, include: { payments: true } },
} as const;
const load = (tx: Pick<Tx, "booking">, id: number) => tx.booking.findUnique({ where: { id }, include: forBalance });
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

export const depositHeld = (entries: { type: DepositEntryType; amount: number; voidedAt: Date | null }[]) =>
  entries.reduce((sum, e) => (e.voidedAt ? sum : sum + (e.type === "RECEIVED" ? e.amount : -e.amount)), 0);

/** due > 0: khách còn nợ. due < 0: cần hoàn cho khách. Tiền cọc không nằm trong due. */
function balanceOf(b: Loaded) {
  const paid = netPaid(b.payments);
  const held = depositHeld(b.depositEntries);
  const closed = b.status === "CANCELLED" || b.status === "NO_SHOW";
  const invoices = b.invoices.map(({ payments, ...i }) => {
    const p = netPaid(payments);
    return { ...i, paid: p, due: i.status === "VOID" ? 0 : i.total - p };
  });
  const extras = b.extras.reduce((sum, e) => sum + signedExtra(e), 0);
  const rooms = b.nights.reduce((sum, n) => sum + n.price, 0);
  // Booking đã hủy: phần không hoàn là tiền giữ lại, không còn nợ gì.
  const total = closed ? paid : b.type === "SHORT_TERM" ? rooms + extras : invoices.reduce((sum, i) => sum + (i.status === "VOID" ? 0 : i.total), 0);
  return { rooms, extras, total, paid, due: total - paid, held, invoices };
}

/** Dùng trong giao dịch, khi trả phòng. */
export async function bookingBalance(tx: Tx, id: number) {
  return balanceOf((await load(tx, id))!);
}

/** Số tiền của nhiều booking cho bảng danh sách. Khách dài hạn chỉ tính các phiếu đã lập. */
export async function moneyOf(actor: Actor, ids: number[]) {
  assertCan(actor, "operate");
  const rows = await db.booking.findMany({ where: { id: { in: ids } }, include: forBalance });
  return new Map(
    rows.map((b) => {
      const { total, paid, due } = balanceOf(b);
      const prices = b.type === "LONG_TERM" ? [rentAt(b, monthOf(today()))] : b.nights.map((n) => n.price);
      return [b.id, { total, paid, due, low: Math.min(...prices), high: Math.max(...prices) }] as const;
    }),
  );
}

export async function getMoney(actor: Actor, bookingId: number) {
  assertCan(actor, "operate");
  const b = await load(db, bookingId);
  if (!b) return null;
  const { payments, depositEntries, extras } = b;
  const balance = balanceOf(b);
  let unbilled: Awaited<ReturnType<typeof unbilledLines>> = [];
  let unbilledError: string | null = null;
  if (b.type === "LONG_TERM" && b.status === "CHECKED_OUT")
    try {
      unbilled = await unbilledLines(db, bookingId);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      unbilledError = e.message;
    }
  const [fees, services] = await Promise.all([db.bookingFee.findMany({ where: { bookingId, isActive: true }, orderBy: { id: "asc" } }), listServices(actor)]);
  return {
    ...balance,
    services: services.filter((s) => s.isActive).map(({ id, name, unit, price }) => ({ id, name, unit, price })),
    extraList: extras, payments, depositEntries, depositRequired: b.depositRequired, unbilled, unbilledError, fees, canVoid: can(actor, "void") };
}

const nameOf = (b: Loaded) => `${b.code} (${b.primaryGuest.fullName}, ${b.room.roomNumber})`;
async function need(tx: Tx, id: number) {
  const b = await load(tx, id);
  if (!b) throw new AppError("Không tìm thấy booking.");
  return b;
}

// ───────────── Thu và hoàn tiền ─────────────

const paymentSchema = z.object({
  bookingId: zId,
  invoiceId: z.preprocess((v) => (v === "" || v == null ? undefined : v), zId.optional()),
  direction: z.enum(["IN", "REFUND"]),
  amount: zPositive,
  method: zManualMethod,
  paidDate: zPaidDay,
  notes: zText(300),
});

export async function recordPayment(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(paymentSchema, raw);
  await db.$transaction(async (tx) => {
    const b = await need(tx, input.bookingId);
    const balance = balanceOf(b);
    const closed = b.status === "CANCELLED" || b.status === "NO_SHOW";
    let { due, paid } = balance;
    let target = nameOf(b);
    if (input.invoiceId) {
      const inv = balance.invoices.find((i) => i.id === input.invoiceId);
      if (!inv || inv.status === "VOID") throw new AppError("Phiếu này không còn hiệu lực.");
      ({ due, paid } = inv);
      target = `phiếu ${inv.number}, ${target}`;
    } else if (b.type === "LONG_TERM" && !closed) throw new AppError("Khách dài hạn: hãy thu tiền theo từng phiếu.");
    if (input.direction === "IN") {
      if (closed) throw new AppError("Booking đã hủy nên không thu thêm được.");
      if (input.amount > due) throw new AppError("Nhiều hơn số còn phải thu.", { amount: due > 0 ? `Còn phải thu ${formatVnd(due)}.` : "Không còn khoản nào phải thu." });
    } else {
      const max = Math.max(paid, -due);
      if (input.amount > max) throw new AppError("Nhiều hơn số đã thu.", { amount: max > 0 ? `Hoàn tối đa ${formatVnd(max)}.` : "Chưa có khoản nào để hoàn." });
    }
    const { invoiceId, ...data } = input;
    const p = await tx.payment.create({ data: { ...data, invoiceId, receivedById: actor.id } });
    if (invoiceId) await syncInvoice(tx, invoiceId);
    await audit(tx, actor, {
      action: input.direction === "IN" ? "PAYMENT" : "REFUND",
      entity: "Payment",
      entityId: p.id,
      summary: `${input.direction === "IN" ? "Thu" : "Hoàn"} ${formatVnd(input.amount)} (${PAYMENT_METHOD[input.method]}, ngày ${formatDay(input.paidDate)}) cho ${target}`,
    });
  });
}

export async function voidPayment(actor: Actor, raw: unknown) {
  assertCan(actor, "void");
  const { id, reason } = parse(z.object({ id: zId, reason: zReason }), raw);
  await db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id } });
    if (!p || p.voidedAt) throw new AppError("Khoản này đã hủy.");
    if (p.settlementId) throw new AppError("Khoản này thuộc lần quyết toán. Hãy dùng Hủy quyết toán.");
    const b = await need(tx, p.bookingId);
    if (b.status === "CANCELLED" || b.status === "NO_SHOW") {
      const rest = netPaid(b.payments.filter((x) => x.id !== id));
      if (rest < 0) throw new AppError("Đã hoàn tiền từ khoản này. Hãy hủy khoản hoàn trước.");
    }
    await tx.payment.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason } });
    if (p.invoiceId) await syncInvoice(tx, p.invoiceId);
    await audit(tx, actor, { action: "VOID", entity: "Payment", entityId: id, summary: `Hủy khoản ${p.direction === "IN" ? "thu" : "hoàn"} ${formatVnd(p.amount)} của ${nameOf(b)}. Lý do: ${reason}` });
  });
}

// ───────────── Phụ thu, giảm giá, phí hằng tháng ─────────────

export async function addExtra(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, type: z.enum(EXTRA_TYPES, "Hãy chọn loại."), description: zText(200), amount: zPositive }), raw);
  await db.$transaction(async (tx) => {
    const b = await need(tx, input.bookingId);
    if (b.status === "CANCELLED" || b.status === "NO_SHOW") throw new AppError("Booking này đã hủy.");
    if (input.type === "DISCOUNT" && b.type === "SHORT_TERM" && input.amount > balanceOf(b).total) throw new AppError("Giảm nhiều hơn tổng tiền.", { amount: `Tối đa ${formatVnd(balanceOf(b).total)}.` });
    const data = { ...input, description: input.description || ITEM_TYPE[input.type], date: today() };
    await tx.bookingExtra.create({ data });
    await audit(tx, actor, { action: "EXTRA", entity: "Booking", entityId: b.id, summary: `${ITEM_TYPE[input.type]} ${formatVnd(input.amount)} cho ${nameOf(b)}: ${data.description}` });
  });
}

export async function removeExtra(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const e = await tx.bookingExtra.findUnique({ where: { id }, include: { booking: true } });
    if (!e) throw new AppError("Khoản này đã được bỏ.");
    if (e.invoiceId) throw new AppError("Khoản này đã vào phiếu. Hãy sửa số tiền trên phiếu.");
    await tx.bookingExtra.delete({ where: { id } });
    await audit(tx, actor, { action: "EXTRA", entity: "Booking", entityId: e.bookingId, summary: `Bỏ khoản ${e.description} ${formatVnd(e.amount)} của ${e.booking.code}`, before: e });
  });
}

export async function addFee(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, name: zText(60).refine((v) => v !== "", "Hãy nhập tên phí."), amount: zPositive }), raw);
  await db.$transaction(async (tx) => {
    const b = await need(tx, input.bookingId);
    if (b.type !== "LONG_TERM" || !["CONFIRMED", "CHECKED_IN"].includes(b.status)) throw new AppError("Chỉ dùng cho khách dài hạn đang mở.");
    await tx.bookingFee.create({ data: input });
    await audit(tx, actor, { action: "FEE", entity: "Booking", entityId: b.id, summary: `Thêm phí hằng tháng ${input.name} ${formatVnd(input.amount)} cho ${nameOf(b)}` });
  });
}

export async function removeFee(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.bookingFee.updateMany({ where: { id, isActive: true }, data: { isActive: false } });
    if (count === 0) throw new AppError("Phí này đã được bỏ.");
    const f = await tx.bookingFee.findUniqueOrThrow({ where: { id }, include: { booking: true } });
    await audit(tx, actor, { action: "FEE", entity: "Booking", entityId: f.bookingId, summary: `Bỏ phí hằng tháng ${f.name} của ${f.booking.code}` });
  });
}

// ───────────── Tiền cọc ─────────────

export async function receiveDeposit(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, amount: zPositive, method: zManualMethod, date: zPaidDay, notes: zText(300) }), raw);
  await db.$transaction(async (tx) => {
    const b = await need(tx, input.bookingId);
    if (b.type !== "LONG_TERM" || !["CONFIRMED", "CHECKED_IN"].includes(b.status)) throw new AppError("Chỉ nhận cọc của khách dài hạn đang mở.");
    const missing = b.depositRequired - depositHeld(b.depositEntries);
    if (input.amount > missing) throw new AppError("Nhiều hơn mức cọc.", { amount: missing > 0 ? `Còn thiếu ${formatVnd(missing)}. Muốn thu nhiều hơn, hãy sửa mức cọc ở mục Giá.` : "Đã đủ cọc." });
    const e = await tx.depositEntry.create({ data: { ...input, type: "RECEIVED" } });
    await audit(tx, actor, { action: "DEPOSIT", entity: "DepositEntry", entityId: e.id, summary: `Nhận cọc ${formatVnd(input.amount)} của ${nameOf(b)}` });
  });
}

export async function voidDeposit(actor: Actor, raw: unknown) {
  assertCan(actor, "void");
  const { id, reason } = parse(z.object({ id: zId, reason: zReason }), raw);
  await db.$transaction(async (tx) => {
    const e = await tx.depositEntry.findUnique({ where: { id } });
    if (!e || e.voidedAt) throw new AppError("Dòng này đã hủy.");
    if (e.settlementId) throw new AppError("Dòng này thuộc lần quyết toán. Hãy dùng Hủy quyết toán.");
    if (e.type !== "RECEIVED") throw new AppError("Chỉ hủy được dòng nhận cọc.");
    const b = await need(tx, e.bookingId);
    if (depositHeld(b.depositEntries.filter((x) => x.id !== id)) < 0) throw new AppError("Tiền cọc này đã được dùng hoặc đã hoàn.");
    await tx.depositEntry.update({ where: { id }, data: { voidedAt: new Date(), voidReason: reason } });
    await audit(tx, actor, { action: "VOID", entity: "DepositEntry", entityId: id, summary: `Hủy dòng ${DEPOSIT_ENTRY[e.type].toLowerCase()} ${formatVnd(e.amount)} của ${nameOf(b)}. Lý do: ${reason}` });
  });
}

/**
 * Quyết toán khi khách dài hạn trả phòng: bù trừ giữa các phiếu, dùng cọc trả phần còn nợ,
 * giữ lại phần quản lý chọn, rồi hoàn phần còn lại. Mọi dòng sinh ra có chung settlementId.
 */
export async function settle(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, forfeit: z.preprocess((v) => (v === "" || v == null ? "0" : v), zMoney), notes: zText(300), method: zManualMethod, date: zPaidDay }), raw);
  return db.$transaction(async (tx) => {
    const b = await need(tx, input.bookingId);
    if (b.type !== "LONG_TERM" || b.status !== "CHECKED_OUT") throw new AppError("Chỉ quyết toán sau khi khách dài hạn trả phòng.");
    if ((await unbilledLines(tx, b.id)).length) throw new AppError("Còn khoản chưa vào phiếu. Hãy lập phiếu cuối trước.");
    const { invoices, held } = balanceOf(b);
    const debts = invoices.filter((i) => i.due > 0).map((i) => ({ id: i.id, left: i.due }));
    const credits = invoices.filter((i) => i.due < 0).map((i) => ({ id: i.id, left: -i.due }));
    if (!debts.length && !credits.length && held === 0) throw new AppError("Không còn gì để quyết toán.");
    if (held === 0 && !credits.length) throw new AppError("Khách không còn tiền cọc. Hãy thu tiền theo phiếu.");

    const settlementId = randomUUID();
    const common = { bookingId: b.id, settlementId, receivedById: actor.id, paidDate: input.date };
    const pay = (invoiceId: number, direction: "IN" | "REFUND", method: "OFFSET" | "DEPOSIT" | (typeof MANUAL_METHODS)[number], amount: number) =>
      tx.payment.create({ data: { ...common, invoiceId, direction, method, amount, notes: "Quyết toán trả phòng" } });
    for (const c of credits)
      for (const d of debts) {
        const amount = Math.min(c.left, d.left);
        if (amount === 0) continue;
        await pay(d.id, "IN", "OFFSET", amount);
        await pay(c.id, "REFUND", "OFFSET", amount);
        c.left -= amount;
        d.left -= amount;
      }
    let deposit = held;
    let applied = 0;
    for (const d of debts) {
      const amount = Math.min(deposit, d.left);
      if (amount === 0) continue;
      await pay(d.id, "IN", "DEPOSIT", amount);
      d.left -= amount;
      deposit -= amount;
      applied += amount;
    }
    if (input.forfeit > deposit) throw new AppError("Giữ lại nhiều hơn phần cọc còn lại.", { forfeit: `Sau khi trừ nợ còn ${formatVnd(deposit)}.` });
    if (input.forfeit > 0 && !input.notes) throw new AppError("Hãy ghi lý do giữ lại cọc.", { notes: "Cần lý do." });
    const entry = (type: DepositEntryType, amount: number, notes: string) =>
      amount > 0 && tx.depositEntry.create({ data: { bookingId: b.id, settlementId, type, amount, date: input.date, method: type === "REFUNDED" ? input.method : "DEPOSIT", notes } });
    await entry("APPLIED", applied, "Quyết toán trả phòng");
    await entry("FORFEITED", input.forfeit, input.notes);
    await entry("REFUNDED", deposit - input.forfeit, "Quyết toán trả phòng");
    let refund = deposit - input.forfeit;
    for (const c of credits)
      if (c.left > 0) {
        await pay(c.id, "REFUND", input.method, c.left);
        refund += c.left;
      }
    for (const i of [...debts, ...credits]) await syncInvoice(tx, i.id);
    const debt = debts.reduce((sum, d) => sum + d.left, 0);
    await audit(tx, actor, {
      action: "SETTLE",
      entity: "Booking",
      entityId: b.id,
      summary: `Quyết toán ${nameOf(b)}: trừ cọc ${formatVnd(applied)}, giữ lại ${formatVnd(input.forfeit)}, hoàn khách ${formatVnd(refund)}${debt ? `, còn nợ ${formatVnd(debt)}` : ""}`,
    });
    return { refund, applied, debt };
  });
}

export async function undoSettlement(actor: Actor, raw: unknown) {
  assertCan(actor, "void");
  const { bookingId, reason } = parse(z.object({ bookingId: zId, reason: zReason }), raw);
  await db.$transaction(async (tx) => {
    const b = await need(tx, bookingId);
    const live = [...b.depositEntries, ...b.payments].filter((x) => x.settlementId && !x.voidedAt);
    if (!live.length) throw new AppError("Booking này chưa quyết toán.");
    const data = { voidedAt: new Date(), voidReason: reason };
    const where = { bookingId, settlementId: { not: null }, voidedAt: null };
    await tx.payment.updateMany({ where, data });
    await tx.depositEntry.updateMany({ where, data });
    for (const i of b.invoices) await syncInvoice(tx, i.id);
    await audit(tx, actor, { action: "VOID", entity: "Booking", entityId: bookingId, summary: `Hủy quyết toán của ${nameOf(b)}. Lý do: ${reason}` });
  });
}

// ───────────── Khi hủy booking ─────────────

const optionalMoney = z.preprocess((v) => (v === "" || v == null ? undefined : v), zMoney.optional());

/** Quản lý phải chọn rõ hoàn bao nhiêu; phần còn lại là tiền giữ lại và tính vào doanh thu. */
export async function closeMoneyOnCancel(tx: Tx, actor: Actor, bookingId: number, raw: unknown) {
  const b = await need(tx, bookingId);
  const paid = netPaid(b.payments);
  const held = depositHeld(b.depositEntries);
  if (paid === 0 && held === 0 && b.invoices.every((i) => i.status === "VOID")) return "";
  const input = parse(z.object({ refund: optionalMoney, refundDeposit: optionalMoney, method: zManualMethod.default("TRANSFER") }), raw);
  const check = (key: "refund" | "refundDeposit", max: number, label: string) => {
    if (max <= 0) return 0;
    const v = input[key];
    if (v === undefined) throw new AppError(`Khách đã trả ${label} ${formatVnd(max)}. Hãy nhập số tiền hoàn lại, nhập 0 nếu giữ hết.`, { [key]: "Hãy nhập số tiền hoàn." });
    if (v > max) throw new AppError("Hoàn nhiều hơn số đã nhận.", { [key]: `Tối đa ${formatVnd(max)}.` });
    return v;
  };
  const refund = check("refund", paid, "tiền phòng");
  const refundDeposit = check("refundDeposit", held, "tiền cọc");
  if (refund > 0)
    await tx.payment.create({ data: { bookingId, direction: "REFUND", amount: refund, method: input.method, paidDate: today(), receivedById: actor.id, notes: "Hoàn tiền khi hủy booking" } });
  const entry = { bookingId, date: today(), notes: "Hủy booking" };
  if (refundDeposit > 0) await tx.depositEntry.create({ data: { ...entry, type: "REFUNDED", amount: refundDeposit, method: input.method } });
  if (held - refundDeposit > 0) await tx.depositEntry.create({ data: { ...entry, type: "FORFEITED", amount: held - refundDeposit, method: "DEPOSIT" } });
  await voidInvoicesIn(tx, actor, b.invoices.map((i) => i.id), "Hủy booking");
  return `. Hoàn khách ${formatVnd(refund + refundDeposit)}, giữ lại ${formatVnd(paid + held - refund - refundDeposit)}`;
}

// ───────────── Công nợ ─────────────

export type Debt = { key: string; bookingId: number; invoiceId: number | null; label: string; roomNumber: string; guestName: string; due: number; dueDate: string; overdue: boolean };

/** Số tiền phải thu (due > 0) và cần hoàn (due < 0) của mọi khách đang ở hoặc đã trả phòng. */
export async function getDebts(actor: Actor, day = today()): Promise<Debt[]> {
  assertCan(actor, "view");
  // Tính bằng SQL vì danh sách khách ngắn hạn cũ sẽ dài dần theo năm.
  const short = await db.$queryRaw<{ id: number | bigint; due: number | bigint }[]>`
    SELECT * FROM (
      SELECT b."id" AS id,
        COALESCE((SELECT SUM(n."price") FROM "BookingNight" n WHERE n."bookingId" = b."id"), 0)
        + COALESCE((SELECT SUM(CASE e."type" WHEN 'DISCOUNT' THEN -e."amount" ELSE e."amount" END) FROM "BookingExtra" e WHERE e."bookingId" = b."id"), 0)
        - COALESCE((SELECT SUM(CASE p."direction" WHEN 'IN' THEN p."amount" ELSE -p."amount" END) FROM "Payment" p WHERE p."bookingId" = b."id" AND p."voidedAt" IS NULL), 0) AS due
      FROM "Booking" b WHERE b."type" = 'SHORT_TERM' AND b."status" IN ('CHECKED_IN', 'CHECKED_OUT')
    ) WHERE due <> 0`;
  const dueOf = new Map(short.map((r) => [Number(r.id), Number(r.due)]));
  const who = { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } as const;
  const [bookings, invoices] = await Promise.all([
    db.booking.findMany({ where: { id: { in: [...dueOf.keys()] } }, select: { id: true, code: true, status: true, checkOutDate: true, ...who } }),
    db.invoice.findMany({ where: { status: { in: ["UNPAID", "PARTIAL"] } }, include: { payments: true, booking: { select: who } } }),
  ]);
  const debts: Debt[] = [
    ...bookings.map((b) => ({
      key: `b${b.id}`,
      bookingId: b.id,
      invoiceId: null,
      label: b.code,
      roomNumber: b.room.roomNumber,
      guestName: b.primaryGuest.fullName,
      due: dueOf.get(b.id)!,
      dueDate: b.checkOutDate,
      overdue: b.status === "CHECKED_OUT" || b.checkOutDate < day,
    })),
    ...invoices.map((i) => ({
      key: `i${i.id}`,
      bookingId: i.bookingId,
      invoiceId: i.id,
      label: i.number,
      roomNumber: i.booking.room.roomNumber,
      guestName: i.booking.primaryGuest.fullName,
      due: i.total - netPaid(i.payments),
      dueDate: i.dueDate,
      overdue: i.dueDate < day,
    })),
  ];
  return debts.filter((d) => d.due !== 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.roomNumber.localeCompare(b.roomNumber));
}

export async function totalDepositHeld(actor: Actor) {
  assertCan(actor, "view");
  const rows = await db.depositEntry.groupBy({ by: ["type"], where: { voidedAt: null }, _sum: { amount: true } });
  return rows.reduce((sum, r) => sum + (r.type === "RECEIVED" ? 1 : -1) * (r._sum.amount ?? 0), 0);
}

/** Khách dài hạn đã trả phòng nhưng còn cọc chưa quyết toán. */
export async function unsettledBookings(actor: Actor) {
  assertCan(actor, "view");
  const rows = await db.booking.findMany({
    where: { type: "LONG_TERM", status: "CHECKED_OUT", OR: [{ depositEntries: { some: { voidedAt: null } } }, { readings: { some: { kind: "MOVE_OUT", invoiceId: null } } }] },
    select: { id: true, room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } }, depositEntries: true, readings: { where: { kind: "MOVE_OUT", invoiceId: null }, select: { id: true } } },
  });
  return rows.filter((b) => depositHeld(b.depositEntries) !== 0 || b.readings.length > 0).map(({ depositEntries, readings: _, ...b }) => ({ ...b, held: depositHeld(depositEntries) }));
}

const PAGE = 300;
export async function listPayments(actor: Actor, from: string, to: string) {
  assertCan(actor, "operate");
  const booking = { select: { id: true, code: true, room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } } as const;
  const [payments, deposits] = await Promise.all([
    db.payment.findMany({ where: { paidDate: { gte: from, lt: to }, method: { notIn: ["OFFSET", "DEPOSIT"] } }, orderBy: [{ paidDate: "desc" }, { id: "desc" }], take: PAGE, include: { booking, invoice: { select: { number: true } }, receivedBy: { select: { fullName: true } } } }),
    db.depositEntry.findMany({ where: { date: { gte: from, lt: to }, type: { in: ["RECEIVED", "REFUNDED"] } }, orderBy: [{ date: "desc" }, { id: "desc" }], take: PAGE, include: { booking } }),
  ]);
  return { payments, deposits };
}

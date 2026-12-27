import { z } from "zod";
import { buildAddendum } from "@/lib/addendum";
import { addMonths, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { contractDocx } from "@/lib/docx";
import { AppError } from "@/lib/errors";
import { readStored, removeStored, storePdf } from "@/lib/files";
import { formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { formatMonth, isMonth, monthOf, monthStart, shiftMonth } from "@/lib/rent";
import { parse, zDay, zId } from "@/lib/validate";
import { audit } from "./audit";
import { applyDates, assertDeposit, assertRange, claim, earliestOut, longSchema, nameOf, ref } from "./bookings";
import { missingParts, ownerOf, personOf } from "./contracts";
import { assertRoomFree } from "./occupancy";
import { getSettingRow } from "./settings";

type Terms = { checkOutDate: string; invoices: { items: { month: string | null }[] }[] };
const BILLED = { where: { status: { not: "VOID" } }, select: { items: { where: { type: "ROOM" }, select: { month: true } } } } as const;
const billedMonths = (b: Pick<Terms, "invoices">) => new Set(b.invoices.flatMap((i) => i.items.flatMap((x) => x.month ?? [])));

/**
 * Các tháng được chọn để bắt đầu giá mới. Hết hạn giữa tháng thì tháng đó nửa cũ nửa mới, hai bên tự chọn.
 * Tháng đã lập phiếu thì giữ giá trên phiếu nên không chọn được.
 */
function priceMonths(b: Terms) {
  const month = monthOf(b.checkOutDate);
  const billed = billedMonths(b);
  const options = [month, ...(b.checkOutDate === monthStart(month) ? [] : [shiftMonth(month, 1)])].filter((m) => !billed.has(m));
  return options.length ? options : [shiftMonth(month, 1)];
}

const live = <T extends { cancelledAt: Date | null }>(rows: T[]) => rows.filter((r) => !r.cancelledAt);

/** Trang gia hạn: số liệu điền sẵn và các phụ lục đã lập, mới nhất đứng đầu. */
export async function getRenewals(actor: Actor, bookingId: number) {
  assertCan(actor, "operate");
  if (!Number.isInteger(bookingId)) return null;
  const b = await db.booking.findUnique({
    where: { id: bookingId },
    include: { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true, nationality: true, residencePermitExpiry: true } }, renewals: { orderBy: { number: "desc" } }, invoices: BILLED },
  });
  if (!b) return null;
  if (b.type !== "LONG_TERM") throw new AppError("Khách ngắn hạn không cần phụ lục. Hãy đổi ngày trả ở trang booking.");
  const months = priceMonths(b);
  const latest = live(b.renewals)[0]?.id;
  return {
    id: b.id,
    version: b.version,
    code: b.code,
    roomNumber: b.room.roomNumber,
    guest: b.primaryGuest,
    open: b.status === "CHECKED_IN",
    checkInDate: b.checkInDate,
    checkOutDate: b.checkOutDate,
    monthlyPrice: b.monthlyPrice ?? 0,
    depositRequired: b.depositRequired,
    priceMonths: months,
    /** Mặc định giá mới bắt đầu sau khi hết trọn thời hạn cũ. */
    defaults: { checkOutDate: addMonths([b.checkOutDate, today()].sort().at(-1)!, 6), priceFrom: months.at(-1)! },
    renewals: b.renewals.map(({ signedPath, ...r }) => ({ ...r, hasSigned: !!signedPath, canCancel: b.status === "CHECKED_IN" && r.id === latest })),
  };
}

const schema = longSchema.extend({ ...ref, checkOutDate: zDay, signDate: zDay, priceFrom: z.string().refine(isMonth, "Hãy chọn tháng.") });

export async function createRenewal(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(schema, raw);
  return db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CHECKED_IN"]);
    if (b.type !== "LONG_TERM") throw new AppError("Chỉ lập phụ lục gia hạn cho booking dài hạn.");
    const to = input.checkOutDate;
    if (to <= b.checkOutDate) throw new AppError("Ngày trả mới phải sau ngày trả hiện tại.", { checkOutDate: `Phải sau ngày ${formatDay(b.checkOutDate)}.` });
    if (to <= today()) throw new AppError("Ngày trả mới phải sau hôm nay.", { checkOutDate: "Phải sau hôm nay." });
    assertRange(b.type, b.checkInDate, to);
    const oldPrice = b.monthlyPrice ?? 0;
    const oldDeposit = b.depositRequired;
    if (input.depositRequired < oldDeposit) throw new AppError("Phụ lục chỉ giữ nguyên hoặc tăng tiền cọc.", { depositRequired: `Cọc hiện tại là ${formatVnd(oldDeposit)}.` });
    // Cọc giữ nguyên thì không hỏi lại, kể cả khi giá mới cao hơn tiền cọc.
    if (input.depositRequired !== oldDeposit) assertDeposit(input);
    const changed = input.monthlyPrice !== oldPrice;
    const invoices = await tx.invoice.findMany({ where: { bookingId: b.id, ...BILLED.where }, select: BILLED.select });
    const months = priceMonths({ checkOutDate: b.checkOutDate, invoices });
    if (changed && !months.includes(input.priceFrom)) throw new AppError("Tháng bắt đầu giá mới không hợp lệ. Hãy tải lại trang.", { priceFrom: `Chọn ${months.map(formatMonth).join(" hoặc ")}.` });
    await assertRoomFree(tx, { roomId: b.roomId, from: b.checkOutDate, to, exceptBookingId: b.id });

    const last = await tx.leaseRenewal.findFirst({ where: { bookingId: b.id }, orderBy: { number: "desc" }, select: { number: true } });
    const number = (last?.number ?? 0) + 1;
    const priceFrom = changed ? input.priceFrom : months.at(-1)!;
    await tx.leaseRenewal.create({
      data: { bookingId: b.id, number, signDate: input.signDate, roomNumber: b.room.roomNumber, oldCheckOut: b.checkOutDate, newCheckOut: to, oldPrice, newPrice: input.monthlyPrice, priceFrom, oldDeposit, newDeposit: input.depositRequired, createdBy: actor.fullName },
    });
    const notes = `Phụ lục số ${number}`;
    await applyDates(tx, b, b.checkInDate, to, notes);
    if (changed || input.depositRequired !== oldDeposit) {
      const show = (price: number, deposit: number) => `${formatVnd(price)}/tháng, cọc ${formatVnd(deposit)}`;
      await tx.booking.update({ where: { id: b.id }, data: { monthlyPrice: input.monthlyPrice, depositRequired: input.depositRequired } });
      await tx.bookingChange.create({
        data: { bookingId: b.id, type: "CHANGE_PRICE", effectiveDate: today(), oldValue: show(oldPrice, oldDeposit), newValue: show(input.monthlyPrice, input.depositRequired), notes: `${notes}${changed ? `, giá mới từ tháng ${formatMonth(priceFrom)}` : ""}` },
      });
    }
    await audit(tx, actor, {
      action: "EXTEND",
      entity: "Booking",
      entityId: b.id,
      summary: `Lập phụ lục số ${number} cho ${nameOf(b)}: gia hạn đến ${formatDay(to)}${changed ? `, giá ${formatVnd(oldPrice)} → ${formatVnd(input.monthlyPrice)} từ tháng ${formatMonth(priceFrom)}` : ""}`,
    });
    return { bookingId: b.id, number };
  });
}

/** Khách đổi ý hoặc lập nhầm: trả booking về như trước phụ lục cuối cùng. */
export async function cancelRenewal(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, renewalId: zId }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CHECKED_IN"]);
    const r = b.renewals.at(-1);
    if (!r || r.id !== input.renewalId) throw new AppError("Chỉ hủy được phụ lục mới nhất.");
    if (b.checkOutDate !== r.newCheckOut || b.monthlyPrice !== r.newPrice || b.depositRequired !== r.newDeposit)
      throw new AppError("Ngày trả, giá hoặc tiền cọc đã được sửa sau khi lập phụ lục, nên không tự trả về như cũ được. Hãy sửa tay ở trang booking.");
    const min = [today(), earliestOut(b)].sort().at(-1)!;
    if (r.oldCheckOut < min) throw new AppError(`Đã qua ngày trả cũ ${formatDay(r.oldCheckOut)}. Khách muốn đi thì hãy làm trả phòng.`);
    if (r.newPrice !== r.oldPrice) {
      const billed = billedMonths({ invoices: await tx.invoice.findMany({ where: { bookingId: b.id, ...BILLED.where }, select: BILLED.select }) });
      if ([...billed].some((m) => m >= r.priceFrom)) throw new AppError("Đã lập phiếu theo giá mới. Hãy hủy phiếu đó trước.");
    }
    const notes = `Hủy phụ lục số ${r.number}`;
    await tx.leaseRenewal.update({ where: { id: r.id }, data: { cancelledAt: new Date() } });
    await tx.booking.update({ where: { id: b.id }, data: { monthlyPrice: r.oldPrice, depositRequired: r.oldDeposit } });
    await applyDates(tx, b, b.checkInDate, r.oldCheckOut, notes);
    await audit(tx, actor, { action: "SHORTEN", entity: "Booking", entityId: b.id, summary: `${notes} của ${nameOf(b)}, ngày trả về lại ${formatDay(r.oldCheckOut)}` });
  });
}

// ───────────── Bản in và bản đã ký ─────────────

/** Luôn dựng lại từ số liệu chốt lúc lập, nên đổi giá sau này không làm đổi bản in cũ. */
export async function getAddendum(actor: Actor, bookingId: number, number: number) {
  assertCan(actor, "operate");
  assertCan(actor, "sensitive");
  if (!Number.isInteger(bookingId) || !Number.isInteger(number)) return null;
  const [r, s] = await Promise.all([
    db.leaseRenewal.findUnique({ where: { bookingId_number: { bookingId, number } }, include: { booking: { include: { primaryGuest: true } } } }),
    getSettingRow(),
  ]);
  if (!r) return null;
  const { booking: b } = r;
  return {
    bookingId,
    number,
    code: b.code,
    cancelled: !!r.cancelledAt,
    missing: missingParts(s, b.primaryGuest, [], false),
    paper: buildAddendum({
      code: b.code,
      number,
      signDate: r.signDate,
      owner: ownerOf(s),
      tenant: personOf(b.primaryGuest),
      checkOutTime: s.checkOutTime,
      roomNumber: r.roomNumber,
      from: b.checkInDate,
      oldTo: r.oldCheckOut,
      newTo: r.newCheckOut,
      oldPrice: r.oldPrice,
      newPrice: r.newPrice,
      priceFrom: r.priceFrom,
      oldDeposit: r.oldDeposit,
      newDeposit: r.newDeposit,
    }),
  };
}

export async function exportAddendum(actor: Actor, bookingId: number, number: number) {
  const a = await getAddendum(actor, bookingId, number);
  if (!a) return null;
  await audit(db, actor, { action: "EXPORT", entity: "Booking", entityId: bookingId, summary: `Tải phụ lục số ${number} của ${a.code}` });
  return { body: contractDocx(a.paper), code: a.code };
}

export async function saveSignedAddendum(actor: Actor, renewalId: number, data: Buffer) {
  assertCan(actor, "operate");
  const signedPath = storePdf("contracts", data);
  try {
    const old = await db.$transaction(async (tx) => {
      const r = await tx.leaseRenewal.findUnique({ where: { id: renewalId }, include: { booking: { select: { code: true } } } });
      if (!r || r.cancelledAt) throw new AppError("Phụ lục này không còn hiệu lực.");
      await tx.leaseRenewal.update({ where: { id: r.id }, data: { signedPath } });
      await audit(tx, actor, { action: "CONTRACT", entity: "Booking", entityId: r.bookingId, summary: `Tải lên phụ lục số ${r.number} đã ký của ${r.booking.code}` });
      return r.signedPath;
    });
    removeStored(old);
  } catch (e) {
    removeStored(signedPath);
    throw e;
  }
}

export async function readSignedAddendum(actor: Actor, bookingId: number, number: number) {
  assertCan(actor, "sensitive");
  if (!Number.isInteger(bookingId) || !Number.isInteger(number)) return null;
  const r = await db.leaseRenewal.findUnique({ where: { bookingId_number: { bookingId, number } }, select: { signedPath: true, booking: { select: { code: true } } } });
  const data = r?.signedPath ? readStored(r.signedPath) : null;
  return data && { data, code: r!.booking.code };
}

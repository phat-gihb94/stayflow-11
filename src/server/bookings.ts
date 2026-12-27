import { z } from "zod";
import type { BookingQuery } from "@/lib/booking-query";
import { isFreshCheck } from "@/lib/assets";
import { countryName } from "@/lib/countries";
import { addDays, addMonths, daysBetween, eachDay, formatDay, today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { readStored, removeStored, storePdf, withPhotos } from "@/lib/files";
import { BOOKING_SOURCE, BOOKING_STATUS, BOOKING_TYPE } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import { assertCan, can, type Actor } from "@/lib/permissions";
import { nightlyPrices } from "@/lib/pricing";
import { formatMonth, LIVE_RENEWALS, monthOf, rentAt } from "@/lib/rent";
import { toWorkbook, type Cell } from "@/lib/sheet";
import { fold } from "@/lib/text";
import { parse, STALE, zCheck, zDay, zId, zMoney, zText, zVersion } from "@/lib/validate";
import type { BookingStatus, Prisma } from "@/generated/prisma/client";
import { handOver } from "./assets";
import { audit } from "./audit";
import { createGuestIn } from "./guests";
import { createFirstInvoice, voidInvoicesIn } from "./invoices";
import { bookingBalance, closeMoneyOnCancel, getDebts, moneyOf } from "./money";
import { assertRoomFree, findConflict } from "./occupancy";
import { saveReading } from "./readings";
import { setDoorCode } from "./rooms";
import { DEFAULT_PREFIX, getSettingRow, prefixesOf } from "./settings";

const MAX_BACKDATE = 31;
const MAX_SHORT_NIGHTS = 90;
const MAX_LONG_DAYS = 5 * 366;

const zSource = z.enum(Object.keys(BOOKING_SOURCE) as (keyof typeof BOOKING_SOURCE)[], "Hãy chọn nguồn khách.");
const zPrices = z.record(z.string(), zMoney).default({});

// ───────────── Hàm dùng chung ─────────────

export function assertRange(type: "SHORT_TERM" | "LONG_TERM", from: string, to: string) {
  const nights = daysBetween(from, to);
  const fail = (m: string) => new AppError(m, { checkOutDate: m });
  if (nights < 1) throw fail("Ngày trả phải sau ngày nhận.");
  if (type === "SHORT_TERM" && nights > MAX_SHORT_NIGHTS) throw fail(`Ngắn hạn tối đa ${MAX_SHORT_NIGHTS} đêm. Hãy chọn dài hạn.`);
  if (type === "LONG_TERM" && nights > MAX_LONG_DAYS) throw fail("Tối đa 5 năm. Hãy kiểm tra lại năm.");
}

async function pricesFor(tx: Pick<Tx, "room" | "roomRate" | "setting">, roomId: number, from: string, to: string) {
  const [room, rates, setting] = await Promise.all([
    tx.room.findUniqueOrThrow({ where: { id: roomId } }),
    tx.roomRate.findMany({ where: { roomId, date: { gte: from, lt: to } } }),
    tx.setting.findUnique({ where: { id: 1 }, select: { weekendDays: true } }),
  ]);
  const weekendDays = (setting?.weekendDays ?? "5,6").split(",").filter(Boolean).map(Number);
  return { room, nights: nightlyPrices({ from, to, room, rates, weekendDays }) };
}

/** Chữ đầu theo nguồn khách (Cấu hình), rồi năm tháng và số thứ tự: AG2612-003. */
async function nextCode(tx: Tx, source: z.infer<typeof zSource>) {
  const t = today();
  const setting = await tx.setting.findUnique({ where: { id: 1 }, select: { codePrefixes: true } });
  const prefix = `${(setting && prefixesOf(setting)[source]) || DEFAULT_PREFIX}${t.slice(2, 4)}${t.slice(5, 7)}-`;
  const last = await tx.booking.findFirst({ where: { code: { startsWith: prefix } }, orderBy: { code: "desc" }, select: { code: true } });
  return `${prefix}${String(last ? Number(last.code.slice(prefix.length)) + 1 : 1).padStart(3, "0")}`;
}

async function assertExternalId(tx: Tx, source: z.infer<typeof zSource>, externalId: string, exceptId?: number) {
  if (!externalId) return null;
  const same = await tx.booking.findUnique({ where: { source_externalId: { source, externalId } } });
  if (same && same.id !== exceptId) throw new AppError("Trùng mã.", { externalId: `Mã này đã nhập ở booking ${same.code}.` });
  return externalId;
}

export const ref = { id: zId, version: zVersion };

/** Giành quyền sửa booking: sai phiên bản hoặc sai trạng thái thì cả giao dịch bị hủy. */
export async function claim(tx: Tx, { id, version }: { id: number; version: number }, statuses: BookingStatus[]) {
  const { count } = await tx.booking.updateMany({ where: { id, version }, data: { version: { increment: 1 } } });
  if (count === 0) throw new AppError(STALE);
  const booking = await tx.booking.findUniqueOrThrow({
    where: { id },
    include: {
      room: true,
      primaryGuest: { select: { fullName: true } },
      stays: { orderBy: { fromDate: "asc" } },
      nights: { orderBy: { date: "asc" } },
      renewals: LIVE_RENEWALS,
    },
  });
  if (!statuses.includes(booking.status))
    throw new AppError(`Không làm được vì booking đang ở trạng thái "${BOOKING_STATUS[booking.status]}".`);
  return booking;
}
export type Claimed = Awaited<ReturnType<typeof claim>>;
export const nameOf = (b: Claimed) => `${b.code} (${b.primaryGuest.fullName}, ${b.room.roomNumber})`;

// ───────────── Tạo booking ─────────────

/** Xem trước giá và phòng trống khi đang điền form. */
export async function quote(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { roomId, from, to } = parse(z.object({ roomId: zId, from: zDay, to: zDay }), raw);
  assertRange("LONG_TERM", from, to);
  const short = daysBetween(from, to) <= MAX_SHORT_NIGHTS;
  const [{ room, nights }, conflict] = await Promise.all([
    pricesFor(db, roomId, from, short ? to : addDays(from, 1)),
    findConflict(db, { roomId, from, to }),
  ]);
  return { conflict, nights: short ? nights : [], monthlyPrice: room.monthlyPrice, roomNumber: room.roomNumber };
}

const createSchema = z.object({
  type: z.enum(["SHORT_TERM", "LONG_TERM"], "Hãy chọn loại thuê."),
  source: zSource,
  externalId: zText(100),
  roomId: zId,
  checkInDate: zDay,
  checkOutDate: zDay,
  guestId: z.preprocess((v) => (v === "" || v == null ? undefined : v), zId.optional()),
  fullName: zText(100),
  nationality: z.string().default(""),
  phone: zText(30),
  prices: zPrices,
  monthlyPrice: z.unknown().optional(),
  depositRequired: z.unknown().optional(),
  acceptLowDeposit: zCheck,
  notes: zText(2000),
});

export async function createBooking(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(createSchema, raw);
  const { type, checkInDate: from, checkOutDate: to } = input;
  if (from < addDays(today(), -MAX_BACKDATE))
    throw new AppError("Ngày nhận đã qua quá lâu.", { checkInDate: `Chỉ nhập lùi tối đa ${MAX_BACKDATE} ngày.` });
  assertRange(type, from, to);
  if (type === "LONG_TERM" && to < addMonths(from, 1))
    throw new AppError("Dài hạn từ 1 tháng.", { checkOutDate: `Sớm nhất ${formatDay(addMonths(from, 1))}, hoặc chọn ngắn hạn.` });
  const long = type === "LONG_TERM" ? parse(longSchema, input) : null;
  if (long) assertDeposit(long);

  return db.$transaction(async (tx) => {
    await assertRoomFree(tx, { roomId: input.roomId, from, to });
    const guestId = input.guestId ?? (await createGuestIn(tx, actor, { fullName: input.fullName, nationality: input.nationality, phone: input.phone })).id;
    const { room, nights } = await pricesFor(tx, input.roomId, from, long ? addDays(from, 1) : to);
    const booking = await tx.booking.create({
      data: {
        code: await nextCode(tx, input.source),
        roomId: room.id,
        primaryGuestId: guestId,
        type,
        source: input.source,
        externalId: await assertExternalId(tx, input.source, input.externalId),
        checkInDate: from,
        checkOutDate: to,
        monthlyPrice: long?.monthlyPrice ?? null,
        depositRequired: long?.depositRequired ?? 0,
        notes: input.notes,
        guests: { create: { guestId } },
        stays: { create: { roomId: room.id, fromDate: from, toDate: to } },
        nights: long ? undefined : { create: nights.map((n) => ({ date: n.date, price: input.prices[n.date] ?? n.price })) },
      },
      include: { primaryGuest: { select: { fullName: true } } },
    });
    await audit(tx, actor, {
      action: "CREATE",
      entity: "Booking",
      entityId: booking.id,
      summary: `Tạo booking ${booking.code} cho ${booking.primaryGuest.fullName}, phòng ${room.roomNumber}, ${formatDay(from)} đến ${formatDay(to)}`,
    });
    return { id: booking.id, code: booking.code };
  });
}

export const longSchema = z.object({
  monthlyPrice: zMoney.refine((v) => v > 0, "Giá phải lớn hơn 0."),
  depositRequired: zMoney,
  acceptLowDeposit: zCheck,
});
export function assertDeposit(v: z.infer<typeof longSchema>) {
  if (v.depositRequired < v.monthlyPrice && !v.acceptLowDeposit)
    throw new AppError("Tiền cọc thấp hơn 1 tháng tiền phòng. Tick vào ô đồng ý nếu bạn muốn giữ mức này.", {
      depositRequired: `Mức 1 tháng là ${formatVnd(v.monthlyPrice)}.`,
    });
}

/** Giá mới trong phụ lục chưa tới tháng áp dụng: booking đang giữ hai mức giá nên không sửa tay được. */
function assertNoPendingRent(b: Claimed) {
  const next = b.renewals.find((r) => r.newPrice !== r.oldPrice && r.priceFrom > monthOf(today()));
  if (next) throw new AppError(`Phụ lục số ${next.number} đã hẹn giá mới từ tháng ${formatMonth(next.priceFrom)}. Hãy hủy phụ lục đó trước rồi đổi giá.`);
}

// ───────────── Sửa booking ─────────────

export async function updateBooking(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, source: zSource, externalId: zText(100), notes: zText(2000) }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "CANCELLED", "NO_SHOW"]);
    const data = { source: input.source, externalId: await assertExternalId(tx, input.source, input.externalId, b.id), notes: input.notes };
    await tx.booking.update({ where: { id: b.id }, data });
    await audit(tx, actor, {
      action: "UPDATE",
      entity: "Booking",
      entityId: b.id,
      summary: `Sửa thông tin booking ${nameOf(b)}`,
      before: { source: b.source, externalId: b.externalId, notes: b.notes },
      after: data,
    });
  });
}

export async function changePrices(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, prices: zPrices, monthlyPrice: z.unknown().optional(), depositRequired: z.unknown().optional(), acceptLowDeposit: zCheck }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CONFIRMED", "CHECKED_IN"]);
    let oldValue: string;
    let newValue: string;
    if (b.type === "LONG_TERM") {
      const long = parse(longSchema, input);
      assertDeposit(long);
      if (long.monthlyPrice !== b.monthlyPrice) assertNoPendingRent(b);
      const show = (price: number, deposit: number) => `${formatVnd(price)}/tháng, cọc ${formatVnd(deposit)}`;
      oldValue = show(b.monthlyPrice ?? 0, b.depositRequired);
      newValue = show(long.monthlyPrice, long.depositRequired);
      await tx.booking.update({ where: { id: b.id }, data: { monthlyPrice: long.monthlyPrice, depositRequired: long.depositRequired } });
    } else {
      const next = b.nights.map((n) => ({ ...n, next: input.prices[n.date] ?? n.price }));
      const total = (k: "price" | "next") => formatVnd(next.reduce((sum, n) => sum + n[k], 0));
      oldValue = total("price");
      newValue = total("next");
      for (const n of next)
        if (n.next !== n.price) await tx.bookingNight.update({ where: { id: n.id }, data: { price: n.next } });
      if (next.every((n) => n.next === n.price)) throw new AppError("Giá chưa thay đổi.");
    }
    await tx.bookingChange.create({ data: { bookingId: b.id, type: "CHANGE_PRICE", effectiveDate: today(), oldValue, newValue } });
    await audit(tx, actor, {
      action: "CHANGE_PRICE",
      entity: "Booking",
      entityId: b.id,
      summary: `Đổi giá ${nameOf(b)}: ${oldValue} → ${newValue}`,
      before: b.type === "LONG_TERM" ? undefined : b.nights.map((n) => [n.date, n.price]),
    });
  });
}

/** Đặt lại khoảng ngày; đêm đã có giữ giá cũ, đêm thêm mới lấy giá hiện hành của phòng. */
export async function applyDates(tx: Tx, b: Claimed, from: string, to: string, notes = "") {
  const last = b.stays.at(-1)!;
  await tx.bookingRoom.update({ where: { id: last.id }, data: { toDate: to, ...(b.stays.length === 1 && { fromDate: from }) } });
  await tx.booking.update({ where: { id: b.id }, data: { checkInDate: from, checkOutDate: to } });
  if (b.type === "SHORT_TERM") {
    await tx.bookingNight.deleteMany({ where: { bookingId: b.id, OR: [{ date: { lt: from } }, { date: { gte: to } }] } });
    const have = new Set(b.nights.map((n) => n.date));
    const { nights } = await pricesFor(tx, b.roomId, from, to);
    const missing = nights.filter((n) => !have.has(n.date));
    if (missing.length) await tx.bookingNight.createMany({ data: missing.map((n) => ({ bookingId: b.id, date: n.date, price: n.price })) });
  }
  const range = (x: string, y: string) => `${formatDay(x)} đến ${formatDay(y)}`;
  const change = {
    type: daysBetween(from, to) >= daysBetween(b.checkInDate, b.checkOutDate) ? ("EXTEND" as const) : ("SHORTEN" as const),
    effectiveDate: today(),
    oldValue: range(b.checkInDate, b.checkOutDate),
    newValue: range(from, to),
  };
  await tx.bookingChange.create({ data: { bookingId: b.id, ...change, notes } });
  return change;
}

/** Ngày trả sớm nhất có thể đặt: ít nhất 1 đêm ở phòng hiện tại. */
export const earliestOut = (b: Claimed) => addDays(b.stays.at(-1)!.fromDate, 1);

export async function changeDates(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, checkInDate: zDay.optional(), checkOutDate: zDay }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CONFIRMED", "CHECKED_IN"]);
    const inHouse = b.status === "CHECKED_IN";
    const from = inHouse ? b.checkInDate : (input.checkInDate ?? b.checkInDate);
    const to = input.checkOutDate;
    if (from === b.checkInDate && to === b.checkOutDate) throw new AppError("Ngày chưa thay đổi.");
    assertRange(b.type, from, to);
    if (from !== b.checkInDate && from < addDays(today(), -MAX_BACKDATE))
      throw new AppError("Ngày nhận đã qua quá lâu.", { checkInDate: `Chỉ nhập lùi tối đa ${MAX_BACKDATE} ngày.` });
    if (inHouse) {
      const min = [today(), earliestOut(b)].sort().at(-1)!;
      if (to < min) throw new AppError("Ngày trả quá sớm.", { checkOutDate: `Sớm nhất ${formatDay(min)}.` });
      if (to > b.checkOutDate) await assertRoomFree(tx, { roomId: b.roomId, from: b.checkOutDate, to, exceptBookingId: b.id });
    } else await assertRoomFree(tx, { roomId: b.roomId, from, to, exceptBookingId: b.id });
    const change = await applyDates(tx, b, from, to);
    await audit(tx, actor, {
      action: change.type,
      entity: "Booking",
      entityId: b.id,
      summary: `Đổi ngày ${nameOf(b)}: ${change.oldValue} → ${change.newValue}`,
    });
  });
}

/** Khách chưa đến: đổi cả booking sang phòng mới. Khách đang ở: chuyển từ hôm nay. */
export async function moveRoom(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, roomId: zId, useNewPrice: zCheck, acceptDirty: zCheck, doorCode: zText(20) }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CONFIRMED", "CHECKED_IN"]);
    if (input.roomId === b.roomId) throw new AppError("Hãy chọn phòng khác.", { roomId: "Đây là phòng hiện tại." });
    const inHouse = b.status === "CHECKED_IN";
    if (input.useNewPrice) assertNoPendingRent(b);
    const from = inHouse ? today() : b.checkInDate;
    if (inHouse && from >= b.checkOutDate) throw new AppError("Booking đến ngày trả rồi. Hãy gia hạn trước khi chuyển phòng.");
    await assertRoomFree(tx, { roomId: input.roomId, from, to: b.checkOutDate, exceptBookingId: b.id });
    const { room, nights } = await pricesFor(tx, input.roomId, from, b.type === "LONG_TERM" ? addDays(from, 1) : b.checkOutDate);

    if (inHouse) {
      await assertNobodyInside(tx, room);
      assertClean(room, input.acceptDirty);
      if (b.type === "LONG_TERM") {
        await saveReading(tx, raw, { roomId: b.roomId, bookingId: b.id, kind: "MOVE_OUT", prefix: "old_" });
        await saveReading(tx, raw, { roomId: room.id, bookingId: b.id, kind: "MOVE_IN" });
      }
      await tx.room.update({ where: { id: b.roomId }, data: { cleanStatus: "DIRTY" } });
      if (input.doorCode && input.doorCode !== room.doorCode) await setDoorCode(tx, room.id, input.doorCode);
      // Danh sách phòng cũ giữ lại để còn kiểm tra. Quay về phòng từng ở thì chốt lại từ đầu.
      await tx.bookingAsset.deleteMany({ where: { bookingId: b.id, roomId: room.id, issues: { none: {} } } });
      await handOver(tx, b.id, room.id);
      await tx.booking.update({ where: { id: b.id }, data: { assetsCheckedAt: null, assetsCheckedBy: "" } });
    }
    const last = b.stays.at(-1)!;
    if (last.fromDate >= from) await tx.bookingRoom.update({ where: { id: last.id }, data: { roomId: room.id } });
    else {
      await tx.bookingRoom.update({ where: { id: last.id }, data: { toDate: from } });
      await tx.bookingRoom.create({ data: { bookingId: b.id, roomId: room.id, fromDate: from, toDate: b.checkOutDate } });
    }
    await tx.booking.update({
      where: { id: b.id },
      data: { roomId: room.id, ...(input.useNewPrice && b.type === "LONG_TERM" && { monthlyPrice: room.monthlyPrice }) },
    });
    if (input.useNewPrice && b.type === "SHORT_TERM")
      for (const n of nights) await tx.bookingNight.updateMany({ where: { bookingId: b.id, date: n.date }, data: { price: n.price } });

    const priceNote = input.useNewPrice ? "Tính theo giá phòng mới" : "Giữ nguyên giá";
    await tx.bookingChange.create({
      data: { bookingId: b.id, type: "MOVE_ROOM", effectiveDate: from, oldValue: b.room.roomNumber, newValue: room.roomNumber, notes: priceNote },
    });
    await audit(tx, actor, {
      action: "MOVE_ROOM",
      entity: "Booking",
      entityId: b.id,
      summary: `Chuyển ${nameOf(b)} sang phòng ${room.roomNumber} từ ${formatDay(from)}. ${priceNote}`,
    });
  });
}

export async function cancelBooking(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, kind: z.enum(["CANCEL", "NO_SHOW"]), reason: zText(300) }), raw);
  const noShow = input.kind === "NO_SHOW";
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CONFIRMED"]);
    if (noShow && b.checkInDate > today()) throw new AppError("Chưa tới ngày nhận phòng. Hãy dùng Hủy booking.");
    const money = await closeMoneyOnCancel(tx, actor, b.id, raw);
    await tx.bookingRoom.deleteMany({ where: { bookingId: b.id } });
    await tx.booking.update({ where: { id: b.id }, data: { status: noShow ? "NO_SHOW" : "CANCELLED" } });
    const next = BOOKING_STATUS[noShow ? "NO_SHOW" : "CANCELLED"];
    await tx.bookingChange.create({
      data: { bookingId: b.id, type: input.kind, effectiveDate: today(), oldValue: BOOKING_STATUS.CONFIRMED, newValue: next, notes: input.reason },
    });
    await audit(tx, actor, {
      action: input.kind,
      entity: "Booking",
      entityId: b.id,
      summary: `${noShow ? "Khách không đến" : "Hủy booking"} ${nameOf(b)}${input.reason && `: ${input.reason}`}${money}`,
    });
  });
}

// ───────────── Nhận và trả phòng ─────────────

/** Ngày đổi khách, lịch không trùng nhưng khách cũ có thể chưa trả phòng. */
async function assertNobodyInside(tx: Tx, room: { id: number; roomNumber: string }) {
  const inside = await tx.booking.findFirst({
    where: { roomId: room.id, status: "CHECKED_IN" },
    select: { code: true, primaryGuest: { select: { fullName: true } } },
  });
  if (inside) throw new AppError(`${inside.primaryGuest.fullName} (${inside.code}) chưa trả phòng ${room.roomNumber}. Hãy trả phòng cho khách này trước.`);
}

function assertClean(room: { cleanStatus: string; roomNumber: string }, accepted: boolean) {
  if (room.cleanStatus === "DIRTY" && !accepted)
    throw new AppError(`Phòng ${room.roomNumber} chưa dọn xong. Tick vào ô đồng ý nếu vẫn muốn cho khách vào.`, { acceptDirty: "Cần xác nhận." });
}

export async function checkIn(actor: Actor, raw: unknown, meters: { electric?: Buffer; water?: Buffer } = {}) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, doorCode: zText(20), acceptDirty: zCheck, notes: z.string().trim().max(2000, "Tối đa 2000 ký tự.").optional() }), raw);
  await withPhotos("meters", meters, (photos) =>
    db.$transaction(async (tx) => {
      const b = await claim(tx, input, ["CONFIRMED"]);
      const t = today();
      if (t < b.checkInDate) throw new AppError(`Chưa tới ngày nhận phòng (${formatDay(b.checkInDate)}). Nếu khách đến sớm, hãy đổi ngày trước.`);
      if (t >= b.checkOutDate) throw new AppError("Đã qua ngày trả phòng. Hãy đổi ngày trước khi nhận phòng.");
      await assertNobodyInside(tx, b.room);
      await assertRoomFree(tx, { roomId: b.roomId, from: t, to: addDays(t, 1), exceptBookingId: b.id });
      assertClean(b.room, input.acceptDirty);
      if (b.type === "LONG_TERM") await saveReading(tx, raw, { roomId: b.roomId, bookingId: b.id, kind: "MOVE_IN", photos });
      if (input.doorCode && input.doorCode !== b.room.doorCode) await setDoorCode(tx, b.roomId, input.doorCode);
      const now = new Date();
      await tx.booking.update({ where: { id: b.id }, data: { status: "CHECKED_IN", actualCheckInAt: now, notes: input.notes } });
      await tx.bookingGuest.updateMany({ where: { bookingId: b.id, arrivedAt: null }, data: { arrivedAt: now } });
      await handOver(tx, b.id, b.roomId);
      await audit(tx, actor, { action: "CHECK_IN", entity: "Booking", entityId: b.id, summary: `Nhận phòng ${nameOf(b)}` });
      if (b.type === "LONG_TERM") await createFirstInvoice(tx, actor, b.id);
    }),
  );
}

/** Bấm nhầm nhận phòng: quay lại "Đã đặt", chỉ khi chưa khai báo và chưa phát sinh gì. */
export async function undoCheckIn(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object(ref), raw);
  const photos = await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CHECKED_IN"]);
    const where = { bookingId: b.id };
    const [declared, invoices, moved, readings, issues] = await Promise.all([
      tx.bookingGuest.count({ where: { ...where, declaredAt: { not: null } } }),
      tx.invoice.findMany({ where: { ...where, status: { not: "VOID" } }, include: { payments: { where: { voidedAt: null } } } }),
      tx.bookingChange.count({ where: { ...where, type: "MOVE_ROOM", createdAt: { gte: b.actualCheckInAt ?? undefined } } }),
      tx.utilityReading.count({ where: { ...where, kind: { not: "MOVE_IN" } } }),
      tx.assetIssue.count({ where: { bookingAsset: where } }),
    ]);
    if (issues) throw new AppError("Đã ghi đồ hỏng hoặc mất nên không hoàn tác được. Hãy bỏ các món đó trước.");
    await tx.bookingAsset.deleteMany({ where });
    if (declared || moved || readings || invoices.some((i) => i.payments.length))
      throw new AppError("Đã khai báo khách, thu tiền theo phiếu, ghi chỉ số hoặc chuyển phòng nên không hoàn tác được. Hãy dùng Trả phòng.");
    await voidInvoicesIn(tx, actor, invoices.map((i) => i.id), "Hoàn tác nhận phòng");
    const taken = await tx.utilityReading.findMany({ where: { ...where, kind: "MOVE_IN" }, select: { photoPath: true, waterPhotoPath: true } });
    await tx.utilityReading.deleteMany({ where: { ...where, kind: "MOVE_IN" } });
    await tx.bookingGuest.updateMany({ where, data: { arrivedAt: null, leftAt: null } });
    await tx.booking.update({ where: { id: b.id }, data: { status: "CONFIRMED", actualCheckInAt: null, assetsCheckedAt: null, assetsCheckedBy: "" } });
    await audit(tx, actor, { action: "UNDO_CHECK_IN", entity: "Booking", entityId: b.id, summary: `Hoàn tác nhận phòng ${nameOf(b)}` });
    return taken.flatMap((r) => [r.photoPath, r.waterPhotoPath]);
  });
  photos.forEach(removeStored);
}

export async function checkOut(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ ...ref, doorCode: zText(20), acceptEarly: zCheck, acceptOverdue: zCheck, acceptDebt: zCheck, acceptUnchecked: zCheck }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input, ["CHECKED_IN"]);
    const t = today();
    const out = [t, earliestOut(b)].sort().at(-1)!;
    if (out < b.checkOutDate) {
      if (!input.acceptEarly)
        throw new AppError(`Khách trả sớm ${daysBetween(out, b.checkOutDate)} đêm. Tick vào ô đồng ý để bỏ các đêm còn lại.`, { acceptEarly: "Cần xác nhận." });
      await applyDates(tx, b, b.checkInDate, out);
    }
    const extra = daysBetween(b.checkOutDate, t);
    if (extra > 0 && !input.acceptOverdue)
      throw new AppError(`Khách ở quá ${extra} đêm. Hãy gia hạn đến ${formatDay(t)} để tính tiền, hoặc tick vào ô không tính thêm.`, {
        acceptOverdue: "Cần xác nhận.",
      });
    const unchecked = !isFreshCheck(b.assetsCheckedAt) && (await tx.bookingAsset.count({ where: { bookingId: b.id } })) > 0;
    if (unchecked && !input.acceptUnchecked)
      throw new AppError("Chưa kiểm tra tài sản trong phòng. Hãy kiểm tra trước, hoặc tick vào ô bỏ qua.", { acceptUnchecked: "Cần xác nhận." });
    // Tính sau khi bỏ các đêm trả sớm. Dài hạn: tiền cọc đủ trả nợ thì để dành cho bước quyết toán.
    const { due, held } = await bookingBalance(tx, b.id);
    if (due > held && !input.acceptDebt)
      throw new AppError(`Khách còn nợ ${formatVnd(due)}${held ? `, nhiều hơn tiền cọc ${formatVnd(held)}` : ""}. Hãy thu tiền trước, hoặc tick vào ô vẫn cho trả phòng.`, { acceptDebt: "Cần xác nhận." });
    if (b.type === "LONG_TERM") await saveReading(tx, raw, { roomId: b.roomId, bookingId: b.id, kind: "MOVE_OUT" });
    if (input.doorCode && input.doorCode !== b.room.doorCode) await setDoorCode(tx, b.roomId, input.doorCode);
    const now = new Date();
    await tx.booking.update({ where: { id: b.id }, data: { status: "CHECKED_OUT", actualCheckOutAt: now } });
    await tx.bookingGuest.updateMany({ where: { bookingId: b.id, leftAt: null }, data: { leftAt: now } });
    await tx.room.update({ where: { id: b.roomId }, data: { cleanStatus: "DIRTY" } });
    await audit(tx, actor, {
      action: "CHECK_OUT",
      entity: "Booking",
      entityId: b.id,
      summary: `Trả phòng ${nameOf(b)}${extra > 0 ? `, ở quá ${extra} đêm không tính tiền` : ""}${due > held ? `, còn nợ ${formatVnd(due)}` : ""}${unchecked ? ", chưa kiểm tra tài sản" : ""}`,
    });
  });
}

// ───────────── Hợp đồng ─────────────

export async function saveContract(actor: Actor, bookingId: number, data: Buffer) {
  assertCan(actor, "operate");
  const contractPath = storePdf("contracts", data);
  try {
    const old = await db.$transaction(async (tx) => {
      const b = await tx.booking.findUnique({ where: { id: bookingId } });
      if (!b) throw new AppError("Không tìm thấy booking.");
      await tx.booking.update({ where: { id: bookingId }, data: { contractPath, version: { increment: 1 } } });
      await audit(tx, actor, { action: "CONTRACT", entity: "Booking", entityId: bookingId, summary: `Tải lên hợp đồng của ${b.code}` });
      return b.contractPath;
    });
    removeStored(old);
  } catch (e) {
    removeStored(contractPath);
    throw e;
  }
}

export async function readContract(actor: Actor, bookingId: number) {
  assertCan(actor, "sensitive");
  const b = await db.booking.findUnique({ where: { id: bookingId }, select: { contractPath: true, code: true } });
  const data = b?.contractPath ? readStored(b.contractPath) : null;
  return data && { data, code: b!.code };
}

// ───────────── Xem ─────────────

/** Người chỉ xem nhận bản đã bỏ SĐT, giấy tờ, mã cửa, ghi chú và hợp đồng. */
export async function getBooking(actor: Actor, id: number) {
  assertCan(actor, "view");
  if (!Number.isInteger(id)) return null;
  const full = can(actor, "sensitive");
  const b = await db.booking.findUnique({
    where: { id },
    include: {
      room: true,
      primaryGuest: { select: { id: true, fullName: true, nationality: true } },
      stays: { orderBy: { fromDate: "asc" }, include: { room: { select: { roomNumber: true } } } },
      nights: { orderBy: { date: "asc" } },
      changes: { orderBy: { id: "desc" } },
      renewals: LIVE_RENEWALS,
      readings: { orderBy: [{ readDate: "asc" }, { id: "asc" }], include: { room: { select: { roomNumber: true } } } },
      guests: { orderBy: { id: "asc" }, include: { guest: true } },
    },
  });
  if (!b) return null;
  const { room, guests, contractPath, notes, externalId, changes, readings, confirmSentTo: _, renewals, ...rest } = b;
  return {
    ...rest,
    full,
    notes: full ? notes : "",
    externalId: full ? externalId : null,
    hasContract: full && !!contractPath,
    /** Giá đang áp dụng và giá đã hẹn trong phụ lục, nếu có. */
    rent: { now: rentAt(b, monthOf(today())), next: renewals.find((r) => r.newPrice !== r.oldPrice && r.priceFrom > monthOf(today())) ?? null },
    renewed: renewals.length,
    changes: changes.map((c) => ({ ...c, notes: full ? c.notes : "" })),
    readings: full ? readings.map(({ photoPath, waterPhotoPath, ...r }) => ({ ...r, hasElectricPhoto: !!photoPath, hasWaterPhoto: !!waterPhotoPath })) : [],
    total: b.nights.reduce((sum, n) => sum + n.price, 0),
    room: {
      id: room.id,
      roomNumber: room.roomNumber,
      roomType: room.roomType,
      maxGuests: room.maxGuests,
      cleanStatus: room.cleanStatus,
      doorCode: full ? room.doorCode : "",
    },
    guests: guests.map((g) => ({
      id: g.id,
      guestId: g.guestId,
      fullName: g.guest.fullName,
      nationality: g.guest.nationality,
      arrivedAt: g.arrivedAt,
      leftAt: g.leftAt,
      declaredAt: g.declaredAt,
      phone: full ? g.guest.phone : "",
      hasPhoto: full && !!g.guest.idFrontPath,
      hasIdNumber: full && !!g.guest.idNumber,
      permitExpiry: full && g.guest.nationality !== "VN" ? g.guest.residencePermitExpiry : null,
    })),
  };
}

const ENDED: BookingStatus[] = ["CHECKED_OUT", "CANCELLED", "NO_SHOW"];
const MAX_ROWS = 200;

async function findBookings(actor: Actor, { filter, q, result, from, to }: BookingQuery) {
  assertCan(actor, "view");
  const t = today();
  const where = {
    "nhan-phong": { status: "CONFIRMED", checkInDate: { lte: t } },
    "sap-den": { status: "CONFIRMED", checkInDate: { gt: t } },
    "dang-o": { status: "CHECKED_IN" },
    "lich-su": { status: { in: result ? [result] : ENDED } },
    "tat-ca": {},
  } as const;
  const soonest = filter === "nhan-phong" || filter === "sap-den";
  const rows = await db.booking.findMany({
    // Khoảng ngày: lấy booking có ít nhất một ngày nằm trong khoảng, tính cả ngày trả phòng.
    where: { AND: [where[filter ?? "tat-ca"] as Prisma.BookingWhereInput, ...(from ? [{ checkOutDate: { gte: from } }] : []), ...(to ? [{ checkInDate: { lte: to } }] : [])] },
    orderBy: soonest ? [{ checkInDate: "asc" }, { id: "asc" }] : filter === "dang-o" ? [{ checkOutDate: "asc" }] : [{ checkInDate: "desc" }, { id: "desc" }],
    select: {
      id: true,
      code: true,
      type: true,
      source: true,
      externalId: true,
      status: true,
      checkInDate: true,
      checkOutDate: true,
      room: { select: { roomNumber: true, cleanStatus: true } },
      primaryGuest: { select: { fullName: true, nationality: true } },
      _count: { select: { guests: true } },
    },
  });
  const key = fold(q);
  const full = can(actor, "sensitive");
  // Mã của OTA chỉ dùng để tìm, và chỉ với người được xem thông tin riêng.
  return rows
    .filter((b) => !key || fold(`${b.code} ${b.primaryGuest.fullName} ${b.room.roomNumber} ${(full && b.externalId) || ""}`).includes(key))
    .map(({ externalId: _, _count, ...b }) => ({ ...b, people: _count.guests }));
}

/** Danh sách cho trang Đặt phòng. Phần tiền chỉ có với người vận hành. */
export async function listBookings(actor: Actor, query: BookingQuery) {
  const found = await findBookings(actor, query);
  const rows = found.slice(0, MAX_ROWS);
  const money = can(actor, "operate") ? await moneyOf(actor, rows.map((b) => b.id)) : null;
  return { rows: rows.map((b) => ({ ...b, money: money?.get(b.id) ?? null })), found: found.length };
}

export async function exportBookings(actor: Actor, query: BookingQuery) {
  assertCan(actor, "operate");
  const rows = await findBookings(actor, query);
  const money = await moneyOf(actor, rows.map((b) => b.id));
  await audit(db, actor, { action: "EXPORT", entity: "Booking", summary: `Xuất danh sách đặt phòng (${rows.length} booking)` });
  return toWorkbook([
    {
      name: "Đặt phòng",
      header: ["Mã", "Khách", "Quốc tịch", "Số người", "Phòng", "Ngày nhận", "Ngày trả", "Số đêm", "Loại", "Nguồn", "Trạng thái", "Tổng tiền (₫)", "Đã trả (₫)", "Còn phải trả (₫)"],
      rows: rows.map((b): Cell[] => {
        const m = money.get(b.id)!;
        return [b.code, b.primaryGuest.fullName, countryName(b.primaryGuest.nationality), b.people, b.room.roomNumber, formatDay(b.checkInDate), formatDay(b.checkOutDate), daysBetween(b.checkInDate, b.checkOutDate), BOOKING_TYPE[b.type], BOOKING_SOURCE[b.source], BOOKING_STATUS[b.status], m.total, m.paid, m.due];
      }),
    },
  ]);
}

/** Số khách đang chờ nhận phòng hôm nay, tính cả khách trễ hẹn. */
export async function countWaiting(actor: Actor) {
  assertCan(actor, "view");
  return db.booking.count({ where: { status: "CONFIRMED", checkInDate: { lte: today() } } });
}

/** Khách đến trước ngày hẹn: dời ngày nhận về hôm nay, giữ ngày trả. */
export async function arriveEarly(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object(ref), raw);
  const b = await db.booking.findUnique({ where: { id: input.id }, select: { checkInDate: true, checkOutDate: true } });
  if (!b || b.checkInDate <= today()) throw new AppError("Booking này đã tới ngày nhận phòng.");
  await changeDates(actor, { ...input, checkInDate: today(), checkOutDate: b.checkOutDate });
}

export async function getTimeline(actor: Actor, from: string, days: number) {
  assertCan(actor, "view");
  const to = addDays(from, days);
  const t = today();
  const [debts, rooms] = await Promise.all([
    // Ai còn nợ là chuyện của quản lý, giống các cột tiền ở trang Đặt phòng.
    can(actor, "operate") ? getDebts(actor, t) : [],
    db.room.findMany({
    orderBy: { roomNumber: "asc" },
    select: {
      id: true,
      floor: true,
      roomNumber: true,
      roomType: true,
      cleanStatus: true,
      blocks: { where: { startDate: { lt: to }, endDate: { gt: from } }, orderBy: { startDate: "asc" } },
      stays: {
        where: { fromDate: { lt: to }, OR: [{ toDate: { gt: from } }, { booking: { status: "CHECKED_IN" } }] },
        orderBy: { fromDate: "asc" },
        select: {
          id: true,
          fromDate: true,
          toDate: true,
          roomId: true,
          booking: { select: { id: true, roomId: true, type: true, status: true, checkOutDate: true, primaryGuest: { select: { fullName: true } }, guests: { where: { arrivedAt: { not: null }, leftAt: null, declaredAt: null }, select: { id: true } } } },
        },
      },
    },
    }),
  ]);
  const owing = new Set(debts.filter((d) => d.due > 0).map((d) => d.bookingId));
  const list = rooms.map((r) => ({
      ...r,
      stays: r.stays
        .map(({ booking, ...s }) => {
          // Quá hạn chưa trả phòng: vẫn vẽ đến hết đêm nay, giống cách kiểm tra trùng lịch.
          const overdue = booking.status === "CHECKED_IN" && booking.roomId === s.roomId && s.toDate === booking.checkOutDate && s.toDate < t;
          return { ...s, toDate: overdue ? addDays(t, 1) : s.toDate, overdue, bookingId: booking.id, type: booking.type, status: booking.status, guestName: booking.primaryGuest.fullName, owing: owing.has(booking.id), undeclared: booking.status === "CHECKED_IN" && booking.guests.length > 0 };
        })
        .filter((s) => s.toDate > from),
    }));
  const taken = (r: (typeof list)[number], d: string) => r.blocks.some((b) => b.startDate <= d && b.endDate > d) || r.stays.some((s) => s.fromDate <= d && s.toDate > d);
  return {
    // Số phòng còn trống đêm đó. Ngày đã qua thì không cần.
    days: eachDay(from, to).map((day) => ({ day, free: day < t ? null : list.filter((r) => !taken(r, day)).length })),
    rooms: list,
  };
}

/** Danh sách phòng cho ô chọn. */
export async function roomOptions(actor: Actor) {
  assertCan(actor, "operate");
  return db.room.findMany({ orderBy: { roomNumber: "asc" }, select: { id: true, roomNumber: true, roomType: true, maxGuests: true, cleanStatus: true } });
}

export async function checkTimes(actor: Actor) {
  assertCan(actor, "view");
  const { checkInTime, checkOutTime } = await getSettingRow();
  return { checkInTime, checkOutTime };
}

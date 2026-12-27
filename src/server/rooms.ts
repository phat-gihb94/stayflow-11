import { z } from "zod";
import { addDays, eachDay, formatDay, today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { groupRates } from "@/lib/pricing";
import { LIVE_RENEWALS } from "@/lib/rent";
import { parse, STALE, zDay, zId, zMoney, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import { assertRoomFree } from "./occupancy";
import { payingPrice, tonightPricer } from "./room-prices";

export async function listRooms(actor: Actor) {
  assertCan(actor, "sensitive");
  return db.room.findMany({
    orderBy: { roomNumber: "asc" },
    include: { blocks: { where: { endDate: { gt: today() } }, orderBy: { startDate: "asc" } } },
  });
}

/** Ngôi nhà ở trang Phòng và giá: giá đêm nay và giá khách đang trả của từng phòng. */
export async function getRoomBoard(actor: Actor, day = today()) {
  assertCan(actor, "operate");
  const [rooms, tonight, stays] = await Promise.all([
    listRooms(actor),
    tonightPricer(day),
    db.booking.findMany({
      where: { status: "CHECKED_IN" },
      select: { id: true, roomId: true, type: true, monthlyPrice: true, renewals: LIVE_RENEWALS, checkOutDate: true, primaryGuest: { select: { fullName: true } }, nights: { orderBy: { date: "asc" }, select: { date: true, price: true } } },
    }),
  ]);
  return rooms.map((room) => {
    const stay = stays.find((s) => s.roomId === room.id);
    return {
      ...room,
      tonight: tonight(room),
      block: room.blocks.find((b) => b.startDate <= day) ?? null,
      stay: stay && {
        bookingId: stay.id,
        guestName: stay.primaryGuest.fullName,
        checkOutDate: stay.checkOutDate,
        paying: payingPrice(stay, day),
      },
    };
  });
}

const roomSchema = z.object({
  id: zId,
  version: zVersion,
  roomNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,10}$/, "Chỉ dùng chữ không dấu và số, VD: P101."),
  floor: z.coerce.number("Nhập số tầng.").int().min(0).max(50),
  roomType: z.string().trim().min(1, "Hãy nhập loại phòng.").max(50),
  maxGuests: z.coerce.number("Nhập số người.").int().min(1, "Từ 1 người.").max(20, "Tối đa 20."),
  dailyPrice: zMoney,
  weekendPrice: zMoney,
  monthlyPrice: zMoney,
  doorCode: zText(20),
  notes: zText(1000),
});

export async function updateRoom(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { id, version, ...data } = parse(roomSchema, raw);
  await db.$transaction(async (tx) => {
    const same = await tx.room.findUnique({ where: { roomNumber: data.roomNumber } });
    if (same && same.id !== id) throw new AppError("Trùng số phòng.", { roomNumber: "Số phòng này đã có." });
    const before = await tx.room.findUnique({ where: { id } });
    const { count } = await tx.room.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
    if (!before || count === 0) throw new AppError(STALE);
    await audit(tx, actor, { action: "UPDATE", entity: "Room", entityId: id, summary: `Sửa phòng ${data.roomNumber}`, before, after: data });
  });
}

const blockSchema = z.object({ roomId: zId, startDate: zDay, endDate: zDay, reason: z.string().trim().min(1, "Hãy nhập lý do.").max(200) });

/** Khóa phòng từ đêm startDate đến hết đêm trước endDate. */
export async function blockRoom(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(blockSchema, raw);
  if (input.endDate <= input.startDate) throw new AppError("Khoảng ngày không hợp lệ.", { endDate: "Phải sau ngày bắt đầu." });
  await db.$transaction(async (tx) => {
    const room = await tx.room.findUniqueOrThrow({ where: { id: input.roomId } });
    await assertRoomFree(tx, { roomId: room.id, from: input.startDate, to: input.endDate });
    const block = await tx.roomBlock.create({ data: input });
    await audit(tx, actor, {
      action: "BLOCK",
      entity: "Room",
      entityId: room.id,
      summary: `Khóa phòng ${room.roomNumber} từ ${formatDay(input.startDate)}, mở lại ${formatDay(input.endDate)}: ${input.reason}`,
      after: block,
    });
  });
}

/** Mở lại phòng: khóa chưa bắt đầu thì xóa, đang khóa thì kết thúc hôm nay để giữ lịch sử. */
export async function unblockRoom(actor: Actor, blockId: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const block = await tx.roomBlock.findUnique({ where: { id: blockId }, include: { room: true } });
    if (!block || block.endDate <= today()) throw new AppError("Phòng này đã được mở lại.");
    if (block.startDate >= today()) await tx.roomBlock.delete({ where: { id: blockId } });
    else await tx.roomBlock.update({ where: { id: blockId }, data: { endDate: today() } });
    await audit(tx, actor, { action: "UNBLOCK", entity: "Room", entityId: block.roomId, summary: `Mở lại phòng ${block.room.roomNumber}`, before: block });
  });
}

export async function markClean(actor: Actor, roomId: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.room.updateMany({ where: { id: roomId, cleanStatus: "DIRTY" }, data: { cleanStatus: "CLEAN" } });
    if (count === 0) throw new AppError("Phòng này đã được đánh dấu sạch.");
    await tx.cleaningLog.create({ data: { roomId, userId: actor.id } });
    const room = await tx.room.findUniqueOrThrow({ where: { id: roomId } });
    await audit(tx, actor, { action: "CLEAN", entity: "Room", entityId: roomId, summary: `Dọn xong phòng ${room.roomNumber}` });
  });
}

export async function markDirty(actor: Actor, roomId: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const room = await tx.room.update({ where: { id: roomId }, data: { cleanStatus: "DIRTY" } });
    await audit(tx, actor, { action: "DIRTY", entity: "Room", entityId: roomId, summary: `Phòng ${room.roomNumber} cần dọn` });
  });
}

export async function listCleaning(actor: Actor) {
  assertCan(actor, "operate");
  const t = today();
  return db.room.findMany({
    orderBy: { roomNumber: "asc" },
    select: {
      id: true,
      roomNumber: true,
      cleanStatus: true,
      maintenances: { where: { status: "PENDING", OR: [{ nextDueDate: null }, { nextDueDate: { lte: t } }] }, orderBy: { id: "asc" }, select: { id: true, equipment: true, nextDueDate: true, assetIssue: { select: { kind: true } } } },
      cleaningLogs: { orderBy: { cleanedAt: "desc" }, take: 1, select: { cleanedAt: true, user: { select: { fullName: true } } } },
      bookings: {
        where: { OR: [{ status: "CHECKED_IN" }, { status: "CONFIRMED", checkInDate: { lte: t } }] },
        select: { status: true, checkOutDate: true },
      },
    },
  });
}

const rateSchema = z.object({
  roomIds: z.array(zId).min(1, "Hãy chọn ít nhất một phòng."),
  from: zDay,
  to: zDay,
  price: zMoney.refine((v) => v > 0, "Giá phải lớn hơn 0."),
  label: zText(50),
});
const MAX_RATE_NIGHTS = 120;

/** Đặt giá riêng cho các đêm từ `from` đến hết đêm `to`. Booking đã tạo giữ nguyên giá. */
export async function setRates(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { roomIds, from, to, price, label } = parse(rateSchema, raw);
  if (to < from) throw new AppError("Khoảng ngày không hợp lệ.", { to: "Phải bằng hoặc sau đêm đầu." });
  const dates = eachDay(from, addDays(to, 1));
  if (dates.length > MAX_RATE_NIGHTS) throw new AppError("Khoảng ngày quá dài.", { to: `Tối đa ${MAX_RATE_NIGHTS} đêm mỗi lần.` });
  await db.$transaction(async (tx) => {
    const rooms = await tx.room.findMany({ where: { id: { in: roomIds } }, orderBy: { roomNumber: "asc" } });
    if (rooms.length === 0) throw new AppError("Không tìm thấy phòng.");
    await tx.roomRate.deleteMany({ where: { roomId: { in: roomIds }, date: { in: dates } } });
    await tx.roomRate.createMany({ data: rooms.flatMap((r) => dates.map((date) => ({ roomId: r.id, date, price, label }))) });
    await audit(tx, actor, {
      action: "SET_RATE",
      entity: "RoomRate",
      summary: `Đặt giá ${formatVnd(price)}/đêm${label && ` (${label})`} từ ${formatDay(from)} đến hết ${formatDay(to)} cho ${rooms.map((r) => r.roomNumber).join(", ")}`,
    });
  });
}

export async function deleteRates(actor: Actor, ids: number[]) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.roomRate.deleteMany({ where: { id: { in: ids } } });
    if (count === 0) throw new AppError("Giá này đã được xóa.");
    await audit(tx, actor, { action: "DELETE_RATE", entity: "RoomRate", summary: `Xóa giá đặc biệt của ${count} đêm phòng` });
  });
}

export async function listRates(actor: Actor) {
  assertCan(actor, "operate");
  const rates = await db.roomRate.findMany({ where: { date: { gte: today() } }, include: { room: { select: { roomNumber: true } } } });
  return groupRates(rates.map(({ room, ...r }) => ({ ...r, roomNumber: room.roomNumber })));
}

export async function setDoorCode(tx: Tx, roomId: number, doorCode: string) {
  await tx.room.update({ where: { id: roomId }, data: { doorCode, version: { increment: 1 } } });
}

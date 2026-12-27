import { z } from "zod";
import { addDays, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { parse, zDay, zId, zMoney, zText } from "@/lib/validate";
import { audit } from "./audit";
import { addRepairCost } from "./expenses";

const blank = (v: unknown) => (v === "" || v == null ? null : v);
const optionalId = z.preprocess(blank, zId.nullable());
const zInterval = z.preprocess(blank, z.coerce.number("Nhập số ngày.").int("Nhập số nguyên.").min(7, "Từ 7 ngày.").max(1825, "Tối đa 5 năm.").nullable());
const SOON_DAYS = 7;

export async function addMaintenance(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(
    z.object({ roomId: optionalId, equipment: zText(100).refine((v) => v !== "", "Hãy nhập thiết bị."), description: zText(500), nextDueDate: z.preprocess(blank, zDay.nullable()), intervalDays: zInterval }),
    raw,
  );
  if (input.intervalDays && !input.nextDueDate) throw new AppError("Hãy chọn ngày đến hạn đầu tiên.", { nextDueDate: "Cần ngày cho lịch định kỳ." });
  await db.$transaction(async (tx) => {
    const m = await tx.maintenance.create({ data: input, include: { room: true } });
    const where = m.room?.roomNumber ?? "khu vực chung";
    await audit(tx, actor, { action: "CREATE", entity: "Maintenance", entityId: m.id, summary: input.nextDueDate ? `Đặt lịch bảo trì ${m.equipment} (${where}) ngày ${formatDay(input.nextDueDate)}` : `Báo hỏng ${m.equipment} (${where})` });
  });
}

export async function completeMaintenance(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(
    z.object({ id: zId, performedDate: zDay.refine((v) => v <= today(), "Không chọn ngày trong tương lai."), cost: z.preprocess((v) => blank(v) ?? "0", zMoney), notes: zText(300) }),
    raw,
  );
  await db.$transaction(async (tx) => {
    const { count } = await tx.maintenance.updateMany({ where: { id: input.id, status: "PENDING" }, data: { status: "DONE", performedDate: input.performedDate } });
    if (count === 0) throw new AppError("Việc này đã được đánh dấu xong.");
    const m = await tx.maintenance.findUniqueOrThrow({ where: { id: input.id }, include: { room: true } });
    if (input.notes) await tx.maintenance.update({ where: { id: m.id }, data: { description: [m.description, input.notes].filter(Boolean).join(". ") } });
    if (input.cost > 0) await addRepairCost(tx, { maintenanceId: m.id, roomId: m.roomId, amount: input.cost, date: input.performedDate, description: m.equipment });
    if (m.intervalDays)
      await tx.maintenance.create({ data: { roomId: m.roomId, equipment: m.equipment, description: m.description, intervalDays: m.intervalDays, nextDueDate: addDays(input.performedDate, m.intervalDays) } });
    await audit(tx, actor, { action: "DONE", entity: "Maintenance", entityId: m.id, summary: `Xong ${m.equipment} (${m.room?.roomNumber ?? "khu vực chung"})${input.cost ? `, chi ${formatVnd(input.cost)}` : ""}` });
  });
}

/** Bỏ việc chưa làm. Việc đã làm thì giữ để còn lịch sử và chi phí. */
export async function cancelMaintenance(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const m = await tx.maintenance.findUnique({ where: { id } });
    if (!m || m.status !== "PENDING") throw new AppError("Việc này không còn trong danh sách chờ.");
    await tx.maintenance.delete({ where: { id } });
    await audit(tx, actor, { action: "DELETE", entity: "Maintenance", entityId: id, summary: `Bỏ việc bảo trì ${m.equipment}`, before: m });
  });
}

const room = { select: { roomNumber: true } } as const;

export async function listMaintenance(actor: Actor) {
  assertCan(actor, "operate");
  const [pending, done] = await Promise.all([
    db.maintenance.findMany({ where: { status: "PENDING" }, orderBy: [{ nextDueDate: { sort: "asc", nulls: "first" } }, { id: "asc" }], include: { room, assetIssue: { select: { kind: true, bookingAsset: { select: { bookingId: true } } } } } }),
    db.maintenance.findMany({ where: { status: "DONE" }, orderBy: [{ performedDate: "desc" }, { id: "desc" }], take: 50, include: { room, expenses: { select: { amount: true } } } }),
  ]);
  return { pending, done: done.map(({ expenses, ...m }) => ({ ...m, cost: expenses.reduce((sum, e) => sum + e.amount, 0) })) };
}

/** Số việc đang chờ của ba tab trong mục Dọn phòng và bảo trì. */
export async function careCounts(actor: Actor, day = today()) {
  assertCan(actor, "operate");
  const [dirty, jobs, lost] = await Promise.all([
    db.room.count({ where: { cleanStatus: "DIRTY" } }),
    db.maintenance.count({ where: { status: "PENDING", OR: [{ nextDueDate: null }, { nextDueDate: { lte: day } }] } }),
    db.lostItem.count({ where: { returnedAt: null } }),
  ]);
  return { dirty, jobs, lost };
}

export async function dueMaintenance(actor: Actor, day = today()) {
  assertCan(actor, "view");
  return db.maintenance.findMany({
    where: { status: "PENDING", OR: [{ nextDueDate: null }, { nextDueDate: { lte: addDays(day, SOON_DAYS) } }] },
    orderBy: [{ nextDueDate: { sort: "asc", nulls: "first" } }],
    select: { id: true, equipment: true, nextDueDate: true, room, assetIssue: { select: { kind: true } } },
  });
}

// ───────────── Đồ thất lạc ─────────────

export async function addLostItem(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ roomId: zId, description: zText(300).refine((v) => v !== "", "Hãy mô tả món đồ.") }), raw);
  await db.$transaction(async (tx) => {
    // Gắn với khách ở phòng này gần nhất để biết liên hệ ai.
    const stay = await tx.bookingRoom.findFirst({
      where: { roomId: input.roomId, fromDate: { lte: today() }, booking: { status: { in: ["CHECKED_IN", "CHECKED_OUT"] } } },
      orderBy: { fromDate: "desc" },
    });
    const item = await tx.lostItem.create({ data: { ...input, bookingId: stay?.bookingId }, include: { room: true } });
    await audit(tx, actor, { action: "CREATE", entity: "LostItem", entityId: item.id, summary: `Nhặt được ${item.description} ở ${item.room.roomNumber}` });
  });
}

export async function returnLostItem(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.lostItem.updateMany({ where: { id, returnedAt: null }, data: { returnedAt: new Date() } });
    if (count === 0) throw new AppError("Món này đã được trả.");
    const item = await tx.lostItem.findUniqueOrThrow({ where: { id }, include: { room: true } });
    await audit(tx, actor, { action: "RETURN", entity: "LostItem", entityId: id, summary: `Đã trả ${item.description} (${item.room.roomNumber})` });
  });
}

export async function listLostItems(actor: Actor) {
  assertCan(actor, "operate");
  const rows = await db.lostItem.findMany({
    orderBy: { id: "desc" },
    take: 200,
    include: { room, booking: { select: { id: true, code: true, primaryGuest: { select: { fullName: true } } } } },
  });
  return rows.sort((a, b) => Number(!!a.returnedAt) - Number(!!b.returnedAt));
}

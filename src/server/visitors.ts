import { z } from "zod";
import { addMonths, formatDateTime, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { ID_TYPE } from "@/lib/labels";
import { assertCan, type Actor } from "@/lib/permissions";
import { toXlsx } from "@/lib/sheet";
import { fold } from "@/lib/text";
import { parse, zId, zText } from "@/lib/validate";
import { audit } from "./audit";

/** Thông tin khách và người đến thăm phải giữ ít nhất chừng này tháng (SPEC 9). App không tự xóa. */
export const KEEP_MONTHS = 36;

export async function addVisitor(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(
    z.object({
      bookingId: zId,
      fullName: zText(100).refine((v) => v !== "", "Hãy nhập họ tên."),
      idType: z.enum(["CCCD", "PASSPORT", "OTHER"]),
      idNumber: z.string("Hãy nhập số giấy tờ.").transform((v) => v.replace(/[\s.-]/g, "").toUpperCase()).pipe(z.string().min(1, "Hãy nhập số giấy tờ.").max(30, "Tối đa 30 ký tự.")),
      phone: zText(30),
      notes: zText(300),
    }),
    raw,
  );
  if (input.idType === "CCCD" && !/^\d{12}$/.test(input.idNumber)) throw new AppError("Số giấy tờ chưa đúng.", { idNumber: "CCCD có 12 chữ số." });
  await db.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: input.bookingId }, include: { room: true } });
    if (!b || b.status !== "CHECKED_IN") throw new AppError("Chỉ ghi người đến thăm khi khách đang ở.");
    const v = await tx.visitor.create({ data: { ...input, roomNumber: b.room.roomNumber, recordedById: actor.id } });
    await audit(tx, actor, { action: "VISITOR", entity: "Visitor", entityId: v.id, summary: `Ghi người đến thăm ${v.fullName}, phòng ${v.roomNumber} (${b.code})` });
  });
}

export async function visitorLeft(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.visitor.updateMany({ where: { id, leftAt: null }, data: { leftAt: new Date() } });
    if (count === 0) throw new AppError("Người này đã được ghi là ra về.");
    const v = await tx.visitor.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: "VISITOR", entity: "Visitor", entityId: id, summary: `${v.fullName} rời phòng ${v.roomNumber}` });
  });
}

export async function visitorsOf(actor: Actor, bookingId: number) {
  assertCan(actor, "sensitive");
  return db.visitor.findMany({ where: { bookingId }, orderBy: { id: "desc" } });
}

export async function listVisitors(actor: Actor, q = "", take = 200) {
  assertCan(actor, "sensitive");
  const key = fold(q);
  const rows = await db.visitor.findMany({
    where: { arrivedAt: { gte: startOfDay(addMonths(today(), -KEEP_MONTHS)) } },
    orderBy: { id: "desc" },
    include: { booking: { select: { code: true, primaryGuest: { select: { fullName: true } } } }, recordedBy: { select: { fullName: true } } },
  });
  const found = rows.filter((v) => !key || fold(`${v.fullName} ${v.idNumber} ${v.phone} ${v.roomNumber} ${v.booking.primaryGuest.fullName}`).includes(key));
  return take ? found.slice(0, take) : found;
}

export async function exportVisitors(actor: Actor) {
  const rows = await listVisitors(actor, "", 0);
  await audit(db, actor, { action: "EXPORT", entity: "Visitor", summary: `Xuất sổ người đến thăm (${rows.length} dòng)` });
  return toXlsx(
    "Người đến thăm",
    ["Họ tên", "Loại giấy tờ", "Số giấy tờ", "SĐT", "Phòng", "Khách được thăm", "Mã booking", "Vào lúc", "Ra lúc", "Ghi chú", "Người ghi"],
    rows.map((v) => [v.fullName, ID_TYPE[v.idType], v.idNumber, v.phone, v.roomNumber, v.booking.primaryGuest.fullName, v.booking.code, formatDateTime(v.arrivedAt), v.leftAt ? formatDateTime(v.leftAt) : "", v.notes, v.recordedBy?.fullName ?? ""]),
  );
}

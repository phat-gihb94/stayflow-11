import { z } from "zod";
import { addMonths, formatDateTime, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { cleanPhoto, readStored, removeStored, withPhotos } from "@/lib/files";
import { ID_TYPE } from "@/lib/labels";
import { assertCan, type Actor } from "@/lib/permissions";
import { toXlsx } from "@/lib/sheet";
import { fold } from "@/lib/text";
import { parse, zId, zText } from "@/lib/validate";
import type { IdType } from "@/generated/prisma/client";
import { audit } from "./audit";
import { mustRead } from "./guests";
import { getSettingRow } from "./settings";

/** Thông tin khách và người đến thăm phải giữ ít nhất chừng này tháng (SPEC 9). App không tự xóa. */
export const KEEP_MONTHS = 36;

type Photos = { front?: Buffer; back?: Buffer };

export async function addVisitor(actor: Actor, raw: unknown, photos: Photos = {}) {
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
  await withPhotos("visitors", photos.front || photos.back ? photos : await earlierPhotos(input), ({ front, back }) =>
    db.$transaction(async (tx) => {
      const b = await tx.booking.findUnique({ where: { id: input.bookingId }, include: { room: true } });
      if (!b || b.status !== "CHECKED_IN") throw new AppError("Chỉ ghi người đến thăm khi khách đang ở.");
      const v = await tx.visitor.create({ data: { ...input, roomNumber: b.room.roomNumber, recordedById: actor.id, idFrontPath: front, idBackPath: back } });
      await audit(tx, actor, { action: "VISITOR", entity: "Visitor", entityId: v.id, summary: `Ghi người đến thăm ${v.fullName}, phòng ${v.roomNumber} (${b.code})` });
    }),
  );
}

/** Người từng đến với đúng số giấy tờ này: dùng lại ảnh cũ, không phải chụp lại. */
async function earlierPhotos(who: { idType: IdType; idNumber: string }): Promise<Photos> {
  const v = await db.visitor.findFirst({ where: { idType: who.idType, idNumber: who.idNumber, OR: hasPhoto }, orderBy: { id: "desc" } });
  const read = (file: string | null | undefined) => (file ? (readStored(file) ?? undefined) : undefined);
  return { front: read(v?.idFrontPath), back: read(v?.idBackPath) };
}

const hasPhoto = [{ idFrontPath: { not: null } }, { idBackPath: { not: null } }];

/** Bổ sung ảnh cho người đã ghi trong sổ. */
export async function saveVisitorPhotos(actor: Actor, id: number, photos: Photos) {
  assertCan(actor, "operate");
  if (!photos.front && !photos.back) throw new AppError("Hãy chọn ảnh.", { front: "Chưa chọn ảnh." });
  await withPhotos("visitors", photos, async ({ front, back }) => {
    const before = await db.$transaction(async (tx) => {
      const v = await tx.visitor.findUnique({ where: { id } });
      if (!v) throw new AppError("Không tìm thấy người này.");
      await tx.visitor.update({ where: { id }, data: { idFrontPath: front, idBackPath: back } });
      await audit(tx, actor, { action: "PHOTO", entity: "Visitor", entityId: id, summary: `Tải ảnh giấy tờ của người đến thăm ${v.fullName}` });
      return v;
    });
    if (front) removeStored(before.idFrontPath);
    if (back) removeStored(before.idBackPath);
  });
}

export async function readVisitorPhoto(actor: Actor, id: number, side: "truoc" | "sau") {
  assertCan(actor, "sensitive");
  const v = await db.visitor.findUnique({ where: { id }, select: { idFrontPath: true, idBackPath: true } });
  const file = side === "truoc" ? v?.idFrontPath : v?.idBackPath;
  return file ? readStored(file) : null;
}

export async function deleteVisitorPhotos(actor: Actor, id: number) {
  assertCan(actor, "operate");
  const v = await db.$transaction(async (tx) => {
    const row = await tx.visitor.findUnique({ where: { id } });
    if (!row || (!row.idFrontPath && !row.idBackPath)) throw new AppError("Không còn ảnh để xóa.");
    await tx.visitor.update({ where: { id }, data: { idFrontPath: null, idBackPath: null } });
    await audit(tx, actor, { action: "DELETE_PHOTO", entity: "Visitor", entityId: id, summary: `Xóa ảnh giấy tờ của người đến thăm ${row.fullName}` });
    return row;
  });
  removeStored(v.idFrontPath);
  removeStored(v.idBackPath);
}

/** Đọc ảnh vừa chụp để điền sẵn, chưa lưu gì. */
export async function readVisitorPapers(actor: Actor, photos: Photos) {
  assertCan(actor, "operate");
  const list = [photos.front, photos.back].filter((p) => p !== undefined);
  if (list.length === 0) throw new AppError("Hãy chọn ảnh.");
  const { fields, warnings } = await mustRead(await Promise.all(list.map(cleanPhoto)));
  return { fullName: fields.fullName ?? "", idType: fields.idType ?? "", idNumber: fields.idNumber ?? "", warnings };
}

/** Người đến thăm quá thời hạn giữ ảnh trong Cấu hình. */
export async function visitorsWithExpiredPhotos(actor: Actor) {
  assertCan(actor, "operate");
  const { idPhotoRetentionMonths } = await getSettingRow();
  return db.visitor.findMany({ where: { OR: hasPhoto, arrivedAt: { lt: startOfDay(addMonths(today(), -idPhotoRetentionMonths)) } }, orderBy: { id: "asc" }, select: { id: true, fullName: true, arrivedAt: true } });
}

/** Những người từng đến, mỗi người một dòng, để gợi ý khi ghi lại. */
export async function knownVisitors(actor: Actor) {
  assertCan(actor, "operate");
  const rows = await db.visitor.findMany({ orderBy: { id: "desc" }, take: 1000, select: { fullName: true, idType: true, idNumber: true, phone: true } });
  return [...new Map([...rows].reverse().map((v) => [`${v.idType}${v.idNumber}`, v])).values()].reverse().slice(0, 300);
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
  return (await db.visitor.findMany({ where: { bookingId }, orderBy: { id: "desc" } })).map(hidePaths);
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
  return (take ? found.slice(0, take) : found).map(hidePaths);
}

const hidePaths = <T extends { idFrontPath: string | null; idBackPath: string | null }>({ idFrontPath, idBackPath, ...v }: T) => ({ ...v, hasFront: !!idFrontPath, hasBack: !!idBackPath });

export async function exportVisitors(actor: Actor) {
  const rows = await listVisitors(actor, "", 0);
  await audit(db, actor, { action: "EXPORT", entity: "Visitor", summary: `Xuất sổ người đến thăm (${rows.length} dòng)` });
  return toXlsx(
    "Người đến thăm",
    ["Họ tên", "Loại giấy tờ", "Số giấy tờ", "SĐT", "Phòng", "Khách được thăm", "Mã booking", "Vào lúc", "Ra lúc", "Ghi chú", "Người ghi"],
    rows.map((v) => [v.fullName, ID_TYPE[v.idType], v.idNumber, v.phone, v.roomNumber, v.booking.primaryGuest.fullName, v.booking.code, formatDateTime(v.arrivedAt), v.leftAt ? formatDateTime(v.leftAt) : "", v.notes, v.recordedBy?.fullName ?? ""]),
  );
}

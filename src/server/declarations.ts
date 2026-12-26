import { countryName } from "@/lib/countries";
import { formatDateTime, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { declarationDeadline, isForeign, missingForDeclaration } from "@/lib/declaration";
import { AppError } from "@/lib/errors";
import { GENDER, ID_TYPE } from "@/lib/labels";
import { assertCan, type Actor } from "@/lib/permissions";
import { toCsv, toXlsx } from "@/lib/sheet";
import { audit } from "./audit";

export type GuestKind = "nuoc-ngoai" | "viet-nam";

/** Người đã đến mà chưa khai báo vẫn nằm trong danh sách kể cả khi đã đi. */
export async function listDeclarations(actor: Actor, kind: GuestKind, done: boolean) {
  assertCan(actor, "operate");
  const rows = await db.bookingGuest.findMany({
    where: {
      arrivedAt: { not: null },
      declaredAt: done ? { not: null } : null,
      guest: { nationality: kind === "viet-nam" ? "VN" : { not: "VN" } },
    },
    orderBy: done ? { declaredAt: "desc" } : { arrivedAt: "asc" },
    take: done ? 100 : undefined,
    include: {
      guest: true,
      declaredBy: { select: { fullName: true } },
      booking: { select: { id: true, code: true, checkOutDate: true, room: { select: { roomNumber: true } } } },
    },
  });
  const now = new Date();
  return rows.map((r) => {
    const deadline = declarationDeadline(r.guest.nationality, r.arrivedAt!);
    return {
      id: r.id,
      guestId: r.guestId,
      booking: r.booking,
      guest: r.guest,
      arrivedAt: r.arrivedAt!,
      leftAt: r.leftAt,
      declaredAt: r.declaredAt,
      declaredBy: r.declaredBy?.fullName ?? null,
      declarationRef: r.declarationRef,
      deadline,
      late: !r.declaredAt && deadline <= now,
      missing: missingForDeclaration(r.guest),
    };
  });
}

export async function pendingCounts(actor: Actor) {
  assertCan(actor, "view");
  const where = { arrivedAt: { not: null }, declaredAt: null };
  const [foreign, vietnamese] = await Promise.all([
    db.bookingGuest.count({ where: { ...where, guest: { nationality: { not: "VN" } } } }),
    db.bookingGuest.count({ where: { ...where, guest: { nationality: "VN" } } }),
  ]);
  return { foreign, vietnamese };
}

export async function markDeclared(actor: Actor, id: number, declarationRef: string) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.bookingGuest.updateMany({
      where: { id, arrivedAt: { not: null }, declaredAt: null },
      data: { declaredAt: new Date(), declaredById: actor.id, declarationRef: declarationRef.trim().slice(0, 100) },
    });
    if (count === 0) throw new AppError("Khách này đã được đánh dấu khai báo.");
    const row = await tx.bookingGuest.findUniqueOrThrow({ where: { id }, include: { guest: true, booking: true } });
    await audit(tx, actor, { action: "DECLARE", entity: "Booking", entityId: row.bookingId, summary: `Đã khai báo lưu trú cho ${row.guest.fullName} (${row.booking.code})` });
  });
}

export async function unmarkDeclared(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.bookingGuest.updateMany({
      where: { id, declaredAt: { not: null } },
      data: { declaredAt: null, declaredById: null, declarationRef: "" },
    });
    if (count === 0) throw new AppError("Khách này chưa được đánh dấu khai báo.");
    const row = await tx.bookingGuest.findUniqueOrThrow({ where: { id }, include: { guest: true, booking: true } });
    await audit(tx, actor, { action: "UNDECLARE", entity: "Booking", entityId: row.bookingId, summary: `Bỏ đánh dấu khai báo của ${row.guest.fullName} (${row.booking.code})` });
  });
}

type Declaration = Awaited<ReturnType<typeof listDeclarations>>[number];

/** Các ô theo thứ tự cần nhập ở mục 9 của SPEC. */
export const declarationFields = (d: Pick<Declaration, "guest" | "arrivedAt" | "booking">): [string, string][] => [
  ["Họ tên", d.guest.fullName],
  ["Giới tính", d.guest.gender ? GENDER[d.guest.gender] : ""],
  ["Ngày sinh", d.guest.dateOfBirth ? formatDay(d.guest.dateOfBirth) : ""],
  ["Quốc tịch", countryName(d.guest.nationality)],
  ["Loại giấy tờ", ID_TYPE[d.guest.idType]],
  ["Số giấy tờ", d.guest.idNumber],
  ...((isForeign(d.guest.nationality)
    ? [
        ["Loại tạm trú", d.guest.residencePermitType],
        ["Tạm trú đến", d.guest.residencePermitExpiry ? formatDay(d.guest.residencePermitExpiry) : ""],
      ]
    : []) as [string, string][]),
  ["Phòng", d.booking.room.roomNumber],
  ["Đến lúc", formatDateTime(d.arrivedAt)],
  ["Dự kiến đi", formatDay(d.booking.checkOutDate)],
];

export async function exportDeclarations(actor: Actor, kind: GuestKind, done: boolean, format: "xlsx" | "csv") {
  const rows = await listDeclarations(actor, kind, done);
  const sample = { guest: { nationality: kind === "viet-nam" ? "VN" : "KR", idType: "PASSPORT" }, arrivedAt: new Date(), booking: { checkOutDate: "2000-01-01", room: {} } };
  const header = [...declarationFields(sample as Declaration).map(([label]) => label), "SĐT", "Mã booking", "Đã khai báo lúc", "Mã xác nhận"];
  const body = rows.map((d) => [
    ...declarationFields(d).map(([, value]) => value),
    d.guest.phone,
    d.booking.code,
    d.declaredAt ? formatDateTime(d.declaredAt) : "",
    d.declarationRef,
  ]);
  await audit(db, actor, { action: "EXPORT", entity: "Guest", summary: `Xuất danh sách khai báo lưu trú (${rows.length} khách ${kind === "viet-nam" ? "Việt Nam" : "nước ngoài"})` });
  return format === "xlsx" ? toXlsx("Khai báo lưu trú", header, body) : toCsv(header, body);
}

import { countryName } from "@/lib/countries";
import { daysBetween, formatDateTime, formatDay, toDay } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { declarationDeadline, isForeign, missingForDeclaration } from "@/lib/declaration";
import { AppError } from "@/lib/errors";
import { GENDER, ID_TYPE } from "@/lib/labels";
import { assertCan, type Actor } from "@/lib/permissions";
import { FOREIGN, PORTAL_GENDER, PORTAL_ID_TYPE, PORTAL_ID_TYPES, PORTAL_NATIONS, PORTAL_REASONS, portalNation, REASON_CHOICES, VIETNAMESE } from "@/lib/portal";
import { toCsv, toWorkbook, toXlsx, type Cell } from "@/lib/sheet";
import { audit } from "./audit";

export type GuestKind = "nuoc-ngoai" | "viet-nam";

const declarationInclude = {
  guest: true,
  declaredBy: { select: { fullName: true } },
  booking: { select: { id: true, code: true, type: true, checkOutDate: true, room: { select: { roomNumber: true } } } },
} as const;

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
    include: declarationInclude,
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
      missing: portalProblems(r.guest),
      nights: daysBetween(toDay(r.arrivedAt!), r.booking.checkOutDate),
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
  await db.$transaction((tx) => declareOne(tx, actor, id, declarationRef));
}

/** Sau khi tải file lên cổng thành công. Một người lỗi thì không đánh dấu ai. */
export async function markManyDeclared(actor: Actor, ids: number[]) {
  assertCan(actor, "operate");
  if (ids.length === 0) throw new AppError("Chưa chọn khách nào.");
  await db.$transaction(async (tx) => {
    for (const id of new Set(ids)) await declareOne(tx, actor, id, "");
  });
}

async function declareOne(tx: Tx, actor: Actor, id: number, declarationRef: string) {
  const { count } = await tx.bookingGuest.updateMany({
    where: { id, arrivedAt: { not: null }, declaredAt: null },
    data: { declaredAt: new Date(), declaredById: actor.id, declarationRef: declarationRef.trim().slice(0, 100) },
  });
  if (count === 0) throw new AppError("Khách này đã được đánh dấu khai báo.");
  const row = await tx.bookingGuest.findUniqueOrThrow({ where: { id }, include: { guest: true, booking: true } });
  await audit(tx, actor, { action: "DECLARE", entity: "Booking", entityId: row.bookingId, summary: `Đã khai báo lưu trú cho ${row.guest.fullName} (${row.booking.code})` });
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

/** Những gì phải bổ sung hoặc sửa thì cổng mới nhận được. */
export function portalProblems(g: Parameters<typeof missingForDeclaration>[0] & { idType: string }): string[] {
  const list = missingForDeclaration(g);
  const foreign = isForeign(g.nationality);
  if (!g.gender && !foreign) list.push("giới tính");
  if (g.gender && !PORTAL_GENDER[g.gender]) list.push("giới tính Nam hoặc Nữ vì cổng không có mục Khác");
  if (foreign && g.idType !== "PASSPORT") list.push("hộ chiếu, vì cổng chỉ nhận số hộ chiếu");
  if (!foreign && !PORTAL_ID_TYPE[g.idType]) list.push("CCCD hoặc hộ chiếu, vì đang ghi loại giấy tờ Khác");
  if (g.idType === "CCCD" && g.idNumber && !/^\d{12}$/.test(g.idNumber.replace(/\s/g, ""))) list.push("số CCCD đủ 12 chữ số");
  if (!portalNation(g.nationality)) list.push("quốc tịch khác, vì cổng không có nước này trong danh mục");
  return list;
}

/** File đúng mẫu tải lên của cổng Bộ Công an. `reasons`: lý do cư trú của từng khách Việt Nam, theo id lượt ở. */
export async function exportForPortal(actor: Actor, kind: GuestKind, ids: number[], reasons: Record<number, string> = {}) {
  assertCan(actor, "operate");
  if (ids.length === 0) throw new AppError("Chưa chọn khách nào.");
  const vietnamese = kind === "viet-nam";
  const rows = await db.bookingGuest.findMany({
    where: { id: { in: ids }, arrivedAt: { not: null }, guest: { nationality: vietnamese ? "VN" : { not: "VN" } } },
    orderBy: { arrivedAt: "asc" },
    include: declarationInclude,
  });
  if (rows.length !== new Set(ids).size) throw new AppError("Danh sách khách đã thay đổi. Hãy tải lại trang rồi xuất lại.");
  for (const { id, guest } of rows) {
    const problems = portalProblems(guest);
    if (problems.length > 0) throw new AppError(`${guest.fullName} cần bổ sung ${problems.join(", ")}.`);
    if (vietnamese && !REASON_CHOICES.includes(reasons[id])) throw new AppError(`Hãy chọn lý do cư trú của ${guest.fullName}.`);
  }
  const body = rows.map(({ id, guest: g, booking: b, arrivedAt, leftAt }, i): Cell[] => {
    const number = g.idNumber.replace(/\s/g, "").toUpperCase();
    const [born, gender, nation] = [formatDay(g.dateOfBirth!), PORTAL_GENDER[g.gender!]!, portalNation(g.nationality)!];
    const [from, to, room] = [formatDay(toDay(arrivedAt!)), formatDay(b.checkOutDate), b.room.roomNumber];
    return vietnamese
      ? [String(i + 1), g.fullName, born, gender, nation, PORTAL_ID_TYPE[g.idType]!, "", number, g.phone, "", "", "", "", from, to, room, reasons[id], "", ""]
      : [String(i + 1), g.fullName, born, "D - Ngày", gender, nation, number, room, from, to, leftAt ? formatDay(toDay(leftAt)) : "", formatDay(g.residencePermitExpiry!)];
  });
  await audit(db, actor, { action: "EXPORT", entity: "Guest", summary: `Xuất file tải lên cổng Bộ Công an (${rows.length} khách ${vietnamese ? "Việt Nam" : "nước ngoài"})` });
  const template = vietnamese ? VIETNAMESE : FOREIGN;
  const main = { name: template.sheet, title: template.title, header: template.header, rows: [...template.sample, ...body] };
  const at = (list: string[], i: number) => list[i] ?? "";
  const genders = Object.values(PORTAL_GENDER) as string[];
  return toWorkbook(
    vietnamese
      ? [
          main,
          // Địa chỉ không bắt buộc và app để trống, nên hai danh mục này chỉ giữ tên cột.
          { name: "TINH_THANH", header: ["MATT", "TENTT", "DISPLAY"], rows: [] },
          { name: "PHUONG_XA", header: ["MA_PHUONG_XA", "TEN_PHUONG_XA", "MATT", "DISPLAY"], rows: [] },
          {
            name: "DANH_MUC",
            header: ["LOẠI GIẤY TỜ", "NƠI CƯ TRÚ HIỆN NAY", "LÝ DO CƯ TRÚ", "GIỚI TÍNH", "QUỐC TỊCH"],
            rows: PORTAL_NATIONS.map((n, i) => [at(PORTAL_ID_TYPES, i), at(["1 - Thường trú", "2 - Tạm trú", "3 - Khác"], i), at(PORTAL_REASONS, i), at(genders, i), n]),
          },
        ]
      : [{ name: "Lookup", header: [PORTAL_NATIONS[0], genders[1], "D - Ngày"], rows: PORTAL_NATIONS.slice(1).map((n, i) => [n, at([genders[0]], i), at(["M - Tháng", "Y - Năm"], i)]) }, main],
  );
}

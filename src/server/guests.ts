import { z } from "zod";
import { isCountry } from "@/lib/countries";
import { addMonths, today, toDay } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { readStored, removeStored, withPhotos } from "@/lib/files";
import { assertCan, type Actor } from "@/lib/permissions";
import { personStays, roomStays } from "@/lib/stays";
import { fold } from "@/lib/text";
import { parse, STALE, zDay, zId, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import { readPapers } from "./read-papers";
import { getSettingRow } from "./settings";

const emptyToNull = (v: unknown) => (v === "" || v == null ? null : v);
const optionalDay = z.preprocess(emptyToNull, zDay.nullable());

const guestSchema = z
  .object({
    fullName: z.string("Hãy nhập họ tên.").trim().min(1, "Hãy nhập họ tên.").max(100),
    gender: z.preprocess(emptyToNull, z.enum(["MALE", "FEMALE", "OTHER"]).nullable()),
    dateOfBirth: optionalDay.refine((v) => !v || (v > "1900-01-01" && v <= today()), "Ngày sinh không hợp lệ."),
    nationality: z.string("Hãy chọn quốc tịch.").refine(isCountry, "Hãy chọn quốc tịch."),
    idType: z.enum(["PASSPORT", "CCCD", "OTHER"]),
    idNumber: z.string().default("").transform((v) => v.replace(/[\s.-]/g, "").toUpperCase()).pipe(z.string().max(30, "Tối đa 30 ký tự.")),
    idIssueDate: optionalDay.refine((v) => !v || (v > "1950-01-01" && v <= today()), "Ngày cấp không hợp lệ."),
    idIssuePlace: zText(150),
    idExpiry: optionalDay,
    permanentAddress: zText(300),
    residencePermitType: zText(60),
    residencePermitExpiry: optionalDay,
    phone: zText(30),
    email: zText(100),
    licensePlate: zText(20),
    notes: zText(1000),
  })
  .superRefine((g, ctx) => {
    if (g.idType === "CCCD" && g.idNumber && !/^\d{12}$/.test(g.idNumber))
      ctx.addIssue({ code: "custom", path: ["idNumber"], message: "CCCD có 12 chữ số." });
    if (g.idIssueDate && g.idExpiry && g.idExpiry <= g.idIssueDate) ctx.addIssue({ code: "custom", path: ["idExpiry"], message: "Phải sau ngày cấp." });
  });

async function assertUniqueId(tx: Tx, g: { nationality: string; idNumber: string }, exceptId?: number) {
  if (!g.idNumber) return;
  const same = await tx.guest.findFirst({ where: { idNumber: g.idNumber, nationality: g.nationality, NOT: { id: exceptId ?? 0 } } });
  if (same) throw new AppError("Khách này đã có trong danh sách.", { idNumber: `Số này là của ${same.fullName}. Hãy chọn khách cũ.` });
}

/** Tạo nhanh khi đặt phòng: chỉ cần tên và quốc tịch, giấy tờ bổ sung sau. */
export async function createGuestIn(tx: Tx, actor: Actor, quick: { fullName: string; nationality: string; phone: string }) {
  const data = parse(guestSchema, { ...quick, idType: quick.nationality === "VN" ? "CCCD" : "PASSPORT" });
  const guest = await tx.guest.create({ data });
  await audit(tx, actor, { action: "CREATE", entity: "Guest", entityId: guest.id, summary: `Thêm khách ${guest.fullName}` });
  return guest;
}

export async function updateGuest(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { id, version } = parse(z.object({ id: zId, version: zVersion }), raw);
  const data = parse(guestSchema, raw);
  await db.$transaction(async (tx) => {
    await assertUniqueId(tx, data, id);
    const before = await tx.guest.findUnique({ where: { id } });
    const { count } = await tx.guest.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
    if (!before || count === 0) throw new AppError(STALE);
    await audit(tx, actor, { action: "UPDATE", entity: "Guest", entityId: id, summary: `Sửa thông tin khách ${data.fullName}`, before, after: data });
  });
}

/** Tìm không phân biệt dấu. Vài nghìn khách vẫn nhanh nên lọc thẳng trong bộ nhớ. */
export async function searchGuests(actor: Actor, q: string, take = 100) {
  assertCan(actor, "operate");
  const key = fold(q);
  const rows = await db.guest.findMany({
    orderBy: { id: "desc" },
    select: { id: true, fullName: true, nationality: true, phone: true, idNumber: true, idFrontPath: true, residencePermitExpiry: true },
  });
  return rows
    .filter((g) => !key || fold(`${g.fullName} ${g.idNumber} ${g.phone.replace(/\s/g, "")} ${g.phone}`).includes(key))
    .slice(0, take)
    .map(({ idFrontPath, ...g }) => ({ ...g, hasPhoto: !!idFrontPath }));
}

/** Ai đang ở phòng nào: mỗi phòng có khách một dòng, đủ mọi người trong phòng. */
export async function listInHouse(actor: Actor, q = "") {
  assertCan(actor, "operate");
  const rows = await db.booking.findMany({
    where: { status: "CHECKED_IN" },
    select: {
      id: true,
      primaryGuestId: true,
      checkOutDate: true,
      room: { select: { roomNumber: true } },
      guests: { where: { leftAt: null }, orderBy: { id: "asc" }, select: { guest: { select: { id: true, fullName: true, nationality: true, idType: true, idNumber: true, phone: true, idFrontPath: true } } } },
    },
  });
  const key = fold(q);
  return rows
    .map((b) => ({
      bookingId: b.id,
      checkOutDate: b.checkOutDate,
      roomNumber: b.room.roomNumber,
      guests: b.guests
        .map(({ guest: { idFrontPath, ...g } }) => ({ ...g, hasPhoto: !!idFrontPath }))
        .sort((x, y) => Number(y.id === b.primaryGuestId) - Number(x.id === b.primaryGuestId)),
    }))
    .filter((r) => !key || fold(`${r.roomNumber} ${r.guests.map((g) => `${g.fullName} ${g.idNumber} ${g.phone.replace(/\s/g, "")} ${g.phone}`).join(" ")}`).includes(key))
    .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber));
}

export async function getGuest(actor: Actor, id: number) {
  assertCan(actor, "sensitive");
  if (!Number.isInteger(id)) return null;
  const guest = await db.guest.findUnique({
    where: { id },
    include: {
      stays: {
        orderBy: { id: "desc" },
        select: {
          id: true,
          arrivedAt: true,
          leftAt: true,
          booking: {
            select: {
              id: true,
              status: true,
              checkInDate: true,
              checkOutDate: true,
              actualCheckInAt: true,
              actualCheckOutAt: true,
              room: { select: { roomNumber: true } },
              stays: { orderBy: { fromDate: "asc" }, select: { fromDate: true, toDate: true, room: { select: { roomNumber: true } } } },
            },
          },
        },
      },
    },
  });
  if (!guest) return null;
  const { idFrontPath, idBackPath, stays, ...rest } = guest;
  return {
    ...rest,
    hasFront: !!idFrontPath,
    hasBack: !!idBackPath,
    stays: stays.map(({ id: key, arrivedAt, leftAt, booking: b }) => {
      const lived = b.status === "CHECKED_IN" || b.status === "CHECKED_OUT";
      const segments = b.stays.map((s) => ({ roomNumber: s.room.roomNumber, fromDate: s.fromDate, toDate: s.toDate }));
      return {
        key,
        bookingId: b.id,
        status: b.status,
        checkInDate: b.checkInDate,
        checkOutDate: b.checkOutDate,
        roomNumber: b.room.roomNumber,
        rooms: lived ? personStays(roomStays(segments, b, today()), b, { arrivedAt, leftAt }) : [],
      };
    }),
  };
}

// ───────────── Ảnh giấy tờ ─────────────

export async function savePhotos(actor: Actor, guestId: number, photos: { front?: Buffer; back?: Buffer }) {
  assertCan(actor, "operate");
  if (!photos.front && !photos.back) throw new AppError("Hãy chọn ảnh.", { front: "Chưa chọn ảnh." });
  await withPhotos("guests", photos, async ({ front, back }) => {
    const before = await db.$transaction(async (tx) => {
      const g = await tx.guest.findUnique({ where: { id: guestId } });
      if (!g) throw new AppError("Không tìm thấy khách.");
      await tx.guest.update({ where: { id: guestId }, data: { idFrontPath: front, idBackPath: back, version: { increment: 1 } } });
      await audit(tx, actor, { action: "PHOTO", entity: "Guest", entityId: guestId, summary: `Tải ảnh giấy tờ của ${g.fullName}` });
      return g;
    });
    if (front) removeStored(before.idFrontPath);
    if (back) removeStored(before.idBackPath);
  });
}

export async function readPhoto(actor: Actor, guestId: number, side: "truoc" | "sau") {
  assertCan(actor, "sensitive");
  const g = await db.guest.findUnique({ where: { id: guestId }, select: { idFrontPath: true, idBackPath: true } });
  const file = side === "truoc" ? g?.idFrontPath : g?.idBackPath;
  return file ? readStored(file) : null;
}

/** Đọc thông tin từ ảnh đã lưu. Chỉ trả về để điền sẵn vào form, không tự ghi vào hồ sơ. */
export async function readGuestPapers(actor: Actor, guestId: number) {
  assertCan(actor, "operate");
  const photos = (await Promise.all([readPhoto(actor, guestId, "truoc"), readPhoto(actor, guestId, "sau")])).filter((p) => p !== null);
  if (photos.length === 0) throw new AppError("Chưa có ảnh giấy tờ. Hãy lưu ảnh trước.");
  return mustRead(photos);
}

export async function mustRead(photos: Buffer[]) {
  const reading = await readPapers(photos);
  if (!reading)
    throw new AppError("Không đọc được. Hãy chụp lại: CCCD phải thấy rõ mã QR, hộ chiếu phải thấy trọn hai dòng mã ở cuối trang có ảnh, đủ sáng và không lóa. Hoặc nhập tay.");
  return reading;
}

export async function deletePhotos(actor: Actor, guestId: number) {
  assertCan(actor, "operate");
  const g = await db.$transaction(async (tx) => {
    const guest = await tx.guest.findUnique({ where: { id: guestId } });
    if (!guest || (!guest.idFrontPath && !guest.idBackPath)) throw new AppError("Không còn ảnh để xóa.");
    await tx.guest.update({ where: { id: guestId }, data: { idFrontPath: null, idBackPath: null, version: { increment: 1 } } });
    await audit(tx, actor, { action: "DELETE_PHOTO", entity: "Guest", entityId: guestId, summary: `Xóa ảnh giấy tờ của ${guest.fullName}` });
    return guest;
  });
  removeStored(g.idFrontPath);
  removeStored(g.idBackPath);
}

/** Khách đã đi quá thời hạn giữ ảnh (Cấu hình) và không còn booking nào đang mở. */
export async function guestsWithExpiredPhotos(actor: Actor) {
  assertCan(actor, "operate");
  const { idPhotoRetentionMonths } = await getSettingRow();
  const limit = addMonths(today(), -idPhotoRetentionMonths);
  const rows = await db.guest.findMany({
    where: {
      OR: [{ idFrontPath: { not: null } }, { idBackPath: { not: null } }],
      stays: { none: { booking: { OR: [{ status: { in: ["CONFIRMED", "CHECKED_IN"] } }, { checkOutDate: { gt: limit } }] } } },
    },
    select: { id: true, fullName: true, createdAt: true },
  });
  return rows.filter((g) => toDay(g.createdAt) <= limit).map(({ id, fullName }) => ({ id, fullName }));
}

// ───────────── Người ở trong booking ─────────────

const addSchema = z.object({
  bookingId: zId,
  guestId: z.preprocess((v) => (v === "" || v == null ? undefined : v), zId.optional()),
  fullName: zText(100),
  nationality: z.string().default(""),
  phone: zText(30),
});

export async function addBookingGuest(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(addSchema, raw);
  await db.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: input.bookingId } });
    if (!b || !["CONFIRMED", "CHECKED_IN"].includes(b.status)) throw new AppError("Booking này đã kết thúc.");
    const guestId = input.guestId ?? (await createGuestIn(tx, actor, input)).id;
    const guest = await tx.guest.findUniqueOrThrow({ where: { id: guestId } });
    const key = { bookingId_guestId: { bookingId: b.id, guestId } };
    const existing = await tx.bookingGuest.findUnique({ where: key });
    if (existing && !existing.leftAt) throw new AppError(`${guest.fullName} đã có trong booking này.`);
    const arrivedAt = b.status === "CHECKED_IN" ? new Date() : null;
    // Người đã rời đi nay quay lại thì phải khai báo lại.
    if (existing)
      await tx.bookingGuest.update({ where: key, data: { arrivedAt, leftAt: null, declaredAt: null, declaredById: null, declarationRef: "" } });
    else await tx.bookingGuest.create({ data: { bookingId: b.id, guestId, arrivedAt } });
    await audit(tx, actor, { action: "ADD_GUEST", entity: "Booking", entityId: b.id, summary: `Thêm ${guest.fullName} vào ${b.code}` });
  });
}

/** Chưa đến thì bỏ khỏi booking; đã ở thì ghi nhận rời đi để giữ lịch sử khai báo. */
export async function removeBookingGuest(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const g = await tx.bookingGuest.findUnique({ where: { id }, include: { guest: true, booking: true } });
    if (!g || g.leftAt) throw new AppError("Người này không còn trong booking.");
    if (g.guestId === g.booking.primaryGuestId) throw new AppError("Đây là người đại diện booking nên không bỏ được.");
    if (g.arrivedAt) await tx.bookingGuest.update({ where: { id }, data: { leftAt: new Date() } });
    else await tx.bookingGuest.delete({ where: { id } });
    await audit(tx, actor, {
      action: "REMOVE_GUEST",
      entity: "Booking",
      entityId: g.bookingId,
      summary: `${g.guest.fullName} ${g.arrivedAt ? "rời khỏi" : "được bỏ khỏi"} ${g.booking.code}`,
    });
  });
}

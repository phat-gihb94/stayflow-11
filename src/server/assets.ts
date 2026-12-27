import { z } from "zod";
import { ASSET_CONDITION, assetKey, awaitingRepair, countOf, ISSUE_KIND, issueLine, type AssetCondition, type AssetState, type IssueKind } from "@/lib/assets";
import { today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { formatReading, formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { parse, STALE, zCheck, zId, zMoney, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import { getSettingRow } from "./settings";

const MAX_ROWS = 100;
const zCount = z.coerce.number("Nhập số.").int("Nhập số nguyên.").min(1, "Từ 1.").max(999, "Tối đa 999.");
/** Ô tiền được để trống, hiểu là 0. */
const zMoneyOrBlank = z.preprocess((v) => (v == null || v === "" ? "0" : v), zMoney);

// ───────────── Danh sách của từng phòng ─────────────

type Reader = Pick<Tx, "roomAsset" | "assetIssue">;

/** Danh sách của phòng kèm số cái đang hỏng, đang thiếu. Hai số này lấy từ việc bảo trì chưa xong, nên sửa hoặc thay xong là tự hết. */
async function assetsOf(tx: Reader, roomId: number) {
  const [assets, open] = await Promise.all([
    tx.roomAsset.findMany({ where: { roomId }, orderBy: { id: "asc" } }),
    tx.assetIssue.findMany({ where: { maintenance: { status: "PENDING" }, bookingAsset: { asset: { roomId } } }, select: { kind: true, quantity: true, bookingAsset: { select: { assetId: true } } } }),
  ]);
  return assets.map((a) => {
    const mine: AssetState[] = open.filter((i) => i.bookingAsset.assetId === a.id);
    return { ...a, damaged: countOf(mine, "DAMAGED"), lost: countOf(mine, "LOST") };
  });
}

export async function getRoomAssets(actor: Actor, roomId: number) {
  assertCan(actor, "operate");
  if (!Number.isInteger(roomId)) return null;
  const room = await db.room.findUnique({ where: { id: roomId }, select: { id: true, roomNumber: true, roomType: true, version: true } });
  return room && { room, assets: await assetsOf(db, roomId) };
}

export async function assetCounts(actor: Actor) {
  assertCan(actor, "operate");
  const rooms = await db.room.findMany({ orderBy: { roomNumber: "asc" }, select: { id: true, roomNumber: true, roomType: true, _count: { select: { assets: true } } } });
  return rooms.map(({ _count, ...r }) => ({ ...r, count: _count.assets }));
}

const zRow = z.object({
  id: zId.nullish(),
  name: zText(80).refine((v) => v !== "", "Hãy nhập tên."),
  nameEn: zText(80),
  quantity: zCount,
  condition: z.enum(Object.keys(ASSET_CONDITION) as AssetCondition[], "Hãy chọn tình trạng."),
  price: zMoneyOrBlank,
  note: zText(200),
});

/** Lưu cả bảng một lần. Món không còn trong bảng thì bị xóa; biên bản đã lập không đổi. */
export async function saveRoomAssets(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ roomId: zId, version: zVersion, rows: z.array(zRow).max(MAX_ROWS, `Tối đa ${MAX_ROWS} món mỗi phòng.`) }), raw);
  const seen = new Set<string>();
  input.rows.forEach((r, i) => {
    if (seen.has(assetKey(r.name))) throw new AppError(`Món "${r.name}" bị ghi hai lần. Hãy gộp lại và sửa số lượng.`, { [`rows.${i}.name`]: "Đã có ở dòng trên." });
    seen.add(assetKey(r.name));
  });
  await db.$transaction(async (tx) => {
    // Dùng số phiên bản của phòng để hai người cùng sửa không đè lên nhau.
    const { count } = await tx.room.updateMany({ where: { id: input.roomId, version: input.version }, data: { version: { increment: 1 } } });
    if (count === 0) throw new AppError(STALE);
    const room = await tx.room.findUniqueOrThrow({ where: { id: input.roomId }, include: { assets: { orderBy: { id: "asc" } } } });
    const kept = new Set(input.rows.flatMap((r) => (r.id ? [r.id] : [])));
    if ([...kept].some((id) => !room.assets.some((a) => a.id === id))) throw new AppError(STALE);
    await tx.roomAsset.deleteMany({ where: { roomId: room.id, id: { notIn: [...kept] } } });
    for (const { id, ...data } of input.rows) {
      if (id) await tx.roomAsset.update({ where: { id }, data });
      else await tx.roomAsset.create({ data: { ...data, roomId: room.id } });
    }
    await audit(tx, actor, { action: "ASSETS", entity: "Room", entityId: room.id, summary: `Sửa danh sách tài sản phòng ${room.roomNumber}: ${input.rows.length} món`, before: room.assets, after: input.rows });
  });
}

/** Chép sang phòng khác: thêm món phòng đó chưa có. Món trùng tên chỉ đổi khi được yêu cầu, và không bao giờ xóa món nào. */
export async function copyRoomAssets(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ fromId: zId, toIds: z.array(zId).min(1, "Hãy chọn ít nhất một phòng."), update: zCheck }), raw);
  return db.$transaction(async (tx) => {
    const from = await tx.room.findUniqueOrThrow({ where: { id: input.fromId }, include: { assets: { orderBy: { id: "asc" } } } });
    if (from.assets.length === 0) throw new AppError(`Phòng ${from.roomNumber} chưa có danh sách để chép.`);
    const rooms = await tx.room.findMany({ where: { id: { in: input.toIds.filter((id) => id !== from.id) } }, orderBy: { roomNumber: "asc" }, include: { assets: true } });
    if (rooms.length === 0) throw new AppError("Hãy chọn phòng khác để chép sang.");
    const done: string[] = [];
    for (const room of rooms) {
      const have = new Map(room.assets.map((a) => [assetKey(a.name), a.id]));
      const fresh = from.assets.filter((a) => !have.has(assetKey(a.name)));
      if (room.assets.length + fresh.length > MAX_ROWS) throw new AppError(`Phòng ${room.roomNumber} sẽ vượt ${MAX_ROWS} món.`);
      // Ghi chú và lỗi là chuyện riêng của món đồ ở phòng gốc nên không chép.
      await tx.roomAsset.createMany({
        data: fresh.map((a) => ({ roomId: room.id, name: a.name, nameEn: a.nameEn, quantity: a.quantity, price: a.price, condition: a.condition === "FAULTY" ? "GOOD" : a.condition })),
      });
      const same = input.update ? from.assets.filter((a) => have.has(assetKey(a.name))) : [];
      for (const a of same) await tx.roomAsset.update({ where: { id: have.get(assetKey(a.name))! }, data: { nameEn: a.nameEn, quantity: a.quantity, price: a.price } });
      await tx.room.update({ where: { id: room.id }, data: { version: { increment: 1 } } });
      const what = [`thêm ${fresh.length} món`, same.length > 0 && `cập nhật ${same.length} món`].filter(Boolean).join(", ");
      done.push(`${room.roomNumber}: ${what}`);
      await audit(tx, actor, { action: "ASSETS", entity: "Room", entityId: room.id, summary: `Chép danh sách tài sản từ ${from.roomNumber} sang ${room.roomNumber}: ${what}`, before: room.assets });
    }
    return `Đã chép. ${done.join("; ")}.`;
  });
}

// ───────────── Bàn giao cho khách ─────────────

/** Món đang mất thì trừ ra, món đang hỏng thì ghi rõ, để khách mới không phải đền lỗi của khách cũ. */
const handed = (assets: Awaited<ReturnType<typeof assetsOf>>) =>
  assets
    .map((a) => ({
      assetId: a.id,
      roomId: a.roomId,
      name: a.name,
      nameEn: a.nameEn,
      quantity: a.quantity - a.lost,
      condition: a.damaged ? ("FAULTY" as const) : a.condition,
      price: a.price,
      note: [a.damaged > 0 && awaitingRepair(a.damaged), a.note].filter(Boolean).join(". "),
    }))
    .filter((a) => a.quantity > 0);

/** Chốt danh sách giao cho khách. Gọi trong giao dịch nhận phòng hoặc chuyển phòng. */
export async function handOver(tx: Tx, bookingId: number, roomId: number) {
  const rows = handed(await assetsOf(tx, roomId));
  if (rows.length) await tx.bookingAsset.createMany({ data: rows.map((r) => ({ ...r, bookingId })) });
  return rows.length;
}

const itemInclude = { room: { select: { roomNumber: true } }, issues: { orderBy: { id: "asc" }, include: { extra: { select: { amount: true, invoiceId: true } }, maintenance: { select: { status: true } } } } } as const;

/** Tài sản đã giao cho một booking và kết quả kiểm tra. `room` là số món của phòng hiện tại, để biết có gì mà lấy. */
export async function bookingAssets(actor: Actor, bookingId: number) {
  assertCan(actor, "operate");
  if (!Number.isInteger(bookingId)) return null;
  const b = await db.booking.findUnique({
    where: { id: bookingId },
    select: { roomId: true, status: true, assetsCheckedAt: true, assetsCheckedBy: true, room: { select: { _count: { select: { assets: true } } } }, assets: { orderBy: { id: "asc" }, include: itemInclude } },
  });
  return b && { roomId: b.roomId, status: b.status, checkedAt: b.assetsCheckedAt, checkedBy: b.assetsCheckedBy, items: b.assets, roomCount: b.room._count.assets };
}
export type BookingAssets = NonNullable<Awaited<ReturnType<typeof bookingAssets>>>;

async function claim(tx: Tx, input: { bookingId: number; version: number }) {
  const { count } = await tx.booking.updateMany({ where: { id: input.bookingId, version: input.version }, data: { version: { increment: 1 } } });
  if (count === 0) throw new AppError(STALE);
  return tx.booking.findUniqueOrThrow({
    where: { id: input.bookingId },
    include: { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } }, assets: { include: { issues: true } } },
  });
}

/** Khách nhận phòng trước khi có danh sách, hoặc danh sách vừa sửa: chốt lại theo phòng hiện tại. */
export async function refreshHandover(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, version: zVersion }), raw);
  await db.$transaction(async (tx) => {
    const b = await claim(tx, input);
    if (b.status !== "CHECKED_IN") throw new AppError("Chỉ lấy lại danh sách khi khách đang ở.");
    const mine = b.assets.filter((a) => a.roomId === b.roomId);
    if (mine.some((a) => a.issues.length)) throw new AppError("Đã ghi món hỏng hoặc mất. Hãy bỏ các món đó trước rồi mới lấy lại danh sách.");
    await tx.bookingAsset.deleteMany({ where: { id: { in: mine.map((a) => a.id) } } });
    const count = await handOver(tx, b.id, b.roomId);
    if (count === 0) throw new AppError(`Phòng ${b.room.roomNumber} chưa có danh sách tài sản.`);
    await tx.booking.update({ where: { id: b.id }, data: { assetsCheckedAt: null, assetsCheckedBy: "" } });
    await audit(tx, actor, { action: "ASSETS", entity: "Booking", entityId: b.id, summary: `Chốt danh sách bàn giao phòng ${b.room.roomNumber} cho ${b.code}: ${count} món`, before: mine });
  });
}

// ───────────── Kiểm tra khi trả phòng ─────────────

const zIssue = z.object({
  id: zId,
  kind: z.enum(Object.keys(ISSUE_KIND) as IssueKind[], "Hãy chọn hỏng hoặc mất."),
  quantity: zCount,
  amount: zMoneyOrBlank,
  note: zText(200),
});

/** Ghi kết quả kiểm tra. Mỗi món hỏng hoặc mất thành một khoản bồi thường (nếu có thu) và một việc bảo trì. Danh sách rỗng nghĩa là đủ đồ. */
export async function checkAssets(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ bookingId: zId, version: zVersion, issues: z.array(zIssue).max(MAX_ROWS) }), raw);
  return db.$transaction(async (tx) => {
    const b = await claim(tx, input);
    if (b.status !== "CHECKED_IN" && b.status !== "CHECKED_OUT") throw new AppError("Chỉ kiểm tra tài sản khi khách đang ở hoặc đã trả phòng.");
    if (b.assets.length === 0) throw new AppError("Booking này chưa có danh sách bàn giao.");
    const left = new Map(b.assets.map((a) => [a.id, a.quantity - a.issues.reduce((n, i) => n + i.quantity, 0)]));
    const lines: string[] = [];
    let total = 0;
    for (const [i, x] of input.issues.entries()) {
      const a = b.assets.find((y) => y.id === x.id);
      if (!a) throw new AppError(STALE);
      const rest = left.get(a.id)!;
      if (x.quantity > rest) throw new AppError(`${a.name}: ${rest > 0 ? `chỉ còn ${rest} cái chưa ghi hỏng hoặc mất` : "đã ghi hỏng hoặc mất hết"}.`, { [`issues.${i}.quantity`]: `Tối đa ${rest}.` });
      left.set(a.id, rest - x.quantity);
      const line = issueLine(x.kind, a, x.quantity);
      const extra = x.amount > 0 ? await tx.bookingExtra.create({ data: { bookingId: b.id, type: "DAMAGE", description: line.vi, descriptionEn: line.en, amount: x.amount, date: today() } }) : null;
      const job = await tx.maintenance.create({
        data: { roomId: a.roomId, equipment: a.name, description: [x.kind === "LOST" ? `Mất ${x.quantity} cái, cần mua bù` : `Hỏng ${x.quantity} cái`, `Booking ${b.code}`, x.note].filter(Boolean).join(". ") },
      });
      await tx.assetIssue.create({ data: { bookingAssetId: a.id, kind: x.kind, quantity: x.quantity, note: x.note, extraId: extra?.id, maintenanceId: job.id } });
      total += x.amount;
      lines.push(`${ISSUE_KIND[x.kind].vi.toLowerCase()} ${x.quantity} ${a.name} (${x.amount ? formatVnd(x.amount) : "không thu tiền"})`);
    }
    await tx.booking.update({ where: { id: b.id }, data: { assetsCheckedAt: new Date(), assetsCheckedBy: actor.fullName } });
    await audit(tx, actor, { action: "ASSETS", entity: "Booking", entityId: b.id, summary: `Kiểm tra tài sản ${b.code} (${b.primaryGuest.fullName}, ${b.room.roomNumber}): ${lines.join("; ") || "đủ, không hỏng"}`, after: input.issues });
    if (!lines.length) return "Đã ghi: đồ đạc đầy đủ.";
    return `Đã ghi ${lines.length} món. ${total ? `Cộng ${formatVnd(total)} tiền bồi thường` : "Không thu tiền"}, và thêm ${lines.length} việc vào Bảo trì.`;
  });
}

/** Ghi nhầm: bỏ cả khoản tiền và việc bảo trì đi kèm. Việc đã làm xong thì giữ lại vì có chi phí. */
export async function removeAssetIssue(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const x = await tx.assetIssue.findUnique({ where: { id }, include: { extra: true, maintenance: true, bookingAsset: { include: { booking: { select: { id: true, code: true } } } } } });
    if (!x) throw new AppError("Món này đã được bỏ.");
    if (x.extra?.invoiceId) throw new AppError("Tiền bồi thường đã vào phiếu. Hãy sửa số tiền trên phiếu.");
    const { booking, name } = x.bookingAsset;
    await tx.assetIssue.delete({ where: { id } });
    if (x.extra) await tx.bookingExtra.delete({ where: { id: x.extra.id } });
    if (x.maintenance?.status === "PENDING") await tx.maintenance.delete({ where: { id: x.maintenance.id } });
    // Tăng phiên bản để người đang mở trang cũ phải tải lại trước khi ghi tiếp.
    await tx.booking.update({ where: { id: booking.id }, data: { version: { increment: 1 } } });
    await audit(tx, actor, { action: "ASSETS", entity: "Booking", entityId: booking.id, summary: `Bỏ ghi ${ISSUE_KIND[x.kind].vi.toLowerCase()} ${x.quantity} ${name} của ${booking.code}`, before: x });
  });
}

// ───────────── Biên bản bàn giao ─────────────

/** Khách chưa đến thì xem trước theo danh sách của phòng; nhận phòng rồi thì theo danh sách đã chốt. */
export async function getHandover(actor: Actor, bookingId: number) {
  assertCan(actor, "operate");
  if (!Number.isInteger(bookingId)) return null;
  const [b, s] = await Promise.all([
    db.booking.findUnique({
      where: { id: bookingId },
      include: {
        room: true,
        primaryGuest: { select: { fullName: true, nationality: true, idType: true, idNumber: true, phone: true } },
        assets: { orderBy: { id: "asc" }, include: itemInclude },
        readings: { where: { kind: { in: ["MOVE_IN", "MOVE_OUT"] } }, orderBy: { id: "asc" } },
        stays: { orderBy: { fromDate: "asc" } },
      },
    }),
    getSettingRow(),
  ]);
  if (!b) return null;
  if (b.status === "CANCELLED" || b.status === "NO_SHOW") throw new AppError("Booking đã hủy nên không có biên bản bàn giao.");
  const draft = b.status === "CONFIRMED";
  const items = draft
    ? handed(await assetsOf(db, b.roomId)).map((a) => ({ ...a, id: a.assetId, issues: [] as AssetState[] }))
    : b.assets.filter((a) => a.roomId === b.roomId).map((a) => ({ ...a, issues: a.issues.map(({ kind, quantity }): AssetState => ({ kind, quantity })) }));
  const reading = (kind: "MOVE_IN" | "MOVE_OUT") => {
    const r = b.readings.findLast((x) => x.kind === kind && x.roomId === b.roomId);
    return r && r.electric !== null && r.water !== null ? { electric: formatReading(r.electric), water: formatReading(r.water) } : null;
  };
  // Chuyển phòng giữa kỳ thì biên bản của phòng hiện tại tính từ ngày chuyển.
  const from = b.stays.findLast((x) => x.roomId === b.roomId)?.fromDate ?? b.checkInDate;
  return {
    bookingId: b.id,
    version: b.version,
    code: b.code,
    status: b.status,
    draft,
    long: b.type === "LONG_TERM",
    property: { name: s.propertyName, address: s.propertyAddress, phone: s.contactPhone },
    staff: actor.fullName,
    guest: b.primaryGuest,
    room: { id: b.roomId, number: b.room.roomNumber, type: b.room.roomType, floor: b.room.floor },
    from,
    to: b.checkOutDate,
    readings: { start: reading("MOVE_IN"), end: reading("MOVE_OUT") },
    items,
    checkedAt: b.assetsCheckedAt,
    recorded: b.assets.some((a) => a.roomId === b.roomId && a.issues.length > 0),
  };
}
export type Handover = NonNullable<Awaited<ReturnType<typeof getHandover>>>;

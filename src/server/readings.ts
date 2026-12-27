import { z } from "zod";
import { formatDay, today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { readStored } from "@/lib/files";
import { formatReading } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { parse, zCheck, zId, zReading } from "@/lib/validate";
import type { ReadingKind } from "@/generated/prisma/client";
import { audit } from "./audit";

export type Utility = "electric" | "water";
export const UTILITIES = ["electric", "water"] as const;
const inOrder = [{ readDate: "asc" as const }, { id: "asc" as const }];
const latestFirst = [{ readDate: "desc" as const }, { id: "desc" as const }];

// ───────────── Tính lượng dùng ─────────────

type Reading = { id: number; roomId: number; readDate: string; kind: ReadingKind; electric: number | null; water: number | null; invoiceId: number | null };
export type Usage = { utility: Utility; roomId: number; readingId: number; from: string; to: string; oldReading: number; newReading: number; invoiceId: number | null };

const STARTS: ReadingKind[] = ["MOVE_IN", "METER_NEW_START"];
/** 2 chữ số thập phân, tránh kiểu 0,30000000000000004. */
export const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Chia các lần ghi của MỘT booking thành từng đoạn dùng (số cũ → số mới).
 * Lần ghi mở đầu (nhận phòng, đồng hồ mới) không tạo ra lượng dùng, nên phần khách ngắn hạn
 * dùng trước đó và phần lệch do thay đồng hồ không bị tính cho khách dài hạn (SPEC 4.5).
 */
export function usageSegments(readings: Reading[]): Usage[] {
  const last = new Map<string, Reading>();
  const segments: Usage[] = [];
  for (const r of [...readings].sort((a, b) => a.readDate.localeCompare(b.readDate) || a.id - b.id))
    for (const utility of UTILITIES) {
      const value = r[utility];
      if (value == null) continue;
      const key = `${r.roomId}:${utility}`;
      const prev = last.get(key);
      if (prev && !STARTS.includes(r.kind))
        segments.push({ utility, roomId: r.roomId, readingId: r.id, from: prev.readDate, to: r.readDate, oldReading: prev[utility]!, newReading: value, invoiceId: r.invoiceId });
      last.set(key, r);
    }
  return segments;
}

// ───────────── Ghi chỉ số ─────────────

async function lastValue(tx: Pick<Tx, "utilityReading">, roomId: number, utility: Utility, exceptId = 0) {
  const last = await tx.utilityReading.findFirst({ where: { roomId, [utility]: { not: null }, id: { not: exceptId } }, orderBy: latestFirst });
  return last && { value: last[utility]!, date: last.readDate };
}

const tooSmall = (last: { value: number; date: string }) => `Lần trước là ${formatReading(last.value)} (${formatDay(last.date)}).`;
const readingSchema = z.object({ electric: zReading, water: zReading, meterReplaced: zCheck });

/** Chỉ số lúc nhận phòng, trả phòng hoặc chuyển phòng. */
export async function saveReading(tx: Tx, raw: unknown, at: { roomId: number; bookingId: number; kind: "MOVE_IN" | "MOVE_OUT"; prefix?: string; photos?: Partial<Record<Utility, string>> }) {
  const prefix = at.prefix ?? "";
  const source = raw as Record<string, unknown>;
  const picked = { electric: source[`${prefix}electric`], water: source[`${prefix}water`], meterReplaced: source[`${prefix}meterReplaced`] };
  const result = readingSchema.safeParse(picked);
  if (!result.success)
    throw new AppError("Hãy nhập chỉ số điện nước.", Object.fromEntries(result.error.issues.map((i) => [`${prefix}${i.path.join(".")}`, i.message])));
  const { meterReplaced, ...values } = result.data;
  for (const utility of UTILITIES) {
    const last = await lastValue(tx, at.roomId, utility);
    // Thay đồng hồ giữa kỳ ở cần đủ số của hai đồng hồ, nên chỉ được bỏ qua lúc nhận phòng.
    if (last && values[utility] < last.value && !(meterReplaced && at.kind === "MOVE_IN"))
      throw new AppError("Chỉ số nhỏ hơn lần ghi trước.", { [`${prefix}${utility}`]: tooSmall(last) });
  }
  await tx.utilityReading.create({ data: { roomId: at.roomId, bookingId: at.bookingId, kind: at.kind, readDate: today(), ...values, photoPath: at.photos?.electric, waterPhotoPath: at.photos?.water } });
}

export async function readMeterPhoto(actor: Actor, id: number, utility: Utility) {
  assertCan(actor, "sensitive");
  const r = await db.utilityReading.findUnique({ where: { id }, select: { photoPath: true, waterPhotoPath: true } });
  const file = utility === "electric" ? r?.photoPath : r?.waterPhotoPath;
  return file ? readStored(file) : null;
}

const JUMP: Record<Utility, number> = { electric: 50, water: 5 };
const DAY = 86_400_000;
const perDay = (s: Usage) => (s.newReading - s.oldReading) / Math.max(1, Math.round((Date.parse(s.to) - Date.parse(s.from)) / DAY));

/** Lần ghi hằng tháng chưa tính tiền thì sửa lại được, nên bấm chốt hai lần không tạo hai lần ghi. */
export const openMonthly = (readings: Reading[]) => {
  const tail = [...readings].sort((a, b) => a.readDate.localeCompare(b.readDate) || a.id - b.id).at(-1);
  return tail?.kind === "MONTHLY" && tail.invoiceId === null ? tail : null;
};

export async function saveMonthlyReading(
  tx: Tx,
  input: { bookingId: number; roomId: number; readDate: string; electric: number; water: number; acceptJump: boolean; field: string },
) {
  const before = await tx.utilityReading.findMany({ where: { bookingId: input.bookingId }, orderBy: inOrder });
  const open = openMonthly(before);
  const earlier = before.filter((r) => r.id !== open?.id);
  const newest = earlier.at(-1);
  if (newest && input.readDate < newest.readDate)
    throw new AppError("Ngày ghi chỉ số không hợp lệ.", { readDate: `Đã có chỉ số ngày ${formatDay(newest.readDate)}. Hãy chọn từ ngày đó trở đi.` });
  for (const utility of UTILITIES) {
    const last = await lastValue(tx, input.roomId, utility, open?.id);
    if (!last) throw new AppError("Chưa có chỉ số lúc nhận phòng.", { [`${input.field}.${utility}`]: "Thiếu chỉ số ban đầu của booking này." });
    if (input[utility] < last.value)
      throw new AppError("Chỉ số nhỏ hơn lần ghi trước.", { [`${input.field}.${utility}`]: `${tooSmall(last)} Nếu đã thay đồng hồ, hãy ghi ở trang booking.` });
  }
  const data = { readDate: input.readDate, electric: input.electric, water: input.water };
  const saved = open
    ? await tx.utilityReading.update({ where: { id: open.id }, data })
    : await tx.utilityReading.create({ data: { ...data, bookingId: input.bookingId, roomId: input.roomId, kind: "MONTHLY" } });
  if (input.acceptJump) return;
  const segments = usageSegments([...earlier, saved]);
  for (const utility of UTILITIES) {
    const same = segments.filter((s) => s.utility === utility);
    const now = same.at(-1);
    const prev = same.at(-2);
    if (now && prev && now.readingId === saved.id && now.newReading - now.oldReading > JUMP[utility] && perDay(now) > 2 * perDay(prev))
      throw new AppError("Có phòng dùng tăng bất thường. Kiểm tra lại số, hoặc tick vào ô xác nhận nếu số đúng.", {
        [`${input.field}.${utility}`]: `Dùng ${formatReading(round2(now.newReading - now.oldReading))}, kỳ trước ${formatReading(round2(prev.newReading - prev.oldReading))}.`,
        [`${input.field}.acceptJump`]: "Cần xác nhận.",
      });
  }
}

const optionalReading = z.preprocess((v) => (v === "" || v == null ? null : v), zReading.nullable());

/** Thay đồng hồ khi khách dài hạn đang ở: cần số cuối của đồng hồ cũ và số đầu của đồng hồ mới. */
export async function replaceMeter(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(
    z.object({ bookingId: zId, electricOld: optionalReading, electricNew: optionalReading, waterOld: optionalReading, waterNew: optionalReading }),
    raw,
  );
  const changed = UTILITIES.filter((u) => input[`${u}Old`] !== null || input[`${u}New`] !== null);
  if (changed.length === 0) throw new AppError("Hãy nhập số của đồng hồ được thay.");
  for (const u of changed)
    for (const side of ["Old", "New"] as const)
      if (input[`${u}${side}`] === null) throw new AppError("Cần đủ số của cả hai đồng hồ.", { [`${u}${side}`]: "Hãy nhập số này." });
  await db.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: input.bookingId }, include: { room: true } });
    if (!b || b.type !== "LONG_TERM" || b.status !== "CHECKED_IN") throw new AppError("Chỉ ghi được khi khách dài hạn đang ở.");
    for (const u of changed) {
      const last = await lastValue(tx, b.roomId, u);
      if (last && input[`${u}Old`]! < last.value) throw new AppError("Chỉ số nhỏ hơn lần ghi trước.", { [`${u}Old`]: tooSmall(last) });
    }
    const at = { roomId: b.roomId, bookingId: b.id, readDate: today() };
    const values = (side: "Old" | "New") => ({ electric: input[`electric${side}`], water: input[`water${side}`] });
    await tx.utilityReading.create({ data: { ...at, kind: "METER_OLD_END", ...values("Old") } });
    await tx.utilityReading.create({ data: { ...at, kind: "METER_NEW_START", ...values("New") } });
    await audit(tx, actor, { action: "REPLACE_METER", entity: "Booking", entityId: b.id, summary: `Thay đồng hồ ${changed.map((u) => (u === "electric" ? "điện" : "nước")).join(" và ")} phòng ${b.room.roomNumber}`, after: input });
  });
}

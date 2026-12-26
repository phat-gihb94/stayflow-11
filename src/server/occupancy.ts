import { addDays, formatDay, today } from "@/lib/dates";
import type { Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";

type Range = { roomId: number; from: string; to: string; exceptBookingId?: number };

/**
 * Tìm thứ đang chiếm phòng trong [from, to). Trả phòng ngày 10 và nhận phòng ngày 10 là hợp lệ.
 * Khách ở quá hạn mà chưa trả phòng vẫn giữ phòng đến hết đêm nay (SPEC 4.1).
 */
export async function findConflict(tx: Pick<Tx, "bookingRoom" | "roomBlock">, { roomId, from, to, exceptBookingId }: Range) {
  const t = today();
  const stays = await tx.bookingRoom.findMany({
    where: {
      roomId,
      fromDate: { lt: to },
      ...(exceptBookingId && { bookingId: { not: exceptBookingId } }),
      OR: [{ toDate: { gt: from } }, { booking: { status: "CHECKED_IN", roomId } }],
    },
    orderBy: { fromDate: "asc" },
    include: { booking: { select: { status: true, roomId: true, checkOutDate: true, primaryGuest: { select: { fullName: true } } } } },
  });
  for (const s of stays) {
    const overdue = s.booking.status === "CHECKED_IN" && s.booking.roomId === roomId && s.toDate === s.booking.checkOutDate && s.toDate < t;
    const end = overdue ? addDays(t, 1) : s.toDate;
    if (end <= from) continue;
    const who = s.booking.primaryGuest.fullName;
    return overdue
      ? `${who} đã quá ngày trả ${formatDay(s.toDate)} nhưng chưa trả phòng.`
      : `${who} đã đặt từ ${formatDay(s.fromDate)} đến ${formatDay(s.toDate)}.`;
  }
  const block = await tx.roomBlock.findFirst({ where: { roomId, startDate: { lt: to }, endDate: { gt: from } }, orderBy: { startDate: "asc" } });
  return block ? `Phòng đang khóa từ ${formatDay(block.startDate)}, mở lại ${formatDay(block.endDate)}: ${block.reason}` : null;
}

/** Luôn gọi trong cùng giao dịch với lúc ghi, để hai người đặt cùng lúc không trùng nhau. */
export async function assertRoomFree(tx: Tx, range: Range) {
  const conflict = await findConflict(tx, range);
  if (conflict) throw new AppError(`Phòng không trống. ${conflict}`, { roomId: conflict });
}

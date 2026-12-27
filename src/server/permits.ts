import { formatDay, today, toDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { assertCan, type Actor } from "@/lib/permissions";
import { leavesInTime, needsReminder, parseRemindDays, permitConflict, permitLeft } from "@/lib/stay-permit";
import { audit } from "./audit";
import { getSettingRow } from "./settings";

/** Khách nước ngoài đang ở hoặc sắp đến: chưa nhập hạn đứng đầu, rồi tới hạn gần nhất. */
export async function listPermits(actor: Actor, day = today()) {
  assertCan(actor, "operate");
  const [rows, setting] = await Promise.all([
    db.bookingGuest.findMany({
      where: { leftAt: null, guest: { nationality: { not: "VN" } }, booking: { status: { in: ["CONFIRMED", "CHECKED_IN"] } } },
      select: {
        id: true,
        permitRemindedAt: true,
        permitRemindedFor: true,
        permitRemindedBy: true,
        guest: { select: { id: true, fullName: true, nationality: true, email: true, residencePermitType: true, residencePermitExpiry: true } },
        booking: { select: { id: true, status: true, checkInDate: true, checkOutDate: true, room: { select: { roomNumber: true } } } },
      },
    }),
    getSettingRow(),
  ]);
  const points = parseRemindDays(setting.permitRemindDays);
  return rows
    .map(({ id, guest, booking, permitRemindedAt, permitRemindedFor, permitRemindedBy }) => {
      const expiry = guest.residencePermitExpiry;
      const inHouse = booking.status === "CHECKED_IN";
      const left = expiry ? permitLeft(expiry, day, points) : null;
      const remindedDay = permitRemindedAt && permitRemindedFor === expiry ? toDay(permitRemindedAt) : null;
      return {
        id,
        guest,
        booking,
        inHouse,
        left,
        conflict: permitConflict(expiry, booking.checkInDate, booking.checkOutDate),
        reminded: remindedDay ? { day: remindedDay, by: permitRemindedBy } : null,
        leaving: !!expiry && left!.level !== "ok" && leavesInTime(expiry, booking.checkOutDate, day),
        remind: inHouse && !!expiry && needsReminder({ expiry, checkOut: booking.checkOutDate, day, remindedDay, remindedFor: permitRemindedFor, points }),
        message: expiry && left ? reminderMessage({ name: guest.fullName, room: booking.room.roomNumber, expiry, days: left.days, property: setting.propertyName }) : "",
      };
    })
    .sort((a, b) => Number(b.inHouse) - Number(a.inHouse) || (a.guest.residencePermitExpiry ?? "").localeCompare(b.guest.residencePermitExpiry ?? "") || a.booking.checkInDate.localeCompare(b.booking.checkInDate));
}

/** Lời nhắc soạn sẵn, tiếng Anh trước. Quản lý sửa lại rồi tự gửi cho khách. */
export function reminderMessage({ name, room, expiry, days, property }: { name: string; room: string; expiry: string; days: number; property: string }) {
  const [y, m, d] = expiry.split("-").map(Number);
  const date = `${d} ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${y}`;
  const plural = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
  const en =
    days < 0
      ? `Your permitted stay in Vietnam expired on ${date} (${plural(-days)} ago). Please contact us today so we can help you with the next steps.`
      : `Your permitted stay in Vietnam ends on ${date} (${days === 0 ? "today" : `${plural(days)} left`}). An extension usually takes about 5 working days. Please apply early, or let us know if you plan to leave before that date.`;
  const vi =
    days < 0
      ? `Hạn tạm trú của bạn đã hết ngày ${formatDay(expiry)} (quá ${-days} ngày). Vui lòng liên hệ với chúng tôi ngay hôm nay để được hỗ trợ.`
      : `Hạn tạm trú của bạn tại Việt Nam là ngày ${formatDay(expiry)} (${days === 0 ? "hết hạn hôm nay" : `còn ${days} ngày`}). Thủ tục gia hạn thường mất khoảng 5 ngày làm việc. Bạn vui lòng làm sớm, hoặc báo cho chúng tôi nếu bạn rời đi trước ngày này.`;
  return `Dear ${name} (Room ${room}),\n\n${en}\nAfter the extension, please send us a photo of the new stamp or document.\n\n---\n\nChào ${name} (Phòng ${room}),\n\n${vi}\nSau khi gia hạn, bạn gửi cho chúng tôi ảnh dấu hoặc giấy tờ mới nhé.\n\n${property}`;
}

/** Ghi lại là đã nhắc. App không tự gửi tin cho khách. */
export async function markReminded(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const g = await tx.bookingGuest.findUnique({ where: { id }, include: { guest: true, booking: { include: { room: true } } } });
    if (!g || g.leftAt || !g.guest.residencePermitExpiry) throw new AppError("Khách này không còn cần nhắc.");
    await tx.bookingGuest.update({ where: { id }, data: { permitRemindedAt: new Date(), permitRemindedFor: g.guest.residencePermitExpiry, permitRemindedBy: actor.fullName } });
    await audit(tx, actor, { action: "REMIND", entity: "Guest", entityId: g.guestId, summary: `Đã nhắc ${g.guest.fullName} (${g.booking.room.roomNumber}) gia hạn tạm trú, hạn ${formatDay(g.guest.residencePermitExpiry)}` });
  });
}

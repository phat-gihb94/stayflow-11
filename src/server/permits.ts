import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { assertCan, type Actor } from "@/lib/permissions";
import { permitConflict, permitLeft } from "@/lib/stay-permit";

/** Khách nước ngoài đang ở hoặc sắp đến: chưa nhập hạn đứng đầu, rồi tới hạn gần nhất. */
export async function listPermits(actor: Actor, day = today()) {
  assertCan(actor, "operate");
  const rows = await db.bookingGuest.findMany({
    where: { leftAt: null, guest: { nationality: { not: "VN" } }, booking: { status: { in: ["CONFIRMED", "CHECKED_IN"] } } },
    select: {
      id: true,
      guest: { select: { id: true, fullName: true, nationality: true, residencePermitType: true, residencePermitExpiry: true } },
      booking: { select: { id: true, status: true, checkInDate: true, checkOutDate: true, room: { select: { roomNumber: true } } } },
    },
  });
  return rows
    .map(({ id, guest, booking }) => ({
      id,
      guest,
      booking,
      inHouse: booking.status === "CHECKED_IN",
      left: guest.residencePermitExpiry ? permitLeft(guest.residencePermitExpiry, day) : null,
      conflict: permitConflict(guest.residencePermitExpiry, booking.checkInDate, booking.checkOutDate),
    }))
    .sort((a, b) => Number(b.inHouse) - Number(a.inHouse) || (a.guest.residencePermitExpiry ?? "").localeCompare(b.guest.residencePermitExpiry ?? "") || a.booking.checkInDate.localeCompare(b.booking.checkInDate));
}

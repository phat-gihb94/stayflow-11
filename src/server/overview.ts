import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { assertCan, type Actor } from "@/lib/permissions";

export type RoomState = "MAINTENANCE" | "OCCUPIED" | "DIRTY" | "READY";

/** Chỉ lấy các trường ai cũng được xem; mã cửa và giấy tờ không rời khỏi máy chủ. */
export async function getOverview(actor: Actor, day = today()) {
  assertCan(actor, "view");
  const rooms = await db.room.findMany({
    orderBy: { roomNumber: "asc" },
    select: {
      id: true,
      roomNumber: true,
      roomType: true,
      cleanStatus: true,
      blocks: { where: { startDate: { lte: day }, endDate: { gt: day } }, select: { reason: true }, take: 1 },
      bookings: {
        where: { status: "CHECKED_IN" },
        orderBy: { checkInDate: "desc" },
        take: 1,
        select: {
          type: true,
          checkOutDate: true,
          primaryGuest: { select: { fullName: true, nationality: true } },
          guests: { where: { leftAt: null, declaredAt: null }, select: { id: true } },
        },
      },
    },
  });
  const list = rooms.map(({ blocks, bookings, cleanStatus, ...room }) => {
    const stay = bookings[0];
    const state: RoomState = blocks[0]
      ? "MAINTENANCE"
      : stay
        ? "OCCUPIED"
        : cleanStatus === "DIRTY"
          ? "DIRTY"
          : "READY";
    return {
      ...room,
      state,
      blockReason: blocks[0]?.reason ?? null,
      stay: stay && {
        type: stay.type,
        guestName: stay.primaryGuest.fullName,
        nationality: stay.primaryGuest.nationality,
        checkOutDate: stay.checkOutDate,
        overdue: stay.checkOutDate < day,
        undeclared: stay.guests.length,
      },
    };
  });
  const count = (f: (r: (typeof list)[number]) => boolean) => list.filter(f).length;
  return {
    rooms: list,
    stats: {
      shortTerm: count((r) => r.stay?.type === "SHORT_TERM"),
      longTerm: count((r) => r.stay?.type === "LONG_TERM"),
      ready: count((r) => r.state === "READY"),
      dirty: count((r) => r.state === "DIRTY"),
      maintenance: count((r) => r.state === "MAINTENANCE"),
      undeclaredGuests: list.reduce((n, r) => n + (r.stay?.undeclared ?? 0), 0),
    },
  };
}

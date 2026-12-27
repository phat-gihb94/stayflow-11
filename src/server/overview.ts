import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { assertCan, type Actor } from "@/lib/permissions";
import { PERMIT_WARNING_DAYS } from "@/lib/stay-permit";
import { monthEnd, monthOf, monthStart } from "@/lib/rent";
import { dueMaintenance } from "./maintenance";
import { getDebts, totalDepositHeld, unsettledBookings } from "./money";
import { getTaxState } from "./reports";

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
          id: true,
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
        bookingId: stay.id,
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

const CONTRACT_WARNING_DAYS = 30;

/** Việc cần làm hôm nay. Không trả về số giấy tờ nên người chỉ xem cũng dùng được. */
export async function getTodayTasks(actor: Actor, day = today()) {
  assertCan(actor, "view");
  const booking = {
    select: {
      id: true,
      status: true,
      checkInDate: true,
      checkOutDate: true,
      room: { select: { roomNumber: true, cleanStatus: true } },
      primaryGuest: { select: { fullName: true } },
    },
  } as const;
  const [arrivals, departures, ending, permits] = await Promise.all([
    db.booking.findMany({ where: { status: "CONFIRMED", checkInDate: { lte: day } }, orderBy: { checkInDate: "asc" }, ...booking }),
    db.booking.findMany({ where: { status: "CHECKED_IN", checkOutDate: { lte: day } }, orderBy: { checkOutDate: "asc" }, ...booking }),
    db.booking.findMany({
      where: { status: "CHECKED_IN", type: "LONG_TERM", checkOutDate: { gt: day, lte: addDays(day, CONTRACT_WARNING_DAYS) } },
      orderBy: { checkOutDate: "asc" },
      ...booking,
    }),
    db.bookingGuest.findMany({
      where: { arrivedAt: { not: null }, leftAt: null, guest: { nationality: { not: "VN" }, residencePermitExpiry: { lte: addDays(day, PERMIT_WARNING_DAYS) } } },
      select: { id: true, bookingId: true, guest: { select: { fullName: true, residencePermitExpiry: true } }, booking: { select: { room: { select: { roomNumber: true } } } } },
    }),
  ]);
  return { arrivals, departures, ending, permits };
}

/** Phần tiền và bảo trì của trang tổng quan. */
export async function getMoneyTasks(actor: Actor, day = today()) {
  assertCan(actor, "view");
  const month = monthOf(day);
  const [debts, deposits, unsettled, maintenance, tax, unbilled] = await Promise.all([
    getDebts(actor, day),
    totalDepositHeld(actor),
    unsettledBookings(actor),
    dueMaintenance(actor, day),
    getTaxState(actor, Number(day.slice(0, 4))),
    db.booking.findMany({
      where: { type: "LONG_TERM", status: "CHECKED_IN", checkInDate: { lt: monthEnd(month) }, checkOutDate: { gt: monthStart(month) }, invoices: { none: { month, status: { not: "VOID" } } } },
      select: { id: true, room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } },
    }),
  ]);
  return { month, overdue: debts.filter((d) => d.overdue && d.due > 0), debt: debts.reduce((s, d) => s + Math.max(0, d.due), 0), deposits, unsettled, maintenance, tax, unbilled };
}

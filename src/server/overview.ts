import { RENEW_ASK_DAYS } from "@/lib/contract";
import { addDays, startOfDay, toDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { assertCan, can, type Actor } from "@/lib/permissions";
import { stayProgress } from "@/lib/stays";
import { leavesInTime, needsReminder, parseRemindDays, permitLeft } from "@/lib/stay-permit";
import { LIVE_RENEWALS, monthEnd, monthOf, monthStart } from "@/lib/rent";
import { dueMaintenance } from "./maintenance";
import { getDebts, totalDepositHeld, unsettledBookings } from "./money";
import { getTaxState } from "./reports";
import { payingPrice, tonightPricer } from "./room-prices";
import { getSettingRow } from "./settings";

export type RoomState = "MAINTENANCE" | "OCCUPIED" | "DIRTY" | "READY";

/** Chỉ lấy các trường ai cũng được xem; mã cửa và giấy tờ không rời khỏi máy chủ. */
export async function getOverview(actor: Actor, day = today()) {
  assertCan(actor, "view");
  const tonight = await tonightPricer(day);
  const rooms = await db.room.findMany({
    orderBy: { roomNumber: "asc" },
    select: {
      id: true,
      roomNumber: true,
      floor: true,
      roomType: true,
      dailyPrice: true,
      weekendPrice: true,
      monthlyPrice: true,
      cleanStatus: true,
      blocks: { where: { startDate: { lte: day }, endDate: { gt: day } }, select: { reason: true, endDate: true }, take: 1 },
      bookings: {
        where: { status: { in: ["CHECKED_IN", "CONFIRMED"] } },
        orderBy: [{ checkInDate: "asc" }, { id: "asc" }],
        select: {
          id: true,
          type: true,
          status: true,
          checkInDate: true,
          checkOutDate: true,
          monthlyPrice: true,
          renewals: LIVE_RENEWALS,
          nights: { orderBy: { date: "asc" }, select: { date: true, price: true } },
          primaryGuest: { select: { fullName: true, nationality: true } },
          guests: { where: { leftAt: null }, select: { declaredAt: true } },
        },
      },
    },
  });
  const list = rooms.map(({ blocks, bookings, cleanStatus, ...room }) => {
    const stay = bookings.find((b) => b.status === "CHECKED_IN");
    const next = bookings.find((b) => b.status === "CONFIRMED");
    const state: RoomState = blocks[0]
      ? "MAINTENANCE"
      : stay
        ? "OCCUPIED"
        : cleanStatus === "DIRTY"
          ? "DIRTY"
          : "READY";
    return {
      ...room,
      tonight: tonight(room),
      state,
      blockReason: blocks[0]?.reason ?? null,
      reopens: blocks[0]?.endDate ?? null,
      /** Lượt đặt trước gần nhất chưa nhận phòng. `due`: đã tới ngày nhận. */
      next: next ? { bookingId: next.id, type: next.type, guestName: next.primaryGuest.fullName, checkInDate: next.checkInDate, due: next.checkInDate <= day, late: next.checkInDate < day } : null,
      reserved: !!next && !blocks[0] && !stay,
      stay: stay && {
        bookingId: stay.id,
        type: stay.type,
        guestName: stay.primaryGuest.fullName,
        nationality: stay.primaryGuest.nationality,
        checkOutDate: stay.checkOutDate,
        paying: payingPrice(stay, day),
        overdue: stay.checkOutDate < day,
        undeclared: stay.guests.filter((g) => !g.declaredAt).length,
        people: stay.guests.length,
        progress: stayProgress(stay, day),
      },
    };
  });
  const count = (f: (r: (typeof list)[number]) => boolean) => list.filter(f).length;
  return {
    rooms: list,
    stats: {
      shortTerm: count((r) => r.stay?.type === "SHORT_TERM"),
      longTerm: count((r) => r.stay?.type === "LONG_TERM"),
      ready: count((r) => r.state === "READY" && !r.reserved),
      reserved: count((r) => r.reserved),
      dirty: count((r) => r.state === "DIRTY"),
      maintenance: count((r) => r.state === "MAINTENANCE"),
      undeclaredGuests: list.reduce((n, r) => n + (r.stay?.undeclared ?? 0), 0),
    },
  };
}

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
  const points = parseRemindDays((await getSettingRow()).permitRemindDays);
  const [arrivals, departures, ending, guests] = await Promise.all([
    db.booking.findMany({ where: { status: "CONFIRMED", checkInDate: { lte: day } }, orderBy: { checkInDate: "asc" }, ...booking }),
    db.booking.findMany({ where: { status: "CHECKED_IN", checkOutDate: { lte: day } }, orderBy: { checkOutDate: "asc" }, ...booking }),
    db.booking.findMany({
      where: { status: "CHECKED_IN", type: "LONG_TERM", checkOutDate: { gt: day, lte: addDays(day, RENEW_ASK_DAYS) } },
      orderBy: { checkOutDate: "asc" },
      ...booking,
    }),
    db.bookingGuest.findMany({
      where: { arrivedAt: { not: null }, leftAt: null, guest: { nationality: { not: "VN" }, residencePermitExpiry: { lte: addDays(day, points[0]) } } },
      select: {
        id: true,
        bookingId: true,
        permitRemindedAt: true,
        permitRemindedFor: true,
        guest: { select: { fullName: true, residencePermitExpiry: true } },
        booking: { select: { checkOutDate: true, room: { select: { roomNumber: true } } } },
      },
    }),
  ]);
  const permits = guests
    .map(({ permitRemindedAt, permitRemindedFor, ...g }) => {
      const expiry = g.guest.residencePermitExpiry!;
      const { checkOutDate } = g.booking;
      const remindedDay = permitRemindedAt && permitRemindedFor === expiry ? toDay(permitRemindedAt) : null;
      return {
        ...g,
        left: permitLeft(expiry, day, points),
        remindedDay,
        leaving: leavesInTime(expiry, checkOutDate, day),
        remind: needsReminder({ expiry, checkOut: checkOutDate, day, remindedDay, remindedFor: permitRemindedFor, points }),
      };
    })
    .sort((a, b) => a.left.days - b.left.days);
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

const LATE_HOUR = 22;

/** Người đến thăm chưa ghi giờ ra: nhắc từ 22 giờ, vì ở lại qua đêm thì phải khai báo lưu trú. */
export async function getStayingVisitors(actor: Actor, now = new Date()) {
  if (!can(actor, "operate")) return [];
  const start = startOfDay(toDay(now));
  const late = now.getTime() >= start.getTime() + LATE_HOUR * 3_600_000;
  return db.visitor.findMany({
    where: { leftAt: null, ...(!late && { arrivedAt: { lt: start } }) },
    orderBy: { arrivedAt: "asc" },
    select: { id: true, fullName: true, roomNumber: true, arrivedAt: true },
  });
}

import { countryName } from "@/lib/countries";
import { formatDateTime, formatDay, today, toDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { BOOKING_SOURCE, ID_TYPE } from "@/lib/labels";
import { assertCan, type Actor } from "@/lib/permissions";
import { monthEnd, monthStart } from "@/lib/rent";
import { toWorkbook, type Cell } from "@/lib/sheet";
import { personStays, roomStays } from "@/lib/stays";
import { fold } from "@/lib/text";
import { audit } from "./audit";

export type HistoryFilter = { room?: string; month?: string; q?: string };

/** Mỗi dòng là một phòng khách đã ở; chuyển phòng giữa kỳ thì có nhiều dòng. */
export async function listHistory(actor: Actor, { room = "", month = "", q = "" }: HistoryFilter = {}, day = today()) {
  assertCan(actor, "sensitive");
  const bookings = await db.booking.findMany({
    where: { status: { in: ["CHECKED_IN", "CHECKED_OUT"] } },
    select: {
      id: true,
      code: true,
      type: true,
      source: true,
      status: true,
      checkOutDate: true,
      actualCheckInAt: true,
      actualCheckOutAt: true,
      primaryGuestId: true,
      stays: { orderBy: { fromDate: "asc" }, select: { fromDate: true, toDate: true, room: { select: { roomNumber: true } } } },
      guests: { where: { arrivedAt: { not: null } }, orderBy: { id: "asc" }, select: { arrivedAt: true, leftAt: true, guest: { select: { id: true, fullName: true, nationality: true, idType: true, idNumber: true } } } },
      visitors: { orderBy: { arrivedAt: "desc" }, select: { id: true, roomNumber: true, fullName: true, idType: true, idNumber: true, phone: true, notes: true, arrivedAt: true, leftAt: true } },
    },
  });
  const key = fold(q);
  const rows = bookings.flatMap((b) => {
    const { stays, guests, visitors, ...booking } = b;
    const rooms = roomStays(stays.map((s) => ({ roomNumber: s.room.roomNumber, fromDate: s.fromDate, toDate: s.toDate })), b, day);
    // Người đến thăm nằm ở phòng họ đã vào; số phòng đã đổi tên thì về phòng cuối.
    const placeOf = (v: (typeof visitors)[number]) => {
      const same = rooms.filter((r) => r.roomNumber === v.roomNumber);
      const at = toDay(v.arrivedAt);
      return same.find((r) => r.from <= at && (at <= r.to || r.current)) ?? same.at(-1) ?? rooms.at(-1);
    };
    const people = guests
      .map((g) => ({ ...g.guest, stays: personStays(rooms, b, g) }))
      .sort((x, y) => Number(y.id === b.primaryGuestId) - Number(x.id === b.primaryGuestId));
    return rooms.map((r, i) => ({
      key: `${b.id}-${i}`,
      booking,
      ...r,
      guests: people.flatMap(({ stays: own, ...g }) => {
        const mine = own.find((s) => s.roomNumber === r.roomNumber && s.from >= r.from && s.from <= r.to);
        return mine ? [{ ...g, from: mine.from, to: mine.to, nights: mine.nights, current: mine.current }] : [];
      }),
      visitors: visitors.filter((v) => placeOf(v) === r),
    }));
  });
  return rows
    .filter((r) => {
      if (room && r.roomNumber !== room) return false;
      if (month && (r.from >= monthEnd(month) || (r.nights > 0 ? r.to <= monthStart(month) : r.to < monthStart(month)))) return false;
      return !key || fold([r.roomNumber, r.booking.code, ...[...r.guests, ...r.visitors].flatMap((p) => [p.fullName, p.idNumber])].join(" ")).includes(key);
    })
    .sort((a, b) => b.from.localeCompare(a.from) || b.booking.id - a.booking.id);
}

export async function exportHistory(actor: Actor, filter: HistoryFilter) {
  const rows = await listHistory(actor, filter);
  await audit(db, actor, { action: "EXPORT", entity: "Guest", summary: `Xuất lịch sử khách (${rows.length} lượt ở)` });
  return toWorkbook([
    {
      name: "Khách thuê",
      header: ["Phòng", "Họ tên", "Quốc tịch", "Loại giấy tờ", "Số giấy tờ", "Ngày đến", "Ngày đi", "Số đêm", "Nguồn", "Mã booking"],
      rows: rows.flatMap((r) =>
        r.guests.map((g): Cell[] => [r.roomNumber, g.fullName, countryName(g.nationality), ID_TYPE[g.idType], g.idNumber, formatDay(g.from), g.current ? "Đang ở" : formatDay(g.to), g.nights, BOOKING_SOURCE[r.booking.source], r.booking.code]),
      ),
    },
    {
      name: "Người đến thăm",
      header: ["Phòng", "Họ tên", "Loại giấy tờ", "Số giấy tờ", "SĐT", "Thăm khách", "Vào lúc", "Ra lúc", "Ghi chú", "Mã booking"],
      rows: rows.flatMap((r) =>
        r.visitors.map((v): Cell[] => [r.roomNumber, v.fullName, ID_TYPE[v.idType], v.idNumber, v.phone, r.guests[0]?.fullName ?? "", formatDateTime(v.arrivedAt), v.leftAt ? formatDateTime(v.leftAt) : "", v.notes, r.booking.code]),
      ),
    },
  ]);
}

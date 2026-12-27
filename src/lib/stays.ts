import { daysBetween, toDay } from "./dates";

type Segment = { roomNumber: string; fromDate: string; toDate: string };
type Times = { status: string; actualCheckInAt: Date | null; actualCheckOutAt: Date | null; checkOutDate: string };
type Person = { arrivedAt: Date | null; leftAt: Date | null };
export type RoomStay = { roomNumber: string; from: string; to: string; nights: number; current: boolean };

/**
 * Các phòng đã ở của một booking, mỗi phòng một dòng kèm số đêm.
 * Đang ở thì chỉ đếm tới hôm nay. Ở quá ngày trả thì đếm tới ngày trả thật.
 */
export function roomStays(segments: Segment[], b: Times, day: string): RoomStay[] {
  const end = b.status === "CHECKED_IN" ? day : [b.checkOutDate, b.actualCheckOutAt ? toDay(b.actualCheckOutAt) : ""].sort().at(-1)!;
  return segments
    .map((s, i) => {
      const last = i === segments.length - 1;
      const to = last ? end : [s.toDate, end].sort()[0];
      return { roomNumber: s.roomNumber, from: s.fromDate, to, nights: Math.max(0, daysBetween(s.fromDate, to)), current: last && b.status === "CHECKED_IN" };
    })
    .filter((s, i) => i === 0 || s.current || s.nights > 0);
}

/** Phần của riêng một người: vào sau hoặc đi trước cả nhóm thì bớt số đêm lại. */
export function personStays(stays: RoomStay[], b: Times, p: Person): RoomStay[] {
  if (!p.arrivedAt) return [];
  const joined = b.actualCheckInAt && toDay(p.arrivedAt) > toDay(b.actualCheckInAt) ? toDay(p.arrivedAt) : "";
  const left = p.leftAt && (!b.actualCheckOutAt || toDay(p.leftAt) < toDay(b.actualCheckOutAt)) ? toDay(p.leftAt) : "";
  return stays
    .filter((s) => (!joined || s.current || s.to > joined) && (!left || s.from <= left))
    .map((s) => {
      const from = joined > s.from ? joined : s.from;
      const to = left && left < s.to ? left : s.to;
      return { ...s, from, to, nights: Math.max(0, daysBetween(from, to)), current: s.current && !left };
    });
}

import { addMonths, daysBetween, toDay } from "./dates";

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

type Lease = { type: "SHORT_TERM" | "LONG_TERM"; checkInDate: string; checkOutDate: string };

/** Tháng thứ n bắt đầu từ ngày nhận phòng cộng n-1 tháng; tháng lẻ ở cuối cũng tính là một tháng. */
function monthsOf(b: Lease) {
  let n = 1;
  while (addMonths(b.checkInDate, n) < b.checkOutDate) n++;
  return n;
}

export const stayLength = (b: Lease) => (b.type === "SHORT_TERM" ? `${daysBetween(b.checkInDate, b.checkOutDate)} đêm` : `${monthsOf(b)} tháng`);

/** Đã ở tới đâu: "2/3 đêm" với khách ngắn hạn, "tháng 1/6" với khách dài hạn. Quá ngày trả thì giữ ở mức cuối. */
export function stayProgress(b: Lease, day: string) {
  if (b.type === "SHORT_TERM") {
    const total = daysBetween(b.checkInDate, b.checkOutDate);
    return `${Math.min(total, Math.max(1, daysBetween(b.checkInDate, day) + 1))}/${total} đêm`;
  }
  const total = monthsOf(b);
  let now = 1;
  while (now < total && addMonths(b.checkInDate, now) <= day) now++;
  return `tháng ${now}/${total}`;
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

import { addDays, daysBetween, formatDay } from "./dates";

/** Các mốc nhắc gia hạn khi chưa chỉnh trong Cấu hình: việc cần làm, gấp, rất gấp. */
export const PERMIT_REMIND_DAYS = [14, 7, 3];
export const parseRemindDays = (text: string) => text.split(",").map(Number);

export type PermitLevel = "ok" | "soon" | "high" | "urgent" | "late";
const levelOf = (days: number, points: number[]): PermitLevel => (days < 0 ? "late" : days <= points[2] ? "urgent" : days <= points[1] ? "high" : days <= points[0] ? "soon" : "ok");

/** Ngày hết hạn là ngày cuối cùng còn được ở lại. */
export function permitLeft(expiry: string, day: string, points = PERMIT_REMIND_DAYS) {
  const days = daysBetween(day, expiry);
  return {
    days,
    label: days < 0 ? `quá hạn ${-days} ngày` : days === 0 ? "hết hạn hôm nay" : `còn ${days} ngày`,
    level: levelOf(days, points),
  };
}

/**
 * Có cần nhắc khách lúc này không. Đã nhắc ở mốc nào thì đợi tới mốc kế tiếp mới nhắc lại;
 * quá hạn thì nhắc mỗi ngày. Khách được gia hạn (hạn mới) thì lần nhắc cũ không còn tính.
 */
export function needsReminder(input: { expiry: string; checkOut: string; day: string; remindedDay: string | null; remindedFor: string | null; points?: number[] }) {
  const { expiry, checkOut, day, remindedDay, remindedFor, points } = input;
  const now = permitLeft(expiry, day, points).level;
  if (now === "ok" || leavesInTime(expiry, checkOut, day)) return false;
  if (!remindedDay || remindedFor !== expiry) return true;
  return now === "late" ? remindedDay < day : permitLeft(expiry, remindedDay, points).level !== now;
}

/** Khách trả phòng trước khi hết hạn nên không cần gia hạn. Đã quá hạn thì không còn tính là kịp. */
export const leavesInTime = (expiry: string, checkOut: string, day: string) => checkOut <= expiry && day <= expiry;

/** Lịch ở có vượt hạn tạm trú không. Trả phòng đúng ngày hết hạn thì không vượt. */
export function permitConflict(expiry: string | null, checkIn: string, checkOut: string): string | null {
  if (!expiry || checkOut <= expiry) return null;
  if (expiry < checkIn) return `Hạn tạm trú đang ghi là ${formatDay(expiry)}, trước ngày nhận phòng. Hãy cập nhật theo dấu nhập cảnh mới.`;
  return `Chỉ được tạm trú đến ${formatDay(expiry)}, nhưng trả phòng sau đó ${daysBetween(expiry, checkOut)} ngày.`;
}

/**
 * Số ngày miễn thị thực theo quốc tịch, hộ chiếu phổ thông.
 * Nguồn: vietnam.travel, mục Visa requirements, tra ngày 27/12/2026. `until`: ngày cuối chính sách còn áp dụng.
 */
const VISA_FREE: { countries: string; days: number; until?: string }[] = [
  { countries: "DE FR IT ES GB RU JP KR DK SE NO FI BY", days: 45, until: "2028-03-14" },
  { countries: "BE BG HR CZ HU LU NL PL RO SK SI CH", days: 45, until: "2028-08-14" },
  { countries: "CL PA", days: 90 },
  { countries: "KH LA MY MM SG TH", days: 30 },
  { countries: "PH", days: 21 },
  { countries: "BN ID", days: 14 },
];

export function visaFreeDays(country: string, entry: string): number | null {
  const rule = VISA_FREE.find((r) => r.countries.split(" ").includes(country));
  return rule && (!rule.until || entry <= rule.until) ? rule.days : null;
}

/** Ngày nhập cảnh tính là ngày thứ nhất. */
export const lastAllowedDay = (entry: string, days: number) => addDays(entry, days - 1);

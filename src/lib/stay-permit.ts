import { addDays, daysBetween, formatDay } from "./dates";

/** Báo trước từng này ngày ở trang Tổng quan. */
export const PERMIT_WARNING_DAYS = 14;

/** Ngày hết hạn là ngày cuối cùng còn được ở lại. */
export function permitLeft(expiry: string, day: string) {
  const days = daysBetween(day, expiry);
  return {
    days,
    label: days < 0 ? `quá hạn ${-days} ngày` : days === 0 ? "hết hạn hôm nay" : `còn ${days} ngày`,
    level: days < 0 ? ("late" as const) : days <= PERMIT_WARNING_DAYS ? ("soon" as const) : ("ok" as const),
  };
}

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

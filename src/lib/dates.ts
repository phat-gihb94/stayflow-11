/** Việt Nam không đổi giờ mùa, luôn là UTC+7. */
export const TIME_ZONE = "Asia/Ho_Chi_Minh";
const DAY_MS = 86_400_000;

const isoDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const dateTime = new Intl.DateTimeFormat("vi-VN", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Ngày "YYYY-MM-DD" theo giờ Việt Nam. */
export const toDay = (at: Date) => isoDay.format(at);
export const today = () => toDay(new Date());

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** 00:00 giờ Việt Nam của ngày đó. */
export const startOfDay = (day: string) => new Date(`${day}T00:00:00+07:00`);

/** "2026-12-26" → "26/12/2026" */
export const formatDay = (day: string) => day.split("-").reverse().join("/");

const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2026-12-26" → "26 December 2026" */
export function formatDayEn(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS_EN[m - 1]} ${y}`;
}

/** → "26/12/2026 14:05" */
export function formatDateTime(at: Date): string {
  const p = Object.fromEntries(dateTime.formatToParts(at).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
/** 0 = Chủ nhật ... 6 = Thứ Bảy */
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
/** "2026-12-26" → "Thứ Bảy, 26/12/2026" */
export const formatLongDay = (day: string) => `${WEEKDAYS[weekdayOf(day)]}, ${formatDay(day)}`;

/** Cộng tháng; ngày không có thì lấy ngày cuối tháng: 31/01 + 1 tháng = 28/02. */
export function addMonths(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  return `${last.toISOString().slice(0, 8)}${String(Math.min(d, last.getUTCDate())).padStart(2, "0")}`;
}

/** Các ngày trong [from, to). */
export const eachDay = (from: string, to: string) =>
  Array.from({ length: Math.max(0, daysBetween(from, to)) }, (_, i) => addDays(from, i));

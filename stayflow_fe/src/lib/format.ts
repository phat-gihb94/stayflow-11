import { CODES } from "@/lib/country-codes";
// Ngày luôn là chuỗi "YYYY-MM-DD" theo giờ Việt Nam. Không dùng new Date("...") trực tiếp để tránh lệch múi giờ.
const TZ = "Asia/Ho_Chi_Minh";

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());

const utc = (d: string) => new Date(`${d}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(d: string, n: number) {
  const x = utc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return iso(x);
}
export function addMonths(d: string, n: number) {
  const x = utc(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return iso(x);
}
export const nightsBetween = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / 86_400_000);
export const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
export const weekday = (d: string) => utc(d).getUTCDay();
export const weekdayName = (d: string) => ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][weekday(d)];

export function date(d?: string | null) {
  if (!d) return "–";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${day}/${m}/${y}`;
}
export const shortDate = (d: string) => date(d).slice(0, 5);
export const month = (d: string) => `${d.slice(5, 7)}/${d.slice(0, 4)}`;
export const dateTime = (d?: string | null) =>
  d ? new Intl.DateTimeFormat("vi-VN", { timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(d)) : "–";

const number = new Intl.NumberFormat("vi-VN");
export const num = (n: number) => number.format(n);
export const money = (n: number) => `${number.format(n)} ₫`;
/** Viết gọn mà không làm tròn, cho giá phòng: 650k, 1,25 tr. */
export const priceText = (n: number) => (n >= 1e6 ? `${number.format(n / 1e6)} tr` : n >= 1e3 ? `${number.format(n / 1e3)}k` : number.format(n));
export function shortMoney(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `${number.format(Math.round(n / 1e7) / 100)} tỷ`;
  if (a >= 1e6) return `${number.format(Math.round(n / 1e5) / 10)} tr`;
  if (a >= 1e3) return `${number.format(Math.round(n / 1e3))}k`;
  return number.format(n);
}
export const fileSize = (n: number) => (n < 1e6 ? `${Math.ceil(n / 1024)} KB` : `${num(Math.round(n / 1e5) / 10)} MB`);

const regions = new Intl.DisplayNames(["vi"], { type: "region" });
export const country = (code: string) => {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
};
export const countries = [
  { value: "VN", label: "Việt Nam" },
  ...CODES.slice(1)
    .map((value) => ({ value, label: country(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, "vi")),
];
/** Ngày Việt Nam của một mốc giờ máy chủ gửi (giờ UTC). */
export const dateOf = (t: string) => date(new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(t)));

/** Bỏ dấu tiếng Việt và hoa thường, giống hàm fold_text trong database. */
export const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "").replace(/đ/g, "d");
export const matches = (search: string, ...texts: string[]) => fold(texts.join(" ")).includes(fold(search.trim()));

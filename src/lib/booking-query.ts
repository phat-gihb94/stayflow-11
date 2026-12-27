import { isDay } from "./dates";

/** Bộ lọc của trang Đặt phòng, đọc từ thanh địa chỉ. Trang và file Excel dùng chung để ra cùng một danh sách. */
export type BookingFilter = "nhan-phong" | "sap-den" | "dang-o" | "lich-su" | "tat-ca";
export const RESULTS = [
  ["da-tra", "CHECKED_OUT"],
  ["da-huy", "CANCELLED"],
  ["khong-den", "NO_SHOW"],
] as const;
export type BookingQuery = { filter: BookingFilter | null; q: string; result?: (typeof RESULTS)[number][1]; from: string; to: string };

const FILTERS: string[] = ["nhan-phong", "sap-den", "dang-o", "lich-su", "tat-ca"] satisfies BookingFilter[];

export function bookingQuery({ loc, q = "", kq, tu = "", den = "" }: { loc?: string; q?: string; kq?: string; tu?: string; den?: string }): BookingQuery {
  // "da-xong" là tên cũ của tab Lịch sử.
  const asked = loc === "da-xong" ? "lich-su" : loc;
  let [from, to] = [isDay(tu) ? tu : "", isDay(den) ? den : ""];
  if (from && to && from > to) [from, to] = [to, from];
  return { filter: q ? "tat-ca" : asked && FILTERS.includes(asked) ? (asked as BookingFilter) : null, q, result: RESULTS.find(([k]) => k === kq)?.[1], from, to };
}

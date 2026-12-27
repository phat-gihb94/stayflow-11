import { addDays, daysBetween, weekdayOf } from "./dates";

export type DataRequestKind = "VIEW" | "CORRECT" | "WITHDRAW" | "DELETE";
export const DATA_REQUEST_KIND: Record<DataRequestKind, string> = {
  VIEW: "Xem dữ liệu của mình",
  CORRECT: "Sửa dữ liệu sai",
  WITHDRAW: "Ngừng dùng dữ liệu",
  DELETE: "Xóa dữ liệu",
};
/** Số ngày phải làm xong, tính từ ngày nhận (SPEC mục 9). Được gia hạn một lần, thêm đúng số ngày đó. */
export const REQUEST_DAYS: Record<DataRequestKind, number> = { VIEW: 10, CORRECT: 10, WITHDRAW: 15, DELETE: 20 };
const ACK_WORKDAYS = 2;

/** Bỏ thứ Bảy, Chủ nhật; chưa tính ngày lễ nên hạn báo ra có thể sớm hơn thật, không bao giờ trễ hơn. */
export function ackDue(received: string) {
  let day = received;
  for (let left = ACK_WORKDAYS; left > 0; ) {
    day = addDays(day, 1);
    if (![0, 6].includes(weekdayOf(day))) left--;
  }
  return day;
}

export const requestDue = (r: { kind: DataRequestKind; receivedDate: string; extended: boolean }) => addDays(r.receivedDate, REQUEST_DAYS[r.kind] * (r.extended ? 2 : 1));

/** Việc phải làm tiếp theo và hạn của nó: báo đã nhận trước, xong rồi tới làm theo yêu cầu. */
export function nextStep(r: { kind: DataRequestKind; receivedDate: string; extended: boolean; ackedAt: Date | null }, day: string) {
  const due = r.ackedAt ? requestDue(r) : ackDue(r.receivedDate);
  const left = daysBetween(day, due);
  return { due, left, late: left < 0, urgent: left <= (r.ackedAt ? 3 : 1) };
}

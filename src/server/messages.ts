import { RENEW_ASK_DAYS } from "@/lib/contract";
import { daysBetween, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { arrivalMessage, checkoutMessage, paymentMessage, renewalMessage } from "@/lib/messages";
import { assertCan, type Actor } from "@/lib/permissions";
import { formatMonth } from "@/lib/rent";
import { getMoney } from "./money";
import { bankOf, getSettingRow } from "./settings";

export type GuestMessage = { key: string; label: string; subject: string; text: string };

/** Các tin nhắn dùng được lúc này của một booking, tin cần nhất đứng đầu. */
export async function guestMessages(actor: Actor, bookingId: number, day = today()): Promise<{ email: string; messages: GuestMessage[] } | null> {
  assertCan(actor, "operate");
  const [b, money, s] = await Promise.all([
    db.booking.findUnique({ where: { id: bookingId }, include: { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true, nationality: true, email: true } }, nights: { select: { price: true } } } }),
    getMoney(actor, bookingId),
    getSettingRow(),
  ]);
  if (!b || !money || b.status === "CANCELLED" || b.status === "NO_SHOW") return null;
  const long = b.type === "LONG_TERM";
  const who = { name: b.primaryGuest.fullName, foreign: b.primaryGuest.nationality !== "VN", room: b.room.roomNumber, property: s.propertyName, phone: s.contactPhone };
  const bank = bankOf(s);
  const due = Math.max(0, money.due);

  const arrival: GuestMessage[] =
    b.status === "CONFIRMED"
      ? [
          {
            key: "nhan-phong",
            label: "Hướng dẫn nhận phòng",
            subject: `Booking ${b.code}`,
            text: arrivalMessage(who, {
              code: b.code,
              from: b.checkInDate,
              to: b.checkOutDate,
              checkInTime: s.checkInTime,
              checkOutTime: s.checkOutTime,
              address: s.propertyAddress,
              guideVi: s.arrivalGuideVi,
              guideEn: s.arrivalGuideEn,
              long,
              monthlyPrice: b.monthlyPrice ?? 0,
              deposit: b.depositRequired,
              total: money.total,
              due: money.due,
            }),
          },
        ]
      : [];

  // Dài hạn: mỗi phiếu một tin, vì nội dung chuyển khoản là mã phiếu.
  const payments: GuestMessage[] = long
    ? money.invoices
        .filter((i) => i.status !== "VOID" && i.due > 0)
        .map((i) => ({
          key: `tien-${i.id}`,
          label: `Nhắc tiền ${i.month ? `tháng ${formatMonth(i.month)}` : "phiếu cuối"}`,
          subject: `Payment ${i.number}`,
          text: paymentMessage(who, {
            code: i.number,
            label: i.month ? { vi: `phiếu tháng ${formatMonth(i.month)} (${i.number})`, en: `the ${formatMonth(i.month)} bill (${i.number})` } : { vi: `phiếu quyết toán ${i.number}`, en: `the final bill ${i.number}` },
            due: i.due,
            dueDate: i.dueDate,
            day,
            bank,
          }),
        }))
    : due > 0
      ? [
          {
            key: "tien",
            label: "Nhắc tiền phòng",
            subject: `Payment ${b.code}`,
            text: paymentMessage(who, {
              code: b.code,
              label: { vi: `đặt phòng ${b.code}`, en: `booking ${b.code}` },
              due,
              // Chưa đến thì hẹn trả khi nhận phòng; đang ở hoặc đã đi thì theo ngày trả phòng, giống trang Cần thu.
              dueDate: b.status === "CONFIRMED" ? b.checkInDate : b.checkOutDate,
              day,
              bank,
            }),
          },
        ]
      : [];

  const left = daysBetween(day, b.checkOutDate);
  const renew: GuestMessage[] =
    long && b.status === "CHECKED_IN" && left >= 0 && left <= RENEW_ASK_DAYS
      ? [{ key: "gia-han", label: "Hỏi khách có ở tiếp không", subject: `Lease ${b.code}`, text: renewalMessage(who, { to: b.checkOutDate, day }) }]
      : [];

  const checkout: GuestMessage[] =
    b.status === "CHECKED_IN"
      ? [{ key: "tra-phong", label: "Nhắc trả phòng", subject: `Check-out ${b.code}`, text: checkoutMessage(who, { to: b.checkOutDate, day, checkOutTime: s.checkOutTime, long, deposit: money.held, due }) }]
      : [];
  const leavingSoon = left <= 3;
  return { email: b.primaryGuest.email, messages: [...arrival, ...(leavingSoon ? [...checkout, ...payments, ...renew] : [...renew, ...payments, ...checkout])] };
}

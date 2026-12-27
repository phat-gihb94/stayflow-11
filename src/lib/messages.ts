import { daysBetween, formatDay, formatDayEn } from "./dates";
import { formatVnd, formatVndEn } from "./money";
import { transferNote } from "./vietqr";

/** Lời nhắn soạn sẵn để quản lý sửa rồi tự gửi. App không tự gửi gì cho khách. */
type Common = { name: string; foreign: boolean; room: string; property: string; phone: string };
type Text = { vi: string[]; en: string[] };

/** Khách Việt nhận bản tiếng Việt. Khách nước ngoài nhận tiếng Anh trước, tiếng Việt sau. */
function compose({ name, foreign, room, property, phone }: Common, { vi, en }: Text) {
  const sign = [property, phone].filter(Boolean).join(" · ");
  const viText = `Chào ${name} (Phòng ${room}),\n\n${vi.filter(Boolean).join("\n")}`;
  if (!foreign) return `${viText}\n\n${sign}`;
  return `Dear ${name} (Room ${room}),\n\n${en.filter(Boolean).join("\n")}\n\n---\n\n${viText}\n\n${sign}`;
}

const nightsEn = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;

export function arrivalMessage(
  who: Common,
  b: { code: string; from: string; to: string; checkInTime: string; checkOutTime: string; address: string; guideVi: string; guideEn: string; long: boolean; monthlyPrice: number; deposit: number; total: number; due: number },
) {
  const nights = daysBetween(b.from, b.to);
  return compose(who, {
    vi: [
      `Phòng của bạn đã được giữ, mã đặt phòng ${b.code}.`,
      `- Nhận phòng: từ ${b.checkInTime} ngày ${formatDay(b.from)}`,
      `- Trả phòng: trước ${b.checkOutTime} ngày ${formatDay(b.to)}${b.long ? "" : ` (${nights} đêm)`}`,
      b.address && `- Địa chỉ: ${b.address}`,
      b.long ? `- Tiền phòng: ${formatVnd(b.monthlyPrice)}/tháng${b.deposit ? `, tiền cọc ${formatVnd(b.deposit)}` : ""}` : `- Tổng tiền: ${formatVnd(b.total)}${b.due > 0 && b.due !== b.total ? `, còn lại ${formatVnd(b.due)}` : b.due <= 0 ? ", đã trả đủ" : ""}`,
      "",
      `Khi đến, mỗi người mang theo ${who.foreign ? "hộ chiếu" : "CCCD hoặc hộ chiếu"} bản gốc để khai báo lưu trú. Bạn nhắn giúp chúng tôi giờ đến dự kiến nhé.`,
      b.guideVi && `\n${b.guideVi}`,
    ].filter((x) => x !== ""),
    en: [
      `Your room is reserved, booking code ${b.code}.`,
      `- Check-in: from ${b.checkInTime} on ${formatDayEn(b.from)}`,
      `- Check-out: before ${b.checkOutTime} on ${formatDayEn(b.to)}${b.long ? "" : ` (${nightsEn(nights)})`}`,
      b.address && `- Address: ${b.address}`,
      b.long ? `- Rent: ${formatVndEn(b.monthlyPrice)}/month${b.deposit ? `, deposit ${formatVndEn(b.deposit)}` : ""}` : `- Total: ${formatVndEn(b.total)}${b.due > 0 && b.due !== b.total ? `, ${formatVndEn(b.due)} left to pay` : b.due <= 0 ? ", fully paid" : ""}`,
      "Please bring the original passport of every guest. We must register your stay with the police. Let us know your expected arrival time.",
      b.guideEn && `\n${b.guideEn}`,
    ],
  });
}

export type Bank = { name: string; accountNo: string; accountName: string } | null;

export function paymentMessage(who: Common, p: { code: string; label: Text1; due: number; dueDate: string; day: string; bank: Bank }) {
  const late = p.dueDate < p.day;
  return compose(who, {
    vi: [
      `Bạn còn ${formatVnd(p.due)} cho ${p.label.vi}, ${late ? `đã quá hạn từ ngày ${formatDay(p.dueDate)}` : `hạn trả ngày ${formatDay(p.dueDate)}`}.`,
      ...(p.bank ? [`Chuyển khoản: ${p.bank.name}, số tài khoản ${p.bank.accountNo}, ${p.bank.accountName}.`, `Nội dung: ${transferNote(p.code)}`] : []),
      "Nếu bạn vừa trả rồi thì bỏ qua tin này nhé. Cảm ơn bạn.",
    ],
    en: [
      `You have ${formatVndEn(p.due)} left to pay for ${p.label.en}, ${late ? `overdue since ${formatDayEn(p.dueDate)}` : `due on ${formatDayEn(p.dueDate)}`}.`,
      ...(p.bank ? [`Bank transfer: ${p.bank.name}, account ${p.bank.accountNo}, ${p.bank.accountName}.`, `Transfer note: ${transferNote(p.code)}`] : []),
      "If you have just paid, please ignore this message. Thank you.",
    ],
  });
}
type Text1 = { vi: string; en: string };

export function checkoutMessage(who: Common, b: { to: string; day: string; checkOutTime: string; long: boolean; deposit: number; due: number }) {
  const left = daysBetween(b.day, b.to);
  const when: Text1 =
    left < 0
      ? { vi: `Ngày trả phòng của bạn là ${formatDay(b.to)}, đã qua ${-left} ngày. Bạn muốn ở thêm hay trả phòng, vui lòng báo ngay cho chúng tôi.`, en: `Your check-out date was ${formatDayEn(b.to)}, ${-left} ${left === -1 ? "day" : "days"} ago. Please tell us today whether you want to stay longer or check out.` }
      : { vi: `Bạn trả phòng trước ${b.checkOutTime} ngày ${formatDay(b.to)}${left === 0 ? " (hôm nay)" : left === 1 ? " (ngày mai)" : ""}.`, en: `Your check-out is before ${b.checkOutTime} on ${formatDayEn(b.to)}${left === 0 ? " (today)" : left === 1 ? " (tomorrow)" : ""}.` };
  return compose(who, {
    vi: [
      when.vi,
      "- Kiểm tra lại đồ đạc, giấy tờ, sạc điện thoại.",
      "- Tắt điện, khóa nước và trả chìa khóa hoặc thẻ nếu có.",
      b.long ? `- Chúng tôi sẽ cùng bạn ghi chỉ số điện nước lần cuối${b.deposit > 0 ? ` và tính lại tiền cọc ${formatVnd(b.deposit)}` : ""}.` : "",
      b.due > 0 ? `- Còn phải trả: ${formatVnd(b.due)}.` : "",
      left < 0 ? "" : "Bạn muốn ở thêm hoặc đi sớm thì báo chúng tôi nhé. Cảm ơn bạn đã ở đây.",
    ],
    en: [
      when.en,
      "- Please check your belongings, documents and chargers.",
      "- Turn off the lights and water and return any key or card.",
      b.long ? `- We will read the electricity and water meters with you${b.deposit > 0 ? ` and settle your deposit of ${formatVndEn(b.deposit)}` : ""}.` : "",
      b.due > 0 ? `- Left to pay: ${formatVndEn(b.due)}.` : "",
      left < 0 ? "" : "If you want to stay longer or leave earlier, please let us know. Thank you for staying with us.",
    ],
  });
}

export function renewalMessage(who: Common, b: { to: string; day: string }) {
  const left = daysBetween(b.day, b.to);
  return compose(who, {
    vi: [
      `Hợp đồng thuê phòng của bạn hết hạn ngày ${formatDay(b.to)}${left > 0 ? `, còn ${left} ngày` : " (hôm nay)"}. Bạn có muốn ở tiếp không?`,
      "- Nếu ở tiếp: cho chúng tôi biết bạn muốn ở đến ngày nào. Chúng tôi sẽ gửi phụ lục gia hạn để hai bên ký.",
      who.foreign ? "- Bạn gửi giúp thị thực hoặc giấy tờ cư trú còn hạn trong thời gian ở tiếp." : "",
      "- Nếu trả phòng: chúng tôi sẽ hẹn giờ ghi điện nước và quyết toán tiền cọc.",
      "Bạn trả lời sớm giúp để chúng tôi giữ phòng nhé. Cảm ơn bạn.",
    ],
    en: [
      `Your lease ends on ${formatDayEn(b.to)}${left > 0 ? `, in ${left} ${left === 1 ? "day" : "days"}` : " (today)"}. Would you like to stay longer?`,
      "- If you want to stay: tell us your new end date. We will prepare an extension addendum for both of us to sign.",
      "- Please also send us a visa or residence document that is valid for the longer stay.",
      "- If you want to leave: we will arrange a time to read the meters and settle your deposit.",
      "Please reply soon so we can keep the room for you. Thank you.",
    ],
  });
}

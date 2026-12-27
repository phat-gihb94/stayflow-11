import type { Bi } from "./contract";
import { daysBetween, formatDateTime, formatDay, formatDayEn } from "./dates";
import { formatAmount, formatVnd, formatVndEn } from "./money";
import { groupNights } from "./pricing";

/** Phiếu xác nhận đặt phòng (gửi trước khi đến) và phiếu nhận phòng (in, ký). Chỉ tính toán, không đụng database, nên dùng được cho cả phần xem trước. */
export type Lang = "vi" | "en";
export type SlipKind = "confirm" | "checkin";
export type SlipTemplate = {
  titleVi: string;
  titleEn: string;
  greetingVi: string;
  greetingEn: string;
  closingVi: string;
  closingEn: string;
  cancelPolicyVi: string;
  cancelPolicyEn: string;
  houseRulesVi: string;
  houseRulesEn: string;
  privacyVi: string;
  privacyEn: string;
};

/** Câu dùng khi quản lý chưa soạn riêng. */
export const DEFAULT_TEMPLATE = {
  titleVi: "Xác nhận đặt phòng",
  titleEn: "Booking confirmation",
  greetingVi: "Chào {Tên khách},\n\nCảm ơn bạn đã chọn {Tên cơ sở}. Phòng của bạn đã được giữ, mã đặt phòng {Mã đặt phòng}.",
  greetingEn: "Dear {Tên khách},\n\nThank you for choosing {Tên cơ sở}. Your room is reserved, booking code {Mã đặt phòng}.",
  closingVi: "Bạn nhắn giúp chúng tôi giờ đến dự kiến nhé. Hẹn gặp bạn!",
  closingEn: "Please let us know your expected arrival time. See you soon!",
  privacyVi: [
    "{Tên cơ sở} lưu họ tên, ngày sinh, quốc tịch, số và ảnh giấy tờ, cách liên hệ của bạn để khai báo lưu trú với công an, lập hợp đồng và thu tiền.",
    "Chúng tôi chỉ cung cấp dữ liệu này cho cơ quan nhà nước khi pháp luật yêu cầu. Không bán, không dùng để quảng cáo.",
    "Ảnh giấy tờ được xóa sau {Số tháng giữ ảnh} tháng kể từ khi bạn trả phòng. Sổ lưu trú và chứng từ thu tiền giữ theo thời hạn luật định.",
    "Bạn có quyền xem, sửa, ngừng cho dùng hoặc yêu cầu xóa dữ liệu của mình. Hãy báo với quản lý.",
  ].join("\n"),
  privacyEn: [
    "{Tên cơ sở} keeps your name, date of birth, nationality, ID number and photos of your ID, and contact details to register your stay with the police, prepare the contract and collect payment.",
    "We share this data only with state authorities when the law requires it. We do not sell it or use it for advertising.",
    "ID photos are deleted {Số tháng giữ ảnh} months after you check out. Residence and payment records are kept for the period set by law.",
    "You may ask to see, correct, stop the use of or delete your data. Please tell the manager.",
  ].join("\n"),
};

/** Mẫu nội quy để quản lý sửa lại cho đúng nhà mình. Chỉ in sau khi đã lưu. */
export const SAMPLE_RULES = {
  vi: [
    "Mỗi khách mang theo hộ chiếu hoặc CCCD bản gốc để khai báo lưu trú.",
    "Giữ yên tĩnh từ 22:00 đến 07:00.",
    "Không hút thuốc trong phòng.",
    "Khách đến thăm cần báo trước cho quản lý.",
    "Tắt điện, máy lạnh và khóa cửa khi ra ngoài.",
    "Làm hỏng hoặc mất đồ trong phòng thì bồi thường theo giá trị thực tế.",
  ].join("\n"),
  en: [
    "Every guest must bring an original passport or ID card for police registration.",
    "Please keep quiet from 22:00 to 07:00.",
    "No smoking in the room.",
    "Please tell the manager before having visitors.",
    "Turn off lights and air conditioning and lock the door when you go out.",
    "Damaged or lost items are charged at their actual value.",
  ].join("\n"),
};

/** Các mục tự điền trong lời chào và lời kết. Tên mục giống nhau ở cả hai ngôn ngữ, giá trị theo ngôn ngữ của ô. */
export const TOKENS = ["Tên khách", "Mã đặt phòng", "Số phòng", "Ngày nhận", "Ngày trả", "Tên cơ sở", "Điện thoại"] as const;
type Token = (typeof TOKENS)[number];
export const unknownTokens = (text: string, known: readonly string[] = TOKENS) => [...text.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).filter((t) => !known.includes(t));
const fillTokens = (text: string, values: Partial<Record<string, string>>) => text.replace(/\{([^{}]*)\}/g, (all, t: string) => values[t] ?? all);

/** Thông báo về dữ liệu cá nhân có mục tự điền riêng, vì in được cả khi không gắn với booking nào. */
export const PRIVACY_TOKENS = ["Tên cơ sở", "Điện thoại", "Số tháng giữ ảnh"] as const;
export const PRIVACY_TITLE: Bi = { vi: "Thông báo về dữ liệu cá nhân", en: "Personal data notice" };
export function privacyNotice(text: Bi, p: { property: string; phone: string; keepMonths: number }): Slip["blocks"][number] {
  const values: Record<(typeof PRIVACY_TOKENS)[number], string> = { "Tên cơ sở": p.property, "Điện thoại": p.phone, "Số tháng giữ ảnh": String(p.keepMonths) };
  return block(PRIVACY_TITLE, fillTokens(text.vi || DEFAULT_TEMPLATE.privacyVi, values), fillTokens(text.en || DEFAULT_TEMPLATE.privacyEn, values))[0];
}

export type SlipInput = {
  kind: SlipKind;
  foreign: boolean;
  template: SlipTemplate;
  property: { name: string; address: string; phone: string };
  code: string;
  guest: { name: string; phone: string; email: string; nationality: Bi; idLabel: Bi; idNumber: string };
  /** Người ở cùng, không gồm người đại diện. */
  others: string[];
  room: { number: string; type: string };
  from: string;
  to: string;
  checkInTime: string;
  checkOutTime: string;
  actualCheckInAt: Date | null;
  long: { monthlyPrice: number; deposit: number; depositHeld: number; fees: { name: string; amount: number }[]; readings: { electric: string; water: string } | null; billed: { total: number; paid: number; due: number } } | null;
  nights: { date: string; price: number }[];
  extras: { description: string; descriptionEn: string; amount: number }[];
  total: number;
  paid: number;
  due: number;
  /** Số tháng giữ ảnh giấy tờ, để in trong thông báo về dữ liệu cá nhân. */
  keepMonths: number;
  exportedAt: Date;
  exportedBy: string;
};

export type Slip = {
  kind: SlipKind;
  /** Khách nước ngoài: tiếng Anh trước, tiếng Việt sau. Khách Việt: chỉ tiếng Việt. */
  langs: Lang[];
  code: string;
  property: SlipInput["property"];
  title: Bi;
  greeting: Bi | null;
  closing: Bi | null;
  facts: { label: Bi; value: Bi }[];
  lines: { label: Bi; detail: Bi; amount: number }[];
  sums: { label: Bi; amount: number; strong?: boolean }[];
  notes: Bi[];
  blocks: { title: Bi; items: Bi[] }[];
  signatures: { title: Bi; name: string }[];
};

const same = (v: string): Bi => ({ vi: v, en: v });
const nightsEn = (n: number) => `${n} ${n === 1 ? "night" : "nights"}`;
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function block(title: Bi, vi: string, en: string): Slip["blocks"] {
  const [a, b] = [lines(vi), lines(en)];
  if (!a.length && !b.length) return [];
  return [{ title, items: Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({ vi: a[i] ?? "", en: b[i] ?? "" })) }];
}

export function buildSlip(c: SlipInput): Slip {
  const t = c.template;
  const checkin = c.kind === "checkin";
  const stay = daysBetween(c.from, c.to);
  const day = (d: string): Bi => ({ vi: formatDay(d), en: formatDayEn(d) });
  const values = (l: Lang): Record<Token, string> => ({
    "Tên khách": c.guest.name,
    "Mã đặt phòng": c.code,
    "Số phòng": c.room.number,
    "Ngày nhận": day(c.from)[l],
    "Ngày trả": day(c.to)[l],
    "Tên cơ sở": c.property.name,
    "Điện thoại": c.property.phone,
  });
  const text = (vi: string, en: string, byDefault: Bi): Bi => ({ vi: fillTokens(vi || byDefault.vi, values("vi")), en: fillTokens(en || byDefault.en, values("en")) });
  const contact = [c.guest.phone, c.guest.email].filter(Boolean).join(", ");

  const facts: Slip["facts"] = [
    { label: { vi: "Mã đặt phòng", en: "Booking code" }, value: same(c.code) },
    { label: { vi: "Khách", en: "Guest" }, value: same(c.guest.name) },
    ...(checkin
      ? [
          { label: { vi: "Quốc tịch", en: "Nationality" }, value: c.guest.nationality },
          // Số giấy tờ chỉ in trên phiếu ký tại chỗ, không nằm trong thư gửi đi.
          { label: c.guest.idLabel, value: same(c.guest.idNumber || "…………………") },
          ...(contact ? [{ label: { vi: "Liên hệ", en: "Contact" }, value: same(contact) }] : []),
          ...(c.others.length ? [{ label: { vi: "Ở cùng", en: "Other guests" }, value: same(c.others.join(", ")) }] : []),
        ]
      : [{ label: { vi: "Số người", en: "Guests" }, value: same(String(c.others.length + 1)) }]),
    { label: { vi: "Phòng", en: "Room" }, value: same(`${c.room.number}, ${c.room.type}`) },
    c.actualCheckInAt && checkin
      ? { label: { vi: "Nhận phòng lúc", en: "Checked in" }, value: same(formatDateTime(c.actualCheckInAt)) }
      : { label: { vi: "Nhận phòng", en: "Check-in" }, value: { vi: `từ ${c.checkInTime}, ${formatDay(c.from)}`, en: `from ${c.checkInTime}, ${formatDayEn(c.from)}` } },
    { label: checkin ? { vi: "Dự kiến trả phòng", en: "Expected check-out" } : { vi: "Trả phòng", en: "Check-out" }, value: { vi: `trước ${c.checkOutTime}, ${formatDay(c.to)}`, en: `before ${c.checkOutTime}, ${formatDayEn(c.to)}` } },
    ...(c.long ? [] : [{ label: { vi: "Thời gian ở", en: "Length of stay" }, value: { vi: `${stay} đêm`, en: nightsEn(stay) } }]),
    ...(c.long?.readings && checkin
      ? [
          { label: { vi: "Số điện lúc nhận", en: "Electricity meter at check-in" }, value: same(`${c.long.readings.electric} kWh`) },
          { label: { vi: "Số nước lúc nhận", en: "Water meter at check-in" }, value: same(`${c.long.readings.water} m³`) },
        ]
      : []),
    ...(checkin ? [{ label: { vi: "Ngày lập phiếu", en: "Issued" }, value: same(`${formatDateTime(c.exportedAt)}, ${c.exportedBy}`) }] : []),
  ];

  const times = (n: number, price: number, vi: string, en: string): Bi => ({ vi: `${n} ${vi} x ${formatAmount(price)}`, en: `${en} x ${formatAmount(price).replace(/\./g, ",")}` });
  const rows: Slip["lines"] = c.long
    ? [
        { label: { vi: "Tiền phòng mỗi tháng", en: "Monthly rent" }, detail: same(""), amount: c.long.monthlyPrice },
        ...c.long.fees.map((f) => ({ label: { vi: `${f.name} mỗi tháng`, en: `${f.name}, monthly` }, detail: same(""), amount: f.amount })),
      ]
    : [
        ...groupNights(c.nights).map((g) => ({
          label: { vi: `Tiền phòng ${g.nights > 1 ? `${formatDay(g.from)} đến ${formatDay(g.to)}` : formatDay(g.from)}`, en: `Room ${g.nights > 1 ? `${formatDayEn(g.from)} to ${formatDayEn(g.to)}` : formatDayEn(g.from)}` },
          detail: times(g.nights, g.price, "đêm", nightsEn(g.nights)),
          amount: g.price * g.nights,
        })),
        ...c.extras.map((e) => ({ label: { vi: e.description, en: e.descriptionEn || e.description }, detail: same(""), amount: e.amount })),
      ];
  const sums: Slip["sums"] = c.long
    ? [
        ...(c.long.deposit > 0
          ? [
              { label: { vi: "Tiền cọc", en: "Deposit" }, amount: c.long.deposit },
              { label: { vi: "Đã nhận cọc", en: "Deposit received" }, amount: c.long.depositHeld },
              { label: { vi: "Còn thiếu cọc", en: "Deposit left to pay" }, amount: Math.max(0, c.long.deposit - c.long.depositHeld), strong: true },
            ]
          : []),
        ...(checkin && c.long.billed.total > 0
          ? [
              { label: { vi: "Tiền nhà đã báo", en: "Rent billed so far" }, amount: c.long.billed.total },
              { label: { vi: "Đã trả", en: "Paid" }, amount: c.long.billed.paid },
              { label: { vi: "Còn phải trả", en: "Left to pay" }, amount: c.long.billed.due, strong: true },
            ]
          : []),
      ]
    : [
        { label: { vi: "Tổng tiền", en: "Total" }, amount: c.total },
        { label: { vi: "Đã trả trước", en: "Already paid" }, amount: c.paid },
        { label: c.due < 0 ? { vi: "Hoàn lại khách", en: "Refund" } : { vi: "Còn phải trả", en: "Left to pay" }, amount: Math.abs(c.due), strong: true },
      ];

  return {
    kind: c.kind,
    langs: c.foreign ? ["en", "vi"] : ["vi"],
    code: c.code,
    property: c.property,
    title: checkin ? { vi: "Phiếu nhận phòng", en: "Check-in form" } : text(t.titleVi, t.titleEn, { vi: DEFAULT_TEMPLATE.titleVi, en: DEFAULT_TEMPLATE.titleEn }),
    greeting: checkin ? null : text(t.greetingVi, t.greetingEn, { vi: DEFAULT_TEMPLATE.greetingVi, en: DEFAULT_TEMPLATE.greetingEn }),
    closing: checkin ? null : text(t.closingVi, t.closingEn, { vi: DEFAULT_TEMPLATE.closingVi, en: DEFAULT_TEMPLATE.closingEn }),
    facts,
    lines: rows,
    sums,
    notes: c.long ? [{ vi: checkin ? "Phiếu này không thay hợp đồng thuê." : "Điện, nước tính theo đồng hồ riêng của phòng. Điều khoản đầy đủ nằm trong hợp đồng thuê.", en: checkin ? "This form does not replace the lease contract." : "Electricity and water are charged by the room's own meters. Full terms are in the lease contract." }] : [],
    blocks: [...block({ vi: "Chính sách hủy", en: "Cancellation policy" }, t.cancelPolicyVi, t.cancelPolicyEn), ...block({ vi: "Nội quy", en: "House rules" }, t.houseRulesVi, t.houseRulesEn), ...(checkin ? [privacyNotice({ vi: t.privacyVi, en: t.privacyEn }, { property: c.property.name, phone: c.property.phone, keepMonths: c.keepMonths })] : [])],
    signatures: checkin
      ? [
          { title: { vi: "Khách", en: "Guest" }, name: c.guest.name },
          { title: { vi: "Người giao phòng", en: "Property representative" }, name: c.exportedBy },
        ]
      : [],
  };
}

export const money = (amount: number, lang: Lang) => (lang === "en" ? formatVndEn(amount) : formatVnd(amount));

/** Tách nội dung theo từng thứ tiếng. Dòng chưa có bản tiếng Anh thì để nguyên tiếng Việt. */
export const say = (b: Bi, lang: Lang) => b[lang] || b.vi || b.en;

/** Bản chữ, để dán vào Zalo hoặc mở sẵn trong thư. */
export function slipText(s: Slip) {
  const part = (l: Lang) =>
    [
      s.greeting && say(s.greeting, l),
      s.facts.map((f) => `- ${say(f.label, l)}: ${say(f.value, l)}`).join("\n"),
      [...s.lines.map((x) => `- ${say(x.label, l)}${say(x.detail, l) && ` (${say(x.detail, l)})`}: ${money(x.amount, l)}`), ...s.sums.map((x) => `- ${say(x.label, l)}: ${money(x.amount, l)}`)].join("\n"),
      ...s.notes.map((n) => say(n, l)),
      ...s.blocks.map((b) => `${say(b.title, l)}:\n${b.items.map((i) => `- ${say(i, l)}`).join("\n")}`),
      s.closing && say(s.closing, l),
    ]
      .filter(Boolean)
      .join("\n\n");
  return `${s.langs.map(part).join("\n\n---\n\n")}\n\n${[s.property.name, s.property.address, s.property.phone].filter(Boolean).join("\n")}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const para = (s: string) => esc(s).replace(/\n/g, "<br>");

/** Thư HTML. Chương trình đọc thư chỉ hiểu kiểu viết thẳng vào từng thẻ, nên không dùng chung với giao diện của app. */
export function slipHtml(s: Slip, images: { cover?: string; logo?: string } = {}) {
  const cell = "padding:7px 0;border-bottom:1px solid #e5e5e5;vertical-align:top;";
  const part = (l: Lang) => `
<h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:#12525b;">${esc(say(s.title, l))}</h1>
${s.greeting ? `<p style="margin:0 0 16px;">${para(say(s.greeting, l))}</p>` : ""}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 16px;font-size:14px;">${s.facts.map((f) => `<tr><td style="${cell}width:42%;color:#555;padding-right:12px;">${esc(say(f.label, l))}</td><td style="${cell}font-weight:600;">${esc(say(f.value, l))}</td></tr>`).join("")}</table>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 16px;font-size:14px;">${s.lines.map((x) => `<tr><td style="${cell}padding-right:12px;">${esc(say(x.label, l))}${say(x.detail, l) ? `<br><span style="color:#555;font-size:12px;">${esc(say(x.detail, l))}</span>` : ""}</td><td align="right" style="${cell}white-space:nowrap;">${esc(money(x.amount, l))}</td></tr>`).join("")}${s.sums.map((x) => `<tr><td style="padding:6px 12px 0 0;${x.strong ? "font-weight:700;font-size:16px;" : ""}">${esc(say(x.label, l))}</td><td align="right" style="padding:6px 0 0;white-space:nowrap;${x.strong ? "font-weight:700;font-size:16px;" : ""}">${esc(money(x.amount, l))}</td></tr>`).join("")}</table>
${s.notes.map((n) => `<p style="margin:0 0 16px;color:#555;">${esc(say(n, l))}</p>`).join("")}
${s.blocks.map((b) => `<h2 style="margin:0 0 6px;font-size:15px;">${esc(say(b.title, l))}</h2><ul style="margin:0 0 16px;padding-left:20px;">${b.items.map((i) => `<li style="margin:0 0 4px;">${esc(say(i, l))}</li>`).join("")}</ul>`).join("")}
${s.closing ? `<p style="margin:0 0 16px;">${para(say(s.closing, l))}</p>` : ""}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;background:#f4f6f6;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f6;"><tr><td align="center" style="padding:16px 8px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#fff;border:1px solid #e5e5e5;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1c1c1c;">
${images.cover ? `<tr><td><img src="${esc(images.cover)}" alt="${esc(s.property.name)}" width="600" style="display:block;width:100%;height:auto;"></td></tr>` : ""}
<tr><td style="padding:20px 24px 0;">${images.logo ? `<img src="${esc(images.logo)}" alt="" height="48" style="display:block;height:48px;width:auto;margin:0 0 10px;">` : ""}<p style="margin:0 0 16px;font-weight:700;">${esc(s.property.name)}</p></td></tr>
${s.langs.map((l, i) => `<tr><td lang="${l}" style="padding:${i ? "20px" : "0"} 24px 4px;${i ? "border-top:1px solid #e5e5e5;" : ""}">${part(l)}</td></tr>`).join("")}
<tr><td style="padding:14px 24px;border-top:1px solid #e5e5e5;color:#555;font-size:12px;">${[s.property.name, s.property.address, s.property.phone].filter(Boolean).map(esc).join("<br>")}</td></tr>
</table></td></tr></table></body></html>`;
}

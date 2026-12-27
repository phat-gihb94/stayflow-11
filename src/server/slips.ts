import { z } from "zod";
import { countryName, countryNameEn } from "@/lib/countries";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { readStored, removeStored, withPhotos } from "@/lib/files";
import { ID_LABEL } from "@/lib/labels";
import { formatReading } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { buildSlip, PRIVACY_TOKENS, slipHtml, slipText, say, unknownTokens, type Slip, type SlipKind, type SlipTemplate } from "@/lib/slip";
import { LIVE_RENEWALS, monthOf, rentAt } from "@/lib/rent";
import { parse, STALE, zId, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import { signedExtra } from "./invoices";
import { isEmail, mailState, sendMail } from "./mail";
import { getMoney } from "./money";
import { getSettingRow } from "./settings";

export type BrandImage = "cover" | "logo";
/** Tên file đổi mỗi lần thay ảnh nên trình duyệt không giữ ảnh cũ. */
const imageUrl = (kind: BrandImage, path: string | null) => path && `/api/thuong-hieu/${kind}?v=${path.slice(-12, -4)}`;

type Row = Awaited<ReturnType<typeof getSettingRow>>;
const templateOf = (s: Row): SlipTemplate => ({
  titleVi: s.confirmTitleVi,
  titleEn: s.confirmTitleEn,
  greetingVi: s.confirmGreetingVi,
  greetingEn: s.confirmGreetingEn,
  closingVi: s.confirmClosingVi,
  closingEn: s.confirmClosingEn,
  cancelPolicyVi: s.cancelPolicyVi,
  cancelPolicyEn: s.cancelPolicyEn,
  houseRulesVi: s.houseRulesVi,
  houseRulesEn: s.houseRulesEn,
  privacyVi: s.privacyNoticeVi,
  privacyEn: s.privacyNoticeEn,
});

// ───────────── Mẫu phiếu ─────────────

const plain = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).transform((v) => v.replace(/\r\n/g, "\n"));
const withTokens = (max: number, known?: readonly string[]) =>
  plain(max).superRefine((v, ctx) => {
    const wrong = unknownTokens(v, known);
    if (wrong.length) ctx.addIssue({ code: "custom", message: `App không có mục {${wrong[0]}}. ${known ? `Ô này dùng được: ${known.map((t) => `{${t}}`).join(", ")}.` : "Hãy dùng các nút chèn bên trên."}` });
  });
const templateSchema = z.object({
  confirmTitleVi: withTokens(100),
  confirmTitleEn: withTokens(100),
  confirmGreetingVi: withTokens(1500),
  confirmGreetingEn: withTokens(1500),
  confirmClosingVi: withTokens(1500),
  confirmClosingEn: withTokens(1500),
  cancelPolicyVi: plain(2000),
  cancelPolicyEn: plain(2000),
  houseRulesVi: plain(3000),
  houseRulesEn: plain(3000),
  privacyNoticeVi: withTokens(3000, PRIVACY_TOKENS),
  privacyNoticeEn: withTokens(3000, PRIVACY_TOKENS),
});

export async function getSlipSettings(actor: Actor) {
  assertCan(actor, "settings");
  const s = await getSettingRow();
  return { version: s.version, template: templateOf(s), property: { name: s.propertyName, address: s.propertyAddress, phone: s.contactPhone }, checkInTime: s.checkInTime, checkOutTime: s.checkOutTime, images: { cover: imageUrl("cover", s.coverPath), logo: imageUrl("logo", s.logoPath) } };
}

export async function saveSlipSettings(actor: Actor, raw: unknown) {
  assertCan(actor, "settings");
  const { version } = parse(z.object({ version: zVersion }), raw);
  const data = parse(templateSchema, raw);
  await db.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { id: 1 } });
    const { count } = await tx.setting.updateMany({ where: { id: 1, version }, data: { ...data, version: { increment: 1 } } });
    if (count === 0) throw new AppError(STALE);
    await audit(tx, actor, { action: "UPDATE", entity: "Setting", entityId: 1, summary: "Sửa mẫu phiếu xác nhận", before, after: data });
  });
}

const FIELD = { cover: "coverPath", logo: "logoPath" } as const;
const NAME = { cover: "ảnh bìa", logo: "logo" } as const;

export async function saveBrandImage(actor: Actor, kind: BrandImage, data: Buffer | undefined) {
  assertCan(actor, "settings");
  if (!data) throw new AppError("Hãy chọn ảnh.", { image: "Chưa chọn ảnh." });
  await withPhotos("brand", { image: data }, async ({ image }) => {
    const old = await db.$transaction(async (tx) => {
      const before = await tx.setting.findUniqueOrThrow({ where: { id: 1 } });
      await tx.setting.update({ where: { id: 1 }, data: { [FIELD[kind]]: image } });
      await audit(tx, actor, { action: "PHOTO", entity: "Setting", entityId: 1, summary: `Đổi ${NAME[kind]} của phiếu xác nhận` });
      return before[FIELD[kind]];
    });
    removeStored(old);
  });
}

export async function removeBrandImage(actor: Actor, kind: BrandImage) {
  assertCan(actor, "settings");
  const old = await db.$transaction(async (tx) => {
    const before = await tx.setting.findUniqueOrThrow({ where: { id: 1 } });
    if (!before[FIELD[kind]]) throw new AppError("Không còn ảnh để xóa.");
    await tx.setting.update({ where: { id: 1 }, data: { [FIELD[kind]]: null } });
    await audit(tx, actor, { action: "DELETE_PHOTO", entity: "Setting", entityId: 1, summary: `Xóa ${NAME[kind]} của phiếu xác nhận` });
    return before[FIELD[kind]];
  });
  removeStored(old);
}

export async function readBrandImage(actor: Actor, kind: BrandImage) {
  assertCan(actor, "operate");
  const file = (await getSettingRow())[FIELD[kind]];
  return file ? readStored(file) : null;
}

// ───────────── Phiếu của một booking ─────────────

export type SlipPage = {
  bookingId: number;
  slip: Slip;
  images: { cover: string | null; logo: string | null };
  /** Phần chưa soạn trong Cấu hình nên không in. */
  missing: string[];
  guest: { id: number; name: string; email: string };
  sent: { at: Date; to: string; by: string } | null;
  mail: Awaited<ReturnType<typeof mailState>>;
};

export async function getSlip(actor: Actor, bookingId: number, kind: SlipKind): Promise<SlipPage | null> {
  assertCan(actor, "operate");
  assertCan(actor, "sensitive");
  if (!Number.isInteger(bookingId)) return null;
  const [b, money, s, mail] = await Promise.all([
    db.booking.findUnique({
      where: { id: bookingId },
      include: {
        room: { select: { roomNumber: true, roomType: true } },
        primaryGuest: true,
        guests: { orderBy: { id: "asc" }, include: { guest: { select: { id: true, fullName: true } } } },
        nights: { orderBy: { date: "asc" } },
        readings: { where: { kind: "MOVE_IN" }, orderBy: { id: "asc" }, take: 1 },
        renewals: LIVE_RENEWALS,
      },
    }),
    getMoney(actor, bookingId),
    getSettingRow(),
    mailState(actor),
  ]);
  if (!b || !money) return null;
  if (b.status === "CANCELLED" || b.status === "NO_SHOW") throw new AppError("Booking đã hủy nên không có phiếu này.");
  const g = b.primaryGuest;
  const reading = b.readings[0];
  const slip = buildSlip({
    kind,
    foreign: g.nationality !== "VN",
    template: templateOf(s),
    property: { name: s.propertyName, address: s.propertyAddress, phone: s.contactPhone },
    code: b.code,
    guest: { name: g.fullName, phone: g.phone, email: g.email, nationality: { vi: countryName(g.nationality), en: countryNameEn(g.nationality) }, idLabel: ID_LABEL[g.idType], idNumber: g.idNumber },
    others: b.guests.filter((x) => x.guest.id !== g.id && (!x.leftAt || b.status === "CHECKED_OUT")).map((x) => x.guest.fullName),
    room: { number: b.room.roomNumber, type: b.room.roomType },
    from: b.checkInDate,
    to: b.checkOutDate,
    checkInTime: s.checkInTime,
    checkOutTime: s.checkOutTime,
    actualCheckInAt: b.actualCheckInAt,
    long:
      b.type === "LONG_TERM"
        ? {
            monthlyPrice: rentAt(b, monthOf(b.checkInDate)),
            deposit: b.depositRequired,
            depositHeld: money.held,
            fees: money.fees,
            readings: reading && reading.electric !== null && reading.water !== null ? { electric: formatReading(reading.electric), water: formatReading(reading.water) } : null,
            billed: { total: money.total, paid: money.paid, due: money.due },
          }
        : null,
    nights: b.nights,
    extras: money.extraList.map((e) => ({ description: e.description, descriptionEn: e.descriptionEn, amount: signedExtra(e) })),
    total: money.total,
    paid: money.paid,
    due: money.due,
    keepMonths: s.idPhotoRetentionMonths,
    exportedAt: new Date(),
    exportedBy: actor.fullName,
  });
  return {
    bookingId: b.id,
    slip,
    images: { cover: kind === "confirm" ? imageUrl("cover", s.coverPath) : null, logo: imageUrl("logo", s.logoPath) },
    missing: [!s.cancelPolicyVi && !s.cancelPolicyEn && "chính sách hủy", !s.houseRulesVi && !s.houseRulesEn && "nội quy", !s.propertyAddress && "địa chỉ cơ sở", !s.contactPhone && "số điện thoại liên hệ"].filter((x) => x !== false),
    guest: { id: g.id, name: g.fullName, email: g.email },
    sent: b.confirmSentAt && { at: b.confirmSentAt, to: b.confirmSentTo, by: b.confirmSentBy },
    mail,
  };
}

export const confirmSubject = (s: Slip) => `${s.langs.map((l) => say(s.title, l)).join(" / ")} ${s.code} - ${s.property.name}`;

const markSent = async (actor: Actor, bookingId: number, code: string, to: string) =>
  db.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: bookingId }, data: { confirmSentAt: new Date(), confirmSentTo: to, confirmSentBy: actor.fullName } });
    await audit(tx, actor, { action: "EMAIL", entity: "Booking", entityId: bookingId, summary: to ? `Gửi thư xác nhận ${code} tới ${to}` : `Đánh dấu đã gửi xác nhận ${code}` });
  });

/** Chỉ chạy khi có người bấm Gửi. Gửi hỏng thì báo lý do và không ghi là đã gửi. */
export async function sendConfirmation(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { bookingId, to } = parse(z.object({ bookingId: zId, to: z.string().trim().refine(isEmail, "Địa chỉ email không đúng.") }), raw);
  const page = await getSlip(actor, bookingId, "confirm");
  if (!page) throw new AppError("Không tìm thấy booking.");
  // Địa chỉ trên màn hình phải đúng với hồ sơ lúc bấm, phòng khi người khác vừa sửa.
  if (page.guest.email.trim() !== to) throw new AppError("Email của khách vừa thay đổi. Hãy tải lại trang rồi gửi.");
  const [cover, logo] = await Promise.all([readBrandImage(actor, "cover"), readBrandImage(actor, "logo")]);
  await sendMail({
    to,
    subject: confirmSubject(page.slip),
    text: slipText(page.slip),
    html: slipHtml(page.slip, { cover: cover ? "cid:cover" : undefined, logo: logo ? "cid:logo" : undefined }),
    attachments: [...(cover ? [{ filename: "cover.jpg", content: cover, cid: "cover" }] : []), ...(logo ? [{ filename: "logo.jpg", content: logo, cid: "logo" }] : [])],
  });
  await markSent(actor, bookingId, page.slip.code, to);
}

export async function markConfirmationSent(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { bookingId } = parse(z.object({ bookingId: zId }), raw);
  const b = await db.booking.findUnique({ where: { id: bookingId }, select: { code: true } });
  if (!b) throw new AppError("Không tìm thấy booking.");
  await markSent(actor, bookingId, b.code, "");
}

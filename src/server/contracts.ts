import { z } from "zod";
import { buildContract, type Contract } from "@/lib/contract";
import { bothNames, countryName, countryNameEn } from "@/lib/countries";
import { isDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { contractDocx } from "@/lib/docx";
import { AppError } from "@/lib/errors";
import { ID_LABEL } from "@/lib/labels";
import { assertCan, type Actor } from "@/lib/permissions";
import { LIVE_RENEWALS } from "@/lib/rent";
import type { Guest } from "@/generated/prisma/client";
import { audit } from "./audit";
import { bankOf, getSettingRow, tiersOf } from "./settings";

/** Chọn khi soạn, không lưu lại. Giá trị sai trên thanh địa chỉ thì dùng mặc định. */
const optionsSchema = z.object({
  signDate: z.string().refine(isDay).catch(() => today()),
  /** Điều 172 Luật Nhà ở 2023: báo trước ít nhất 30 ngày. */
  noticeDays: z.coerce.number().int().min(30).max(90).catch(30),
  refundDays: z.coerce.number().int().min(1).max(30).catch(7),
});
export type ContractOptions = z.output<typeof optionsSchema>;

export type ContractDraft = { bookingId: number; code: string; options: ContractOptions; contract: Contract; missing: Missing };

type Settings = Awaited<ReturnType<typeof getSettingRow>>;

export const personOf = (g: Guest) => ({
  fullName: g.fullName,
  dateOfBirth: g.dateOfBirth,
  nationality: { vi: countryName(g.nationality), en: countryNameEn(g.nationality) },
  idLabel: ID_LABEL[g.idType],
  idNumber: g.idNumber,
  idIssueDate: g.idIssueDate,
  idIssuePlace: bothNames(g.idIssuePlace),
  idExpiry: g.idExpiry,
  address: g.permanentAddress,
  phone: g.phone,
  email: g.email,
});
export const ownerOf = (s: Settings) => ({ name: s.ownerName, idNumber: s.ownerIdNumber, idIssueDate: s.ownerIdIssueDate, idIssuePlace: s.ownerIdIssuePlace, address: s.ownerAddress, phone: s.contactPhone, property: s.propertyName, propertyAddress: s.propertyAddress });

export type Missing = { text: string; href: string }[];
/** Các ô còn trống sẽ in thành dòng chấm. `others` chỉ in tên, quốc tịch và số giấy tờ. */
export function missingParts(s: Settings, tenant: Guest, others: Guest[], prices: boolean): Missing {
  const settings = [
    [!s.ownerName, "họ tên chủ cơ sở"],
    [!s.ownerIdNumber, "số CCCD của chủ cơ sở"],
    [!s.ownerIdIssueDate, "ngày cấp CCCD của chủ cơ sở"],
    [!s.ownerIdIssuePlace, "nơi cấp CCCD của chủ cơ sở"],
    [!s.ownerAddress, "địa chỉ của chủ cơ sở"],
    [!s.contactPhone, "số điện thoại liên hệ"],
    [!s.propertyAddress, "địa chỉ cơ sở"],
    [prices && s.electricUnitPrice === null, "giá điện"],
    [prices && s.waterUnitPrice === null, "giá nước"],
  ].filter(([empty]) => empty);
  return [
    ...(settings.length ? [{ text: `Cấu hình chưa có ${settings.map(([, name]) => name).join(", ")}`, href: "/cau-hinh" }] : []),
    ...[tenant, ...others].flatMap((g) => {
      const full = g === tenant && [!g.dateOfBirth && "ngày sinh", !g.idIssueDate && "ngày cấp", !g.idIssuePlace && "nơi cấp", !g.permanentAddress && "địa chỉ thường trú"];
      const lacks = [!g.idNumber && "số giấy tờ", ...(full || [])].filter(Boolean);
      const photo = lacks.length > 0 && (g.idFrontPath || g.idBackPath) ? ". Đã có ảnh giấy tờ, mở hồ sơ rồi bấm Đọc lại từ ảnh để điền nhanh" : "";
      return lacks.length ? [{ text: `${g.fullName} chưa có ${lacks.join(", ")}${photo}`, href: `/khach/${g.id}` }] : [];
    }),
  ];
}

/** Bản nháp hợp đồng thuê của booking dài hạn, điền sẵn từ dữ liệu đang có. */
export async function draftContract(actor: Actor, bookingId: number, raw: unknown = {}): Promise<ContractDraft | null> {
  assertCan(actor, "operate");
  assertCan(actor, "sensitive");
  if (!Number.isInteger(bookingId)) return null;
  const [b, s] = await Promise.all([
    db.booking.findUnique({
      where: { id: bookingId },
      include: { room: true, primaryGuest: true, guests: { where: { leftAt: null }, orderBy: { id: "asc" }, include: { guest: true } }, fees: { where: { isActive: true }, orderBy: { id: "asc" } }, renewals: LIVE_RENEWALS },
    }),
    getSettingRow(),
  ]);
  if (!b) return null;
  if (b.type !== "LONG_TERM") throw new AppError("Chỉ soạn hợp đồng cho booking dài hạn.");
  if (b.status === "CANCELLED" || b.status === "NO_SHOW") throw new AppError("Booking đã hủy nên không soạn hợp đồng.");
  const options = parseOptions(raw);
  const others = b.guests.map((x) => x.guest).filter((g) => g.id !== b.primaryGuestId);
  // Đã gia hạn thì hợp đồng gốc vẫn in theo thỏa thuận ban đầu; phần thay đổi nằm trong phụ lục.
  const original = b.renewals.at(0);
  const contract = buildContract({
    code: b.code,
    ...options,
    owner: ownerOf(s),
    tenant: personOf(b.primaryGuest),
    others: others.map(personOf),
    room: { number: b.room.roomNumber, floor: b.room.floor, type: b.room.roomType, maxGuests: b.room.maxGuests },
    from: b.checkInDate,
    to: original?.oldCheckOut ?? b.checkOutDate,
    checkInTime: s.checkInTime,
    checkOutTime: s.checkOutTime,
    monthlyPrice: original?.oldPrice ?? b.monthlyPrice ?? 0,
    deposit: original?.oldDeposit ?? b.depositRequired,
    tiers: tiersOf(s),
    electricUnitPrice: s.electricUnitPrice,
    waterUnitPrice: s.waterUnitPrice,
    fees: b.fees,
    bank: bankOf(s),
    terms: { vi: s.contractTermsVi, en: s.contractTermsEn },
  });
  const missing = missingParts(s, b.primaryGuest, others, true);
  return { bookingId: b.id, code: b.code, options, contract, missing };
}

export const parseOptions = (raw: unknown): ContractOptions => optionsSchema.parse(raw ?? {});

export async function exportContract(actor: Actor, bookingId: number, raw: unknown) {
  const draft = await draftContract(actor, bookingId, raw);
  if (!draft) return null;
  await audit(db, actor, { action: "EXPORT", entity: "Booking", entityId: bookingId, summary: `Tải bản soạn hợp đồng của ${draft.code}` });
  return { body: contractDocx(draft.contract), code: draft.code };
}

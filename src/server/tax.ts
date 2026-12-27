import { z } from "zod";
import { addDays, isDay, startOfDay, toDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { assertCan, type Actor } from "@/lib/permissions";
import { formatMonth, monthOf, monthsOfStay, monthStart } from "@/lib/rent";
import {
  applyInput,
  BUCKETS,
  buildSectionA,
  businessOf,
  defaultTaxPeriod,
  EMPTY_INPUT,
  EMPTY_PROFILE,
  estimateTax,
  isTaxCode,
  isTaxPeriod,
  LONG_TERM_AS,
  noAmounts,
  periodsFor,
  quartersDue,
  sumAmounts,
  taxRange,
  type Amounts,
  type LongTermAs,
  type TaxInput,
  type TaxPeriod,
  type TaxProfile,
} from "@/lib/tax";
import { taxXml } from "@/lib/tax-xml";
import { formatVnd } from "@/lib/money";
import { parse, STALE, zMoney, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import { netPaid, signedExtra } from "./invoices";
import { getSettingRow } from "./settings";

type Range = { from: string; to: string };
type SettingRow = Awaited<ReturnType<typeof getSettingRow>>;

export const profileOf = (row: { taxProfile: string }): TaxProfile => ({ ...EMPTY_PROFILE, ...JSON.parse(row.taxProfile) });
const inputOf = (row: { data: string } | null | undefined): TaxInput => ({ ...EMPTY_INPUT, ...(row && JSON.parse(row.data)) });

// ───────────── Doanh thu theo quy định thuế ─────────────

const PLATFORMS = new Set(["AIRBNB", "BOOKING", "AGODA"]);
/** Đồ uống bán lẻ là bán hàng hóa, thuế suất khác với dịch vụ. */
const GOODS_UNITS = new Set(["CAN", "BOTTLE"]);
const isGoods = (e: { service: { unit: string } | null }) => !!e.service && GOODS_UNITS.has(e.service.unit);

export type TaxRow = { date: string; type: "SHORT_TERM" | "LONG_TERM"; code: string; roomNumber: string; guestName: string; what: string; ref: string; amounts: Amounts; total: number; utilities: number };

/**
 * Doanh thu tính thuế (Điều 5 Nghị định 68/2026/NĐ-CP): ghi khi làm xong dịch vụ, không phụ thuộc đã thu tiền hay chưa.
 * - Ngắn hạn: ngày khách trả phòng, gồm tiền phòng, phụ thu, dịch vụ, bồi thường, đã trừ giảm giá.
 * - Dài hạn: tiền của từng tháng theo phiếu đã lập.
 * - Booking hủy hoặc khách không đến: tiền giữ lại, tính vào ngày hủy. Tiền cọc chỉ tính khi giữ lại.
 */
export async function taxRows({ from, to }: Range, longTermAs: LongTermAs): Promise<TaxRow[]> {
  const who = { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } as const;
  const sold = { include: { service: { select: { unit: true } } } } as const;
  const [stays, closed, invoices, kept] = await Promise.all([
    db.booking.findMany({
      where: { type: "SHORT_TERM", status: "CHECKED_OUT", OR: [{ actualCheckOutAt: { gte: startOfDay(from), lt: startOfDay(to) } }, { actualCheckOutAt: null, checkOutDate: { gte: from, lt: to } }] },
      include: { ...who, nights: true, extras: sold, payments: true },
    }),
    db.bookingChange.findMany({
      where: { type: { in: ["CANCEL", "NO_SHOW"] }, effectiveDate: { gte: from, lt: to }, booking: { status: { in: ["CANCELLED", "NO_SHOW"] } } },
      include: { booking: { include: { ...who, payments: true } } },
    }),
    db.invoice.findMany({
      where: { status: { not: "VOID" }, OR: [{ month: { gte: monthOf(from), lt: monthOf(to) } }, { month: null, periodEnd: { gt: from, lte: to } }, { items: { some: { month: { gte: monthOf(from), lt: monthOf(to) } } } }] },
      include: { items: true, extras: sold, booking: { include: who } },
    }),
    db.depositEntry.findMany({ where: { voidedAt: null, type: "FORFEITED", date: { gte: from, lt: to } }, include: { booking: { include: who } } }),
  ]);

  const rows: TaxRow[] = [];
  const longBucket = longTermAs === "LODGING" ? "lodging" : "rental";
  const push = (b: { type: TaxRow["type"]; code: string; room: { roomNumber: string }; primaryGuest: { fullName: string } }, date: string, what: string, ref: string, part: Partial<Amounts>, utilities = 0) => {
    const amounts = { ...noAmounts(), ...part };
    const total = businessOf(amounts) + amounts.rental;
    if (total !== 0) rows.push({ date, type: b.type, code: b.code, roomNumber: b.room.roomNumber, guestName: b.primaryGuest.fullName, what, ref, amounts, total, utilities });
  };
  /** Chia tiền phòng ngắn hạn: phần sàn thu hộ, phần khách của sàn trả tại chỗ, còn lại là bán trực tiếp. */
  const split = (b: { source: string; payments: (Parameters<typeof netPaid>[0][number] & { method: string })[] }, amount: number, goods = 0): Partial<Amounts> => {
    const base = amount - goods;
    const platformPaid = Math.max(0, Math.min(base, netPaid(b.payments.filter((p) => p.method === "OTA"))));
    return { goods, platformPaid, [PLATFORMS.has(b.source) ? "platformSelf" : "lodging"]: base - platformPaid };
  };

  for (const b of stays) {
    const goods = b.extras.filter(isGoods).reduce((s, e) => s + signedExtra(e), 0);
    const total = b.nights.reduce((s, n) => s + n.price, 0) + b.extras.reduce((s, e) => s + signedExtra(e), 0);
    push(b, b.actualCheckOutAt ? toDay(b.actualCheckOutAt) : b.checkOutDate, "Tiền phòng và dịch vụ", b.code, split(b, total, Math.min(goods, total)));
  }
  const seen = new Set<number>();
  for (const { booking: b, effectiveDate } of closed) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    const amount = netPaid(b.payments);
    push(b, effectiveDate, "Tiền giữ lại khi hủy phòng", b.code, b.type === "LONG_TERM" ? { [longBucket]: amount } : split(b, amount));
  }
  for (const inv of invoices) {
    const own = inv.month ?? monthOf(addDays(inv.periodEnd, -1));
    const extras = inv.extras.filter((e) => e.service);
    const goods = extras.filter(isGoods).reduce((s, e) => s + e.amount, 0);
    const services = extras.reduce((s, e) => s + e.amount, 0) - goods;
    const months = new Map<string, { sum: number; utilities: number }>();
    for (const i of inv.items) {
      const m = months.get(i.month ?? own) ?? { sum: 0, utilities: 0 };
      months.set(i.month ?? own, { sum: m.sum + i.amount, utilities: m.utilities + (i.type === "ELECTRIC" || i.type === "WATER" ? i.amount : 0) });
    }
    for (const [month, { sum, utilities }] of months) {
      if (monthStart(month) < monthStart(monthOf(from)) || monthStart(month) >= to) continue;
      const mine = month === own;
      const date = monthOf(inv.booking.checkInDate) === month ? inv.booking.checkInDate : monthStart(month);
      // Đồ uống và dịch vụ gọi thêm không phải tiền cho thuê nhà.
      const part = { goods: mine ? goods : 0, lodging: mine ? services : 0 };
      const rest = sum - part.goods - part.lodging;
      push(inv.booking, date, `Tiền thuê tháng ${formatMonth(month)}`, inv.number, longBucket === "lodging" ? { ...part, lodging: part.lodging + rest } : { ...part, rental: rest }, utilities);
    }
  }
  for (const d of kept) push(d.booking, d.date, "Tiền cọc giữ lại", d.booking.code, { [longBucket]: d.amount });
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code));
}

/** Các khoản có thể còn thiếu trong kỳ: khách chưa làm thủ tục trả phòng, tháng thuê chưa lập phiếu. */
async function missingItems({ from, to }: Range, day: string) {
  const end = [to, addDays(day, 1)].sort()[0];
  const who = { room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } as const;
  const [late, long] = await Promise.all([
    db.booking.findMany({ where: { type: "SHORT_TERM", status: { in: ["CONFIRMED", "CHECKED_IN"] }, checkOutDate: { gte: from, lt: end } }, include: who, orderBy: { checkOutDate: "asc" } }),
    db.booking.findMany({
      where: { type: "LONG_TERM", status: { in: ["CHECKED_IN", "CHECKED_OUT"] }, checkInDate: { lt: end }, checkOutDate: { gt: from } },
      include: { ...who, invoices: { where: { status: { not: "VOID" } }, include: { items: { where: { type: "ROOM" } } } } },
      orderBy: { room: { roomNumber: "asc" } },
    }),
  ]);
  const label = (b: (typeof late)[number]) => `${b.room.roomNumber}, ${b.primaryGuest.fullName}`;
  return [
    ...late.map((b) => ({ bookingId: b.id, text: `${label(b)}: đã tới ngày trả phòng nhưng chưa bấm Trả phòng` })),
    ...long.flatMap((b) => {
      const billed = new Set(b.invoices.flatMap((i) => i.items.map((x) => x.month)));
      const gaps = monthsOfStay(b.checkInDate, b.checkOutDate).filter((m) => monthStart(m) >= monthStart(monthOf(from)) && monthStart(m) < end && !billed.has(m));
      return gaps.length ? [{ bookingId: b.id, text: `${label(b)}: chưa lập phiếu tháng ${gaps.map(formatMonth).join(", ")}` }] : [];
    }),
  ];
}

// ───────────── Trang tờ khai ─────────────

/** Tên và địa chỉ để trống thì lấy ở phần Bên cho thuê và Cơ sở. */
const filled = (s: SettingRow): TaxProfile => {
  const p = profileOf(s);
  return { ...p, taxName: p.taxName || s.ownerName, taxAddress: p.taxAddress || s.propertyAddress, placeName: p.placeName || s.propertyName };
};
const REQUIRED: [keyof TaxProfile, string][] = [
  ["taxName", "tên người nộp thuế"],
  ["taxAddress", "địa chỉ"],
  ["wardName", "tên phường, xã"],
  ["wardCode", "mã phường, xã"],
  ["provinceName", "tên tỉnh, thành phố"],
  ["provinceCode", "mã tỉnh, thành phố"],
  ["officeName", "tên cơ quan thuế"],
  ["officeCode", "mã cơ quan thuế"],
  ["placeCode", "mã địa điểm kinh doanh"],
];

export async function getTaxForm(actor: Actor, wanted: { year?: number; period?: TaxPeriod } = {}, day = today()) {
  assertCan(actor, "operate");
  const s = await getSettingRow();
  const profile = profileOf(s);
  const fallback = defaultTaxPeriod(day, profile.startDate);
  const year = wanted.year ?? fallback.year;
  const fits = periodsFor(year, profile.startDate);
  const period = wanted.period ?? (year === fallback.year ? fallback.period : fits.at(-1)!);
  const range = taxRange(year, period);
  const yearRange = taxRange(year, "Y");
  const [rows, forms, missing, costs] = await Promise.all([
    taxRows(yearRange, profile.longTermAs),
    db.taxForm.findMany({ where: { year } }),
    missingItems(range, day),
    db.expense.aggregate({ where: { date: { gte: yearRange.from, lt: yearRange.to }, category: { not: "TAX" } }, _sum: { amount: true } }),
  ]);
  const inRange = (r: Range) => rows.filter((x) => x.date >= r.from && x.date < r.to);
  const own = inRange(range);
  const app = sumAmounts(own.map((r) => r.amounts));
  const row = forms.find((f) => f.period === period);
  const input = inputOf(row);
  const amounts = applyInput(app, input);
  // Cả năm = tờ này cộng phần còn lại của năm, có tính các số đã sửa tay ở tờ kia.
  const other: TaxPeriod | null = period === "H1" ? "H2" : period === "H2" ? "H1" : null;
  const rest = other ? applyInput(sumAmounts(inRange(taxRange(year, other)).map((r) => r.amounts)), inputOf(forms.find((f) => f.period === other))) : noAmounts();
  const whole = sumAmounts([amounts, rest]);
  const estimate = estimateTax({ year, threshold: s.taxThreshold, amounts: whole, cost: costs._sum.amount ?? 0 });
  const quarters = quartersDue(year, s.taxThreshold, [0, 1, 2, 3].map((q) => rows.filter((r) => Math.floor((Number(r.date.slice(5, 7)) - 1) / 3) === q).reduce((sum, r) => sum + businessOf(r.amounts), 0)));

  const p = filled(s);
  const withRental = p.longTermAs === "IN_FORM";
  const absent = [...(isTaxCode(s.taxCode) ? [] : ["mã số thuế"]), ...REQUIRED.filter(([k]) => !p[k]).map(([, label]) => label)];
  const blocked = estimate.over
    ? "Doanh thu kinh doanh cả năm đã vượt ngưỡng nên không dùng mẫu này nữa."
    : year < 2026
      ? "Mẫu này chỉ dùng từ kỳ 2026."
      : null;
  const xmlBlocked =
    blocked ??
    (absent.length
      ? `Còn thiếu ${absent.join(", ")}.`
      : withRental && amounts.rental > 0
        ? "File XML chưa ghi được mục II, cho thuê bất động sản. Hãy nhập tay tờ này trên cổng thuế, dùng bản xem trước để chép số."
        : null);
  return {
    year,
    period,
    fits,
    range,
    ended: day >= range.to,
    day,
    threshold: s.taxThreshold,
    settingVersion: s.version,
    taxCode: s.taxCode,
    profile,
    shown: p,
    app,
    input,
    version: row?.version ?? 0,
    amounts,
    rest: other && businessOf(rest) + rest.rental > 0 ? { period: other, amounts: rest } : null,
    utilities: own.reduce((sum, r) => sum + r.utilities, 0),
    rows: own,
    missing,
    estimate,
    quarters,
    sectionA: buildSectionA(amounts, input.withheldVat, input.withheldPit, withRental),
    absent,
    blocked,
    xmlBlocked,
  };
}
export type TaxFormView = Awaited<ReturnType<typeof getTaxForm>>;

export async function exportTaxXml(actor: Actor, year: number, period: TaxPeriod, day = today()) {
  assertCan(actor, "operate");
  const f = await getTaxForm(actor, { year, period }, day);
  if (f.xmlBlocked) throw new AppError(f.xmlBlocked);
  await audit(db, actor, { action: "EXPORT", entity: "TaxForm", summary: `Tải tờ khai thuế 01/TKN-CNKD ${f.range.label}: doanh thu ${formatVnd(businessOf(f.amounts))}` });
  return taxXml({ year, period, amend: f.input.amend, day, taxCode: f.taxCode, profile: f.shown, a: f.sectionA });
}

// ───────────── Lưu ─────────────

const code = (pattern: RegExp, message: string) => zText(20).refine((v) => v === "" || pattern.test(v), message);
const profileSchema = z.object({
  taxCode: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .refine((v) => v === "" || isTaxCode(v), "Gồm 10, 12 hoặc 13 chữ số."),
  taxName: zText(150),
  taxAddress: zText(300),
  wardCode: code(/^\d{5,10}$/, "Chỉ gồm chữ số."),
  wardName: zText(100),
  provinceCode: code(/^\d{2,4}$/, "Chỉ gồm chữ số."),
  provinceName: zText(100),
  officeCode: code(/^\d{5}$/, "Gồm 5 chữ số."),
  officeName: zText(150),
  placeCode: code(/^\d{5}$/, "Gồm 5 chữ số, VD: 00001."),
  placeName: zText(150),
  startDate: z.string().refine((v) => v === "" || isDay(v), "Ngày không hợp lệ."),
  longTermAs: z.enum(Object.keys(LONG_TERM_AS) as [LongTermAs, ...LongTermAs[]], "Hãy chọn một cách."),
});

export async function saveTaxProfile(actor: Actor, raw: unknown) {
  assertCan(actor, "settings");
  const { version } = parse(z.object({ version: zVersion }), raw);
  const { taxCode, ...profile } = parse(profileSchema, raw);
  await db.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { id: 1 }, select: { taxCode: true, taxProfile: true } });
    const { count } = await tx.setting.updateMany({ where: { id: 1, version }, data: { taxCode, taxProfile: JSON.stringify(profile), version: { increment: 1 } } });
    if (count === 0) throw new AppError(STALE);
    await audit(tx, actor, { action: "UPDATE", entity: "Setting", entityId: 1, summary: "Sửa thông tin khai thuế", before, after: { taxCode, ...profile } });
  });
}

const blankable = z.preprocess((v) => (v === "" || v == null ? null : v), zMoney.nullable());
const orZero = blankable.transform((v) => v ?? 0);
const inputSchema = z.object({
  year: z.coerce.number().int().min(2026).max(2099),
  period: z.string().refine(isTaxPeriod, "Hãy chọn kỳ."),
  version: zVersion,
  ...(Object.fromEntries(BUCKETS.map((b) => [b, blankable])) as Record<(typeof BUCKETS)[number], typeof blankable>),
  withheldVat: orZero,
  withheldPit: orZero,
  amend: z.preprocess((v) => (v === "" || v == null ? 0 : v), z.coerce.number("Nhập số nguyên.").int("Nhập số nguyên.").min(0, "Từ 0.").max(99, "Tối đa 99.")),
  note: zText(500),
});

export async function saveTaxForm(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { year, period, version, ...input } = parse(inputSchema, raw);
  const key = { year_period: { year, period } };
  if (BUCKETS.some((b) => input[b] !== null) && !input.note) throw new AppError("Đã sửa số app tính thì cần ghi lý do để sau này đối chiếu.", { note: "Hãy ghi lý do." });
  await db.$transaction(async (tx) => {
    const before = await tx.taxForm.findUnique({ where: key });
    if ((before?.version ?? 0) !== version) throw new AppError(STALE);
    const data = JSON.stringify(input);
    await tx.taxForm.upsert({ where: key, create: { year, period, data }, update: { data, version: { increment: 1 } } });
    await audit(tx, actor, { action: "UPDATE", entity: "TaxForm", summary: `Sửa số liệu tờ khai thuế ${taxRange(year, period as TaxPeriod).label}`, before: before && JSON.parse(before.data), after: input });
  });
}


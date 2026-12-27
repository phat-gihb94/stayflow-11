import { addDays, daysBetween, formatDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { BOOKING_TYPE, DEPOSIT_ENTRY, EXPENSE_CATEGORY, PAYMENT_METHOD } from "@/lib/labels";
import { formatReading } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { formatMonth, monthEnd, monthOf, monthStart, shiftMonth } from "@/lib/rent";
import { toWorkbook } from "@/lib/sheet";
import { audit } from "./audit";
import { getDebts, totalDepositHeld } from "./money";
import { serviceSales } from "./services";
import { getSettingRow } from "./settings";
import { profileOf, taxRows } from "./tax";

export type Period = { from: string; to: string; label: string };
export const monthPeriod = (month: string): Period => ({ from: monthStart(month), to: monthEnd(month), label: `tháng ${formatMonth(month)}` });
export const yearPeriod = (year: number): Period => ({ from: `${year}-01-01`, to: `${year + 1}-01-01`, label: `năm ${year}` });

type Type = keyof typeof BOOKING_TYPE;
type Category = keyof typeof EXPENSE_CATEGORY;

/**
 * Thực thu theo ngày nhận tiền (SPEC 6.6): khoản thu − hoàn tiền + phần cọc cấn trừ hoặc giữ lại.
 * Phần cọc cấn trừ đã nằm trong Payment method DEPOSIT nên không cộng DepositEntry APPLIED lần nữa.
 */
async function incomeRows({ from, to }: Pick<Period, "from" | "to">) {
  const booking = { select: { code: true, type: true, room: { select: { roomNumber: true } }, primaryGuest: { select: { fullName: true } } } } as const;
  const [payments, kept] = await Promise.all([
    db.payment.findMany({ where: { voidedAt: null, method: { not: "OFFSET" }, paidDate: { gte: from, lt: to } }, orderBy: [{ paidDate: "asc" }, { id: "asc" }], include: { booking, invoice: { select: { number: true } } } }),
    db.depositEntry.findMany({ where: { voidedAt: null, type: "FORFEITED", date: { gte: from, lt: to } }, orderBy: { date: "asc" }, include: { booking } }),
  ]);
  const common = (b: (typeof payments)[number]["booking"]) => ({ type: b.type as Type, code: b.code, roomNumber: b.room.roomNumber, guestName: b.primaryGuest.fullName });
  return [
    ...payments.map((p) => ({ ...common(p.booking), date: p.paidDate, amount: p.direction === "IN" ? p.amount : -p.amount, kind: p.direction === "IN" ? "Thu" : "Hoàn", method: PAYMENT_METHOD[p.method], ref: p.invoice?.number ?? "" })),
    ...kept.map((d) => ({ ...common(d.booking), date: d.date, amount: d.amount, kind: DEPOSIT_ENTRY.FORFEITED, method: "", ref: "" })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}

const byType = (rows: { type: Type; amount: number }[]) => {
  const sum = (t: Type) => rows.reduce((s, r) => (r.type === t ? s + r.amount : s), 0);
  const income = { SHORT_TERM: sum("SHORT_TERM"), LONG_TERM: sum("LONG_TERM") };
  return { ...income, total: income.SHORT_TERM + income.LONG_TERM };
};

/** Số đêm có khách / số đêm có thể bán. Kỳ đang chạy chỉ tính đến hết đêm nay. */
async function occupancy({ from, to }: Pick<Period, "from" | "to">, day: string) {
  const end = [to, addDays(day, 1)].sort()[0];
  if (end <= from) return { nights: 0, sellable: 0, rate: null };
  const overlap = (a: string, b: string) => Math.max(0, daysBetween([a, from].sort()[1], [b, end].sort()[0]));
  const [rooms, stays, blocks] = await Promise.all([
    db.room.count(),
    db.bookingRoom.findMany({ where: { fromDate: { lt: end }, toDate: { gt: from } } }),
    db.roomBlock.findMany({ where: { startDate: { lt: end }, endDate: { gt: from } } }),
  ]);
  const nights = stays.reduce((s, x) => s + overlap(x.fromDate, x.toDate), 0);
  const sellable = rooms * daysBetween(from, end) - blocks.reduce((s, x) => s + overlap(x.startDate, x.endDate), 0);
  return { nights, sellable, rate: sellable > 0 ? nights / sellable : null };
}

export type TaxState = { year: number; income: ReturnType<typeof byType>; threshold: number; ratio: number; level: "ok" | "near" | "over" };
const NEAR = 0.8;

/** So với ngưỡng theo doanh thu tính thuế (xem taxRows), nên có thể khác tổng thực thu. */
export async function getTaxState(actor: Actor, year = Number(today().slice(0, 4))): Promise<TaxState> {
  assertCan(actor, "view");
  const { taxThreshold, taxProfile } = await getSettingRow();
  const rows = await taxRows(yearPeriod(year), profileOf({ taxProfile }).longTermAs);
  const income = byType(rows.map((r) => ({ type: r.type, amount: r.total })));
  const ratio = income.total / taxThreshold;
  return { year, income, threshold: taxThreshold, ratio, level: ratio > 1 ? "over" : ratio >= NEAR ? "near" : "ok" };
}

export async function getReport(actor: Actor, period: Period, day = today()) {
  assertCan(actor, "view");
  const [incomes, expenses, debts, deposits, occupied, services] = await Promise.all([
    incomeRows(period),
    db.expense.groupBy({ by: ["category"], where: { date: { gte: period.from, lt: period.to } }, _sum: { amount: true } }),
    getDebts(actor, day),
    totalDepositHeld(actor),
    occupancy(period, day),
    serviceSales(actor, period),
  ]);
  const income = byType(incomes);
  const costs = expenses.map((e) => ({ category: e.category as Category, amount: e._sum.amount ?? 0 })).sort((a, b) => b.amount - a.amount);
  const cost = costs.reduce((s, c) => s + c.amount, 0);
  return { period, income, costs, cost, profit: income.total - cost, debts, deposits, services, occupancy: occupied };
}

/** 12 tháng của một năm, cho biểu đồ và bảng. */
export async function getYearMonths(actor: Actor, year: number, day = today()) {
  assertCan(actor, "view");
  const period = yearPeriod(year);
  const [incomes, expenses] = await Promise.all([incomeRows(period), db.expense.findMany({ where: { date: { gte: period.from, lt: period.to } }, select: { date: true, amount: true } })]);
  return Promise.all(
    Array.from({ length: 12 }, async (_, i) => {
      const month = shiftMonth(`${year}-01`, i);
      const income = byType(incomes.filter((r) => monthOf(r.date) === month));
      const cost = expenses.reduce((s, e) => (monthOf(e.date) === month ? s + e.amount : s), 0);
      return { month, income, cost, profit: income.total - cost, rate: (await occupancy(monthPeriod(month), day)).rate };
    }),
  );
}

export async function exportReport(actor: Actor, period: Period) {
  assertCan(actor, "operate");
  const [report, incomes, expenses] = await Promise.all([
    getReport(actor, period),
    incomeRows(period),
    db.expense.findMany({ where: { date: { gte: period.from, lt: period.to } }, orderBy: [{ date: "asc" }, { id: "asc" }], include: { room: { select: { roomNumber: true } } } }),
  ]);
  await audit(db, actor, { action: "EXPORT", entity: "Report", summary: `Xuất báo cáo ${period.label}` });
  return toWorkbook([
    {
      name: "Tổng hợp",
      header: [`Báo cáo ${period.label}`, "Số tiền (₫)"],
      rows: [
        ["Thực thu ngắn hạn", report.income.SHORT_TERM],
        ["Thực thu dài hạn", report.income.LONG_TERM],
        ["Tổng thực thu", report.income.total],
        ...report.costs.map((c) => [`Chi: ${EXPENSE_CATEGORY[c.category]}`, c.amount]),
        ["Tổng chi", report.cost],
        ["Lợi nhuận", report.profit],
        ["Số đêm có khách", report.occupancy.nights],
        ["Số đêm có thể bán", report.occupancy.sellable],
      ],
    },
    {
      name: "Thu",
      header: ["Ngày", "Loại", "Loại thuê", "Phòng", "Khách", "Mã booking", "Phiếu", "Hình thức", "Số tiền (₫)"],
      rows: incomes.map((r) => [formatDay(r.date), r.kind, BOOKING_TYPE[r.type], r.roomNumber, r.guestName, r.code, r.ref, r.method, r.amount]),
    },
    {
      name: "Chi",
      header: ["Ngày", "Loại", "Phòng", "Nội dung", "Số tiền (₫)"],
      rows: expenses.map((e) => [formatDay(e.date), EXPENSE_CATEGORY[e.category], e.room?.roomNumber ?? "", e.description, e.amount]),
    },
    ...(report.services.length ? [{ name: "Dịch vụ", header: ["Dịch vụ", "Đơn vị", "Số lượng", "Số lần ghi", "Thành tiền (₫)"], rows: report.services.map((s) => [s.name, s.unit, Number.isInteger(s.quantity) ? s.quantity : formatReading(s.quantity), s.times, s.amount]) }] : []),
    {
      name: "Công nợ hôm nay",
      header: ["Phòng", "Khách", "Phiếu hoặc booking", "Hạn", "Còn phải thu (₫)"],
      rows: report.debts.map((d) => [d.roomNumber, d.guestName, d.label, formatDay(d.dueDate), d.due]),
    },
  ]);
}

/**
 * Sổ doanh thu mẫu S1a-HKD (Thông tư 152/2025/TT-BTC), cho hộ kinh doanh chưa phải nộp thuế GTGT và TNCN.
 * Dùng chung nguồn với tờ khai thuế (taxRows) để sổ và tờ khai khớp nhau: khách trả phòng hoặc hết kỳ thuê thì ghi, dù đã thu tiền hay chưa.
 */
export async function exportRevenueBook(actor: Actor, period: Period, day = today()) {
  assertCan(actor, "operate");
  const s = await getSettingRow();
  const p = profileOf(s);
  const incomes = await taxRows(period, p.longTermAs);
  await audit(db, actor, { action: "EXPORT", entity: "Report", summary: `Xuất sổ doanh thu S1a-HKD ${period.label}` });
  const dots = "…………………………";
  return toWorkbook([
    {
      name: "S1a-HKD",
      widths: [14, 62, 20],
      top: [
        { text: `HỘ, CÁ NHÂN KINH DOANH: ${p.taxName || s.ownerName || dots}` },
        { text: `Địa chỉ: ${p.taxAddress || s.ownerAddress || dots}` },
        { text: `Mã số thuế: ${s.taxCode || dots}` },
        { text: "Mẫu số S1a-HKD (Kèm theo Thông tư số 152/2025/TT-BTC)", style: "note" },
        { text: "" },
        { text: "SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ", style: "title" },
        { text: `Địa điểm kinh doanh: ${s.propertyAddress || dots}`, style: "note" },
        { text: `Kỳ kê khai: ${period.label[0].toUpperCase()}${period.label.slice(1)}`, style: "note" },
        { text: "Đơn vị tính: đồng", style: "note" },
      ],
      header: ["Ngày tháng", "Diễn giải", "Số tiền"],
      rows: incomes.map((r) => [formatDay(r.date), `${r.what}, ${r.roomNumber}, ${r.guestName}, ${r.ref}`, r.total]),
      total: ["", "Tổng cộng", incomes.reduce((sum, r) => sum + r.total, 0)],
      bottom: [
        { text: "" },
        { text: `Ngày ${day.slice(8)} tháng ${day.slice(5, 7)} năm ${day.slice(0, 4)}`, style: "note", from: 1 },
        { text: "NGƯỜI ĐẠI DIỆN HỘ KINH DOANH/ CÁ NHÂN KINH DOANH", style: "title", from: 1 },
        { text: "(Ký, ghi rõ họ tên, đóng dấu (nếu có))", style: "note", from: 1 },
      ],
    },
  ]);
}

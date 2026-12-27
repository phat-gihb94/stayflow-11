import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, addMonths } from "@/lib/dates";
import { db } from "@/lib/db";
import { parseAmount } from "@/lib/money";
import { rentPercent, monthsOfStay } from "@/lib/rent";
import { crc16, depositNote, qrPath, transferNote, vietQrPayload } from "@/lib/vietqr";
import * as bookings from "@/server/bookings";
import * as invoices from "@/server/invoices";
import * as money from "@/server/money";
import { replaceMeter } from "@/server/readings";
import { getReport, monthPeriod } from "@/server/reports";
import { createActor, useTempData } from "./helpers";

useTempData("money");
const at = (day: string, time = "15:00") => vi.setSystemTime(new Date(`${day}T${time}:00+07:00`));
const TIERS = [{ maxNights: 7, percent: 25 }, { maxNights: 14, percent: 50 }, { maxNights: 21, percent: 75 }];

let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let r1: number;
let r2: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1, electricUnitPrice: 3_000, waterUnitPrice: 20_000 } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  await db.payment.deleteMany();
  await db.depositEntry.deleteMany();
  await db.utilityReading.deleteMany();
  await db.invoice.deleteMany();
  await db.booking.deleteMany();
  await db.utilityBill.deleteMany();
  await db.guest.deleteMany();
  await db.room.deleteMany();
  const make = (roomNumber: string) => db.room.create({ data: { roomNumber, floor: 1, dailyPrice: 500_000, weekendPrice: 600_000, monthlyPrice: 8_000_000 } });
  r1 = (await make("P101")).id;
  r2 = (await make("P102")).id;
});
afterEach(() => vi.useRealTimers());

const ref = async (id: number) => ({ id, version: (await db.booking.findUniqueOrThrow({ where: { id } })).version });
const get = async (id: number) => (await money.getMoney(admin, id))!;
const live = async (id: number) => (await get(id)).invoices.filter((i) => i.status !== "VOID");
const lines = async (invoiceId: number) => (await invoices.getInvoice(admin, invoiceId))!.items.map((i) => [i.type, i.amount]);
const pay = (bookingId: number, amount: number, more: Record<string, unknown> = {}) =>
  money.recordPayment(admin, { bookingId, direction: "IN", amount, method: "TRANSFER", paidDate: new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10), ...more });

async function shortStay(from: string, nights: number, prices: number[] = []) {
  const { id } = await bookings.createBooking(admin, {
    type: "SHORT_TERM", source: "DIRECT", roomId: r2, checkInDate: from, checkOutDate: addDays(from, nights), fullName: "Emma Wilson", nationality: "GB",
    prices: Object.fromEntries(prices.map((p, i) => [addDays(from, i), p])),
  });
  return id;
}
/** Nhận phòng dài hạn, đã thu đủ cọc. */
async function longStay(from: string, months = 6, reading = { electric: "1000", water: "100" }) {
  at(from);
  const { id } = await bookings.createBooking(admin, {
    type: "LONG_TERM", source: "DIRECT", roomId: r1, checkInDate: from, checkOutDate: addMonths(from, months), fullName: "Kim Min-jun", nationality: "KR", monthlyPrice: "8.000.000", depositRequired: "8.000.000",
  });
  await money.receiveDeposit(admin, { bookingId: id, amount: "8.000.000", method: "CASH", date: from });
  await bookings.checkIn(admin, { ...(await ref(id)), ...reading });
  return id;
}
const close = (month: string, bookingId: number, electric: string, water: string, more: Record<string, unknown> = {}) =>
  invoices.createMonthlyInvoices(admin, { month, readDate: new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10), dueDate: `${month}-05`, rows: { [bookingId]: { chosen: "1", electric, water, ...more } } });
const income = async (month: string) => (await getReport(viewer, monthPeriod(month))).income.total;

describe("5 ví dụ bắt buộc trong SPEC 4.7", () => {
  it("1 và 2: nhận phòng 20/01, cọc 1 tháng; rồi phiếu tháng 02", async () => {
    const id = await longStay("2027-01-20");
    const [first] = await live(id);
    expect(first).toMatchObject({ month: "2027-01", total: 4_000_000, due: 4_000_000 });
    await pay(id, 4_000_000, { invoiceId: first.id });
    expect(await income("2027-01")).toBe(4_000_000);
    expect((await get(id)).held).toBe(8_000_000);

    at("2027-01-31");
    await close("2027-02", id, "1100", "105,5");
    const feb = (await live(id))[1];
    expect(await lines(feb.id)).toEqual([["ROOM", 8_000_000], ["ELECTRIC", 300_000], ["WATER", 110_000]]);
    expect(feb.total).toBe(8_410_000);
  });

  it("3: ngắn hạn 3 đêm, phụ thu 100.000, trả trước 500.000", async () => {
    at("2027-01-04");
    const id = await shortStay("2027-01-04", 3, [500_000, 500_000, 700_000]);
    await money.addExtra(admin, { bookingId: id, type: "EXTRA", description: "Giường phụ", amount: "100.000" });
    await pay(id, 500_000);
    expect(await get(id)).toMatchObject({ total: 1_800_000, paid: 500_000, due: 1_300_000 });
  });

  it("4: trả phòng dài hạn, trừ nợ vào cọc và hoàn phần còn lại", async () => {
    const id = await longStay("2027-02-01", 1);
    await pay(id, 8_000_000, { invoiceId: (await live(id))[0].id });
    at("2027-03-01");
    // 180 kWh x 3.000 + 3 m³ x 20.000 = 600.000
    await bookings.checkOut(admin, { ...(await ref(id)), electric: "1180", water: "103" });
    await money.addExtra(admin, { bookingId: id, type: "DAMAGE", description: "Vỡ kính", amount: "400.000" });
    await expect(money.settle(admin, { bookingId: id, method: "CASH", date: "2027-03-01" })).rejects.toThrow("phiếu cuối");
    expect((await invoices.createFinalInvoice(admin, id)).total).toBe(1_000_000);
    expect(await money.settle(admin, { bookingId: id, method: "CASH", date: "2027-03-01" })).toEqual({ refund: 7_000_000, applied: 1_000_000, debt: 0 });
    expect(await income("2027-03")).toBe(1_000_000);
    expect(await get(id)).toMatchObject({ held: 0, due: 0 });
    expect(await money.unsettledBookings(viewer)).toHaveLength(0);
  });

  it("5: một phiếu trả làm hai lần thì doanh thu vào hai tháng", async () => {
    const id = await longStay("2027-02-01");
    const invoiceId = (await live(id))[0].id;
    at("2027-03-02");
    await pay(id, 5_000_000, { invoiceId, paidDate: "2027-02-28" });
    expect((await live(id))[0].status).toBe("PARTIAL");
    await pay(id, 3_000_000, { invoiceId, paidDate: "2027-03-02" });
    expect((await live(id))[0].status).toBe("PAID");
    expect([await income("2027-02"), await income("2027-03")]).toEqual([5_000_000, 3_000_000]);
  });
});

describe("tiền phòng dài hạn", () => {
  it("bậc tháng lẻ, đúng ở các mốc 7, 14, 21", () => {
    const pct = (n: number) => rentPercent("2027-01", "2027-01-01", addDays("2027-01-01", n), TIERS);
    expect([1, 7, 8, 14, 15, 21, 22, 31].map(pct)).toEqual([25, 25, 50, 50, 75, 75, 100, 100]);
    expect(rentPercent("2027-02", "2027-01-20", "2027-03-01", TIERS)).toBe(100);
    expect(monthsOfStay("2027-01-20", "2027-03-01")).toEqual(["2027-01", "2027-02"]);
  });

  it("đổi giá thuê giữa chừng không tính lại tháng đã lập phiếu", async () => {
    const id = await longStay("2027-01-01");
    await bookings.changePrices(admin, { ...(await ref(id)), monthlyPrice: "9.000.000", depositRequired: "9.000.000" });
    at("2027-01-31");
    await close("2027-02", id, "1000", "100");
    expect(await lines((await live(id))[1].id)).toEqual([["ROOM", 9_000_000], ["ELECTRIC", 0], ["WATER", 0]]);
  });

  it("gia hạn sau khi đã tính tháng lẻ thì phiếu sau thu bù phần thiếu", async () => {
    const id = await longStay("2027-01-10", 1); // trả 10/02: tháng 2 có 9 đêm, 50%
    at("2027-01-31");
    await close("2027-02", id, "1000", "100");
    expect((await live(id))[1].total).toBe(4_000_000);
    at("2027-02-05");
    await bookings.changeDates(admin, { ...(await ref(id)), checkOutDate: "2027-04-01" });
    at("2027-02-28");
    await close("2027-03", id, "1010", "100");
    const mar = (await invoices.getInvoice(admin, (await live(id))[2].id))!;
    expect(mar.items.map((i) => [i.month, i.amount])).toEqual([["2027-02", 4_000_000], ["2027-03", 8_000_000], [null, 30_000], [null, 0]]);
  });

  it("trả sớm sau khi đã thu đủ tháng: bù trừ, hoàn phần thừa cùng tiền cọc", async () => {
    const id = await longStay("2027-02-01");
    await pay(id, 8_000_000, { invoiceId: (await live(id))[0].id });
    at("2027-02-10");
    await bookings.checkOut(admin, { ...(await ref(id)), acceptEarly: "1", electric: "1200", water: "100" });
    // 9 đêm tính 50%: thừa 4.000.000; điện 200 x 3.000 = 600.000
    expect((await invoices.createFinalInvoice(admin, id)).total).toBe(-3_400_000);
    expect((await money.getDebts(viewer)).map((d) => d.due)).toEqual([-3_400_000]);
    expect(await money.settle(admin, { bookingId: id, method: "TRANSFER", date: "2027-02-10" })).toEqual({ refund: 11_400_000, applied: 0, debt: 0 });
    expect(await income("2027-02")).toBe(4_600_000);
    expect(await money.getDebts(viewer)).toHaveLength(0);
  });

  it("chưa trả tiền phòng, trả sớm: bù trừ giữa hai phiếu rồi mới trừ cọc", async () => {
    const id = await longStay("2027-02-01");
    at("2027-02-10");
    await bookings.checkOut(admin, { ...(await ref(id)), acceptEarly: "1", electric: "1200", water: "100" });
    await invoices.createFinalInvoice(admin, id);
    expect(await money.settle(admin, { bookingId: id, method: "CASH", date: "2027-02-10", forfeit: "400.000", notes: "Phá hợp đồng" })).toEqual({ refund: 3_000_000, applied: 4_600_000, debt: 0 });
    expect(await income("2027-02")).toBe(5_000_000);
    expect((await live(id)).every((i) => i.status === "PAID" && i.due === 0)).toBe(true);

    await money.undoSettlement(admin, { bookingId: id, reason: "Nhập nhầm" });
    expect(await income("2027-02")).toBe(0);
    expect(await get(id)).toMatchObject({ held: 8_000_000, due: 4_600_000 });
  });

  it("thấy hư hỏng sau phiếu cuối: lập thêm phiếu, bấm hai lần không trùng", async () => {
    const id = await longStay("2027-02-01", 1);
    at("2027-03-01");
    await bookings.checkOut(admin, { ...(await ref(id)), acceptDebt: "1", electric: "1100", water: "100" });
    await invoices.createFinalInvoice(admin, id);
    await expect(invoices.createFinalInvoice(admin, id)).rejects.toThrow("Không còn khoản nào");
    await money.addExtra(admin, { bookingId: id, type: "DAMAGE", description: "Mất chìa khóa", amount: "200.000" });
    expect((await invoices.createFinalInvoice(admin, id)).total).toBe(200_000);
    // Nợ 8.000.000 + 300.000 + 200.000, cọc 8.000.000
    expect(await money.settle(admin, { bookingId: id, method: "CASH", date: "2027-03-01" })).toEqual({ refund: 0, applied: 8_000_000, debt: 500_000 });
  });

  it("chỉ hủy được dòng nhận cọc còn nguyên", async () => {
    at("2027-01-04");
    const { id } = await bookings.createBooking(admin, { type: "LONG_TERM", source: "DIRECT", roomId: r1, checkInDate: "2027-01-20", checkOutDate: "2027-04-20", fullName: "Kim", nationality: "KR", monthlyPrice: "8.000.000", depositRequired: "8.000.000" });
    const give = (amount: number) => money.receiveDeposit(admin, { bookingId: id, amount, method: "CASH", date: "2027-01-04" });
    await give(8_000_000);
    const [wrong] = (await get(id)).depositEntries;
    await money.voidDeposit(admin, { id: wrong.id, reason: "Gõ nhầm" });
    expect((await get(id)).held).toBe(0);
    await give(3_000_000);
    await bookings.cancelBooking(admin, { ...(await ref(id)), kind: "CANCEL", refundDeposit: "3.000.000" });
    const entries = (await get(id)).depositEntries;
    await expect(money.voidDeposit(admin, { id: entries.at(-1)!.id, reason: "x" })).rejects.toThrow("Chỉ hủy được");
    await expect(money.voidDeposit(admin, { id: entries.at(-2)!.id, reason: "x" })).rejects.toThrow("đã được dùng");
  });

  it("nợ nhiều hơn cọc thì còn lại đúng phần nợ", async () => {
    const id = await longStay("2027-02-01");
    await money.addExtra(admin, { bookingId: id, type: "DAMAGE", description: "Hỏng tủ", amount: "3.000.000" });
    at("2027-02-28");
    await close("2027-03", id, "1000", "100");
    at("2027-03-01");
    const out = { ...(await ref(id)), acceptEarly: "1", electric: "1000", water: "100" };
    await expect(bookings.checkOut(admin, out)).rejects.toThrow("Khách còn nợ");
    await bookings.checkOut(admin, { ...out, acceptDebt: "1" });
    await invoices.createFinalInvoice(admin, id);
    // Trả phòng ngày 01/03 nên tháng 3 không có đêm nào, tiền phòng tháng 3 được giảm hết. Nợ 8 + 3 = 11 triệu, cọc 8 triệu.
    const result = await money.settle(admin, { bookingId: id, method: "CASH", date: "2027-03-01" });
    expect(result).toEqual({ refund: 0, applied: 8_000_000, debt: 3_000_000 });
    expect((await money.getDebts(viewer)).reduce((s, d) => s + d.due, 0)).toBe(3_000_000);
  });
});

describe("điện nước", () => {
  it("chuyển phòng và thay đồng hồ: chỉ tính phần khách dài hạn dùng", async () => {
    const id = await longStay("2027-01-01");
    at("2027-01-10");
    await replaceMeter(admin, { bookingId: id, electricOld: "1040", electricNew: "5" });
    at("2027-01-20");
    await bookings.moveRoom(admin, { ...(await ref(id)), roomId: r2, old_electric: "25", old_water: "102", electric: "700", water: "50" });
    at("2027-01-31");
    await close("2027-02", id, "710", "51");
    // Điện 40 + 20 + 10 = 70 kWh; nước 2 + 1 = 3 m³
    const items = (await invoices.getInvoice(admin, (await live(id))[1].id))!.items;
    const total = (t: string) => items.filter((i) => i.type === t).reduce((s, i) => s + i.amount, 0);
    expect([total("ELECTRIC"), total("WATER")]).toEqual([210_000, 60_000]);
  });

  it("chặn số nhỏ hơn, số tăng bất thường, và lập trùng kỳ", async () => {
    const id = await longStay("2027-01-01");
    at("2027-01-31");
    await expect(close("2027-02", id, "900", "100")).rejects.toMatchObject({ fieldErrors: { [`rows.${id}.electric`]: expect.stringContaining("1000") } });
    await close("2027-02", id, "1100", "105");
    await expect(close("2027-02", id, "1100", "105")).rejects.toThrow("đã có phiếu");
    at("2027-02-28");
    await expect(close("2027-03", id, "1500", "110")).rejects.toThrow("bất thường");
    await close("2027-03", id, "1500", "110", { acceptJump: "1" });
    expect(await live(id)).toHaveLength(3);
    // Phiếu bị chặn không để lại lần ghi thừa.
    expect(await db.utilityReading.count({ where: { bookingId: id } })).toBe(3);
  });

  it("chưa có giá điện thì không lập được phiếu có điện nước", async () => {
    const id = await longStay("2027-01-01");
    await db.setting.update({ where: { id: 1 }, data: { electricUnitPrice: null } });
    at("2027-01-31");
    await expect(close("2027-02", id, "1100", "105")).rejects.toThrow("giá điện");
    await db.setting.update({ where: { id: 1 }, data: { electricUnitPrice: 3_000 } });
    expect(await live(id)).toHaveLength(1);
  });

  it("hủy phiếu rồi lập lại ra đúng số cũ", async () => {
    const id = await longStay("2027-01-01");
    await money.addFee(admin, { bookingId: id, name: "Wi-Fi", amount: "100.000" });
    at("2027-01-31");
    await close("2027-02", id, "1100", "105");
    const [jan, feb] = await live(id);
    expect(feb.total).toBe(8_500_000);
    await expect(invoices.voidInvoice(admin, { id: jan.id, version: jan.version, reason: "x" })).rejects.toThrow("mới hơn");
    await invoices.voidInvoice(admin, { id: feb.id, version: feb.version, reason: "Nhập nhầm" });
    await close("2027-02", id, "1090", "105");
    expect((await live(id))[1].total).toBe(8_470_000);
  });

  it("giá bình quân hóa đơn điện", async () => {
    await invoices.saveUtilityBill(admin, { month: "2027-01", type: "ELECTRIC", totalUsage: "1000", totalAmount: "2.500.000" });
    expect(await invoices.latestAverage("ELECTRIC")).toEqual({ month: "2027-01", price: 2_500 });
  });
});

describe("thu, hoàn, hủy", () => {
  it("không thu quá số còn nợ, không hoàn quá số đã thu", async () => {
    at("2027-01-04");
    const id = await shortStay("2027-01-04", 2);
    await expect(pay(id, 1_000_001)).rejects.toMatchObject({ fieldErrors: { amount: expect.stringContaining("1.000.000") } });
    await pay(id, 1_000_000);
    await expect(pay(id, 1)).rejects.toThrow("Nhiều hơn");
    await expect(pay(id, 1_000_001, { direction: "REFUND" })).rejects.toThrow("Nhiều hơn số đã thu");
    const [p] = (await get(id)).payments;
    await money.voidPayment(admin, { id: p.id, reason: "Nhầm khách" });
    expect(await get(id)).toMatchObject({ paid: 0, due: 1_000_000 });
    expect(await income("2027-01")).toBe(0);
  });

  it("trả phòng khi còn nợ phải xác nhận; trả sớm đã thu đủ thì báo cần hoàn", async () => {
    at("2027-01-04");
    const id = await shortStay("2027-01-04", 3);
    await bookings.checkIn(admin, await ref(id));
    await expect(bookings.checkOut(admin, { ...(await ref(id)), acceptEarly: "1" })).rejects.toThrow("còn nợ 500.000");
    await pay(id, 1_500_000);
    await bookings.checkOut(admin, { ...(await ref(id)), acceptEarly: "1" });
    expect((await money.getDebts(viewer)).map((d) => d.due)).toEqual([-1_000_000]);
    await pay(id, 1_000_000, { direction: "REFUND" });
    expect(await money.getDebts(viewer)).toHaveLength(0);
    expect(await income("2027-01")).toBe(500_000);
  });

  it("hủy booking: phải chọn hoàn bao nhiêu, phần giữ lại là doanh thu", async () => {
    at("2027-01-04");
    const id = await shortStay("2027-01-10", 2);
    await pay(id, 500_000);
    await expect(bookings.cancelBooking(admin, { ...(await ref(id)), kind: "CANCEL" })).rejects.toMatchObject({ fieldErrors: { refund: expect.any(String) } });
    await bookings.cancelBooking(admin, { ...(await ref(id)), kind: "CANCEL", refund: "200.000", method: "CASH" });
    expect(await get(id)).toMatchObject({ paid: 300_000, due: 0 });
    expect(await income("2027-01")).toBe(300_000);
  });

  it("hủy dài hạn trước khi đến: hoàn một phần cọc, phiếu tháng đầu bị hủy", async () => {
    at("2027-01-04");
    const { id } = await bookings.createBooking(admin, { type: "LONG_TERM", source: "DIRECT", roomId: r1, checkInDate: "2027-01-20", checkOutDate: "2027-04-20", fullName: "Kim", nationality: "KR", monthlyPrice: "8.000.000", depositRequired: "8.000.000" });
    await money.receiveDeposit(admin, { bookingId: id, amount: "3.000.000", method: "CASH", date: "2027-01-04" });
    await expect(money.receiveDeposit(admin, { bookingId: id, amount: "5.000.001", method: "CASH", date: "2027-01-04" })).rejects.toThrow("Nhiều hơn mức cọc");
    await invoices.createFirstInvoiceNow(admin, id);
    await bookings.cancelBooking(admin, { ...(await ref(id)), kind: "CANCEL", refundDeposit: "1.000.000" });
    expect(await live(id)).toHaveLength(0);
    expect((await get(id)).held).toBe(0);
    expect(await income("2027-01")).toBe(2_000_000);
  });

  it("hoàn tác nhận phòng hủy luôn phiếu tháng đầu, nhưng không được nếu đã thu tiền", async () => {
    const id = await longStay("2027-01-20");
    await bookings.undoCheckIn(admin, await ref(id));
    expect(await live(id)).toHaveLength(0);
    await bookings.checkIn(admin, { ...(await ref(id)), electric: "1000", water: "100" });
    await pay(id, 1, { invoiceId: (await live(id))[0].id });
    await expect(bookings.undoCheckIn(admin, await ref(id))).rejects.toThrow("không hoàn tác được");
  });

  it("sửa số tiền trên phiếu cần lý do, và không làm thu bù ở phiếu sau", async () => {
    const id = await longStay("2027-01-20");
    const inv = (await invoices.getInvoice(admin, (await live(id))[0].id))!;
    const change = { itemId: inv.items[0].id, version: inv.version, amount: "3.500.000" };
    await expect(invoices.changeItemAmount(admin, change)).rejects.toMatchObject({ fieldErrors: { reason: expect.any(String) } });
    await invoices.changeItemAmount(admin, { ...change, reason: "Khách quen" });
    expect((await live(id))[0].total).toBe(3_500_000);
    at("2027-01-31");
    await close("2027-02", id, "1000", "100");
    expect((await live(id))[1].total).toBe(8_000_000);
  });
});

describe("phân quyền", () => {
  it("người chỉ xem không thu, không xem được khoản thu; người được ủy quyền không hủy được", async () => {
    at("2027-01-04");
    const id = await shortStay("2027-01-04", 1);
    const body = { bookingId: id, direction: "IN", amount: "1", method: "CASH", paidDate: "2027-01-04" };
    await expect(money.recordPayment(viewer, body)).rejects.toThrow();
    await expect(money.getMoney(viewer, id)).rejects.toThrow();
    const operator = { ...viewer, effectiveRole: "OPERATOR" as const };
    await money.recordPayment(operator, body);
    const [p] = (await get(id)).payments;
    await expect(money.voidPayment(operator, { id: p.id, reason: "x" })).rejects.toThrow();
    await expect(invoices.changeItemAmount(operator, {})).rejects.toThrow();
  });
});

describe("VietQR", () => {
  it("mã kiểm tra khớp ví dụ trong tài liệu Napas, chuỗi có đúng số tiền và nội dung", () => {
    const sample = "00020101021238570010A00000072701270006970403011300110123456780208QRIBFTTA530370454061800005802VN62340107NPS68690819thanh toan don hang6304";
    expect(crc16(sample)).toBe("2E2E");
    const text = vietQrPayload({ bankBin: "970436", accountNo: "0123456789", amount: 1_300_000, note: "SF2701-001" });
    expect(text).toContain("38540010A00000072701240006970436011001234567890208QRIBFTTA");
    expect(text).toContain("54071300000");
    expect(text).toContain("62130809SF2701001");
    expect(crc16(text.slice(0, -4))).toBe(text.slice(-4));
    expect(transferNote("Đặt phòng #1")).toBe("DAT PHONG 1");
    expect(qrPath(text).size).toBeGreaterThan(30);
  });

  it("tiền cọc có nội dung riêng, không lẫn với mã đặt phòng", () => {
    expect(depositNote("SF2612-003")).toBe("COC SF2612003");
    expect(depositNote("SF2612-003")).not.toBe(transferNote("SF2612-003"));
    const text = vietQrPayload({ bankBin: "970436", accountNo: "0123456789", amount: 8_000_000, note: depositNote("SF2612-003") });
    expect(text).toContain("54078000000");
    expect(text).toContain("62170813COC SF2612003");
    expect(crc16(text.slice(0, -4))).toBe(text.slice(-4));
  });

  it("đọc số tiền đang gõ dở", () => {
    expect(["8.000.000", "8 000 000 ₫", 500_000, "0"].map(parseAmount)).toEqual([8_000_000, 8_000_000, 500_000, 0]);
    expect(["", "abc", "-5", "8,5"].map(parseAmount)).toEqual([NaN, NaN, NaN, NaN]);
  });
});

import { unzipSync, strFromU8 } from "fflate";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import * as bookings from "@/server/bookings";
import * as expenses from "@/server/expenses";
import * as maintenance from "@/server/maintenance";
import { recordPayment } from "@/server/money";
import { exportReport, getReport, getTaxState, getYearMonths, monthPeriod } from "@/server/reports";
import * as rooms from "@/server/rooms";
import * as visitors from "@/server/visitors";
import { createActor, useTempData } from "./helpers";

useTempData("operations");
const DAY = "2027-01-04";
const at = (day: string) => vi.setSystemTime(new Date(`${day}T15:00:00+07:00`));
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let room: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
  room = (await db.room.create({ data: { roomNumber: "P101", floor: 1, dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_000_000 } })).id;
  await db.room.create({ data: { roomNumber: "P102", floor: 1, dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_000_000 } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(DAY);
  await db.payment.deleteMany();
  await db.expense.deleteMany();
  await db.maintenance.deleteMany();
  await db.lostItem.deleteMany();
  await db.booking.deleteMany();
  await db.roomBlock.deleteMany();
  await db.setting.update({ where: { id: 1 }, data: { taxThreshold: 1_000_000_000 } });
});
afterEach(() => vi.useRealTimers());

async function stay(nights = 3) {
  const { id } = await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId: room, checkInDate: DAY, checkOutDate: addDays(DAY, nights), fullName: "Emma Wilson", nationality: "GB" });
  await bookings.checkIn(admin, { id, version: 1 });
  return id;
}
const pay = (bookingId: number, amount: number) => recordPayment(admin, { bookingId, direction: "IN", amount, method: "CASH", paidDate: DAY });

describe("báo cáo", () => {
  it("lợi nhuận = thực thu − chi; tỷ lệ lấp đầy trừ ngày khóa phòng, chỉ tính đến đêm nay", async () => {
    const id = await stay();
    await pay(id, 1_500_000);
    await expenses.saveExpense(admin, { date: DAY, category: "LAUNDRY", amount: "200.000", roomId: "", description: "" });
    await expenses.saveExpense(admin, { date: "2026-12-31", category: "OTHER", amount: "999.000", roomId: "" });
    const other = (await db.room.findFirstOrThrow({ where: { roomNumber: "P102" } })).id;
    await rooms.blockRoom(admin, { roomId: other, startDate: DAY, endDate: addDays(DAY, 2), reason: "Sơn" });
    const r = await getReport(viewer, monthPeriod("2027-01"));
    expect(r).toMatchObject({ income: { SHORT_TERM: 1_500_000, LONG_TERM: 0, total: 1_500_000 }, cost: 200_000, profit: 1_300_000 });
    // 01 đến hết đêm 04/01: 2 phòng x 4 đêm − 1 đêm khóa; có khách 1 đêm.
    expect(r.occupancy).toEqual({ nights: 1, sellable: 7, rate: 1 / 7 });
    at("2027-02-10");
    expect((await getReport(viewer, monthPeriod("2027-01"))).occupancy).toMatchObject({ nights: 3, sellable: 60 });
    const months = await getYearMonths(viewer, 2027);
    expect(months.map((m) => m.profit).slice(0, 2)).toEqual([1_300_000, 0]);
    expect(months[5].rate).toBeNull();
  });

  it("cảnh báo khi doanh thu gần và vượt ngưỡng thuế, tính lúc khách trả phòng", async () => {
    const id = await stay();
    await pay(id, 1_500_000);
    const limit = (taxThreshold: number) => db.setting.update({ where: { id: 1 }, data: { taxThreshold } });
    expect((await getTaxState(viewer)).income.total).toBe(0);
    await db.booking.update({ where: { id }, data: { status: "CHECKED_OUT", actualCheckOutAt: new Date() } });
    await limit(2_000_000);
    expect((await getTaxState(viewer)).level).toBe("ok");
    await limit(1_800_000);
    expect((await getTaxState(viewer)).level).toBe("near");
    await limit(1_250_000);
    expect(await getTaxState(viewer)).toMatchObject({ level: "over", ratio: 1.2 });
    expect((await getTaxState(viewer, 2026)).income.total).toBe(0);
  });

  it("Excel: tiền là số, mã và ngày là chữ; người chỉ xem không xuất được", async () => {
    const id = await stay();
    await pay(id, 1_500_000);
    const files = unzipSync(await exportReport(admin, monthPeriod("2027-01")));
    expect(strFromU8(files["xl/workbook.xml"])).toContain('name="Công nợ hôm nay"');
    const income = strFromU8(files["xl/worksheets/sheet2.xml"]);
    expect(income).toContain("<v>1500000</v>");
    expect(income).toContain("04/01/2027");
    await expect(exportReport(viewer, monthPeriod("2027-01"))).rejects.toThrow();
  });
});

describe("chi phí và bảo trì", () => {
  it("sửa và xóa khoản chi; người được ủy quyền không xóa được", async () => {
    await expenses.saveExpense(admin, { date: DAY, category: "OTHER", amount: "100.000", roomId: String(room), description: "Bóng đèn" });
    const [e] = await expenses.listExpenses(admin, "2027-01");
    await expenses.saveExpense(admin, { id: String(e.id), date: DAY, category: "REPAIR", amount: "120.000", roomId: "", description: "Bóng đèn" });
    expect(await expenses.listExpenses(admin, "2027-01")).toMatchObject([{ amount: 120_000, category: "REPAIR", roomId: null }]);
    await expect(expenses.deleteExpense({ ...viewer, effectiveRole: "OPERATOR" }, e.id)).rejects.toThrow();
    await expenses.deleteExpense(admin, e.id);
    expect(await expenses.listExpenses(admin, "2027-01")).toHaveLength(0);
    await expect(expenses.saveExpense(viewer, {})).rejects.toThrow();
  });

  it("làm xong lịch định kỳ: ghi chi phí một lần và tự đặt lần sau", async () => {
    await expect(maintenance.addMaintenance(admin, { roomId: "", equipment: "Máy bơm", intervalDays: "90", nextDueDate: "" })).rejects.toThrow("đến hạn");
    await maintenance.addMaintenance(admin, { roomId: String(room), equipment: "Máy lạnh", intervalDays: "90", nextDueDate: addDays(DAY, 3) });
    await maintenance.addMaintenance(admin, { roomId: "", equipment: "Đèn cầu thang", nextDueDate: "", intervalDays: "" });
    expect((await maintenance.dueMaintenance(viewer)).map((m) => m.equipment)).toEqual(["Đèn cầu thang", "Máy lạnh"]);
    const id = (await maintenance.listMaintenance(admin)).pending.find((m) => m.equipment === "Máy lạnh")!.id;
    await maintenance.completeMaintenance(admin, { id, performedDate: DAY, cost: "350.000" });
    await expect(maintenance.completeMaintenance(admin, { id, performedDate: DAY, cost: "350.000" })).rejects.toThrow("đã được đánh dấu");
    const list = await maintenance.listMaintenance(admin);
    expect(list.done).toMatchObject([{ equipment: "Máy lạnh", cost: 350_000 }]);
    expect(list.pending.find((m) => m.equipment === "Máy lạnh")?.nextDueDate).toBe(addDays(DAY, 90));
    expect((await getReport(viewer, monthPeriod("2027-01"))).costs).toEqual([{ category: "REPAIR", amount: 350_000 }]);
  });

  it("đồ thất lạc gắn với khách ở gần nhất", async () => {
    const id = await stay();
    await maintenance.addLostItem(admin, { roomId: room, description: "Sạc điện thoại" });
    const [item] = await maintenance.listLostItems(admin);
    expect(item.booking?.id).toBe(id);
    await maintenance.returnLostItem(admin, item.id);
    await expect(maintenance.returnLostItem(admin, item.id)).rejects.toThrow("đã được trả");
  });
});

describe("người đến thăm", () => {
  it("ghi vào, ghi ra, tìm, xuất; người chỉ xem không thấy giấy tờ", async () => {
    const id = await stay();
    const body = { bookingId: id, fullName: "Lê Văn Tám", idType: "CCCD", idNumber: "001 099 000 123" };
    await expect(visitors.addVisitor(admin, { ...body, idNumber: "123" })).rejects.toThrow("chưa đúng");
    await visitors.addVisitor(admin, body);
    const [v] = await visitors.visitorsOf(admin, id);
    expect(v).toMatchObject({ idNumber: "001099000123", roomNumber: "P101", leftAt: null });
    await visitors.visitorLeft(admin, v.id);
    expect(await visitors.listVisitors(admin, "le van tam")).toHaveLength(1);
    expect(strFromU8(unzipSync(await visitors.exportVisitors(admin))["xl/worksheets/sheet1.xml"])).toContain("001099000123");
    await expect(visitors.listVisitors(viewer)).rejects.toThrow();
    at("2030-02-01");
    expect(await visitors.listVisitors(admin)).toHaveLength(0);
    expect(await db.visitor.count()).toBe(1);
  });
});

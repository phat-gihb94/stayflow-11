import fs from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { buildSectionA, defaultTaxPeriod, EMPTY_PROFILE, estimateTax, groupOf, noAmounts, periodsFor, quartersDue, taxDeadline } from "@/lib/tax";
import * as bookings from "@/server/bookings";
import { createFirstInvoiceNow } from "@/server/invoices";
import { receiveDeposit, recordPayment } from "@/server/money";
import { exportRevenueBook, getTaxState } from "@/server/reports";
import * as services from "@/server/services";
import { exportTaxXml, getTaxForm, saveTaxForm, saveTaxProfile } from "@/server/tax";
import { createActor, useTempData } from "./helpers";

useTempData("tax");
const BILLION = 1_000_000_000;

describe("quy tắc", () => {
  it("kỳ khai theo ngày bắt đầu kinh doanh, hạn nộp lùi khỏi cuối tuần", () => {
    expect([periodsFor(2026, ""), periodsFor(2026, "2025-03-01"), periodsFor(2026, "2026-03-01"), periodsFor(2026, "2026-07-01")]).toEqual([["Y"], ["Y"], ["H1", "H2"], ["H2"]]);
    // 31/01/2027 là Chủ nhật, 31/07/2027 là thứ Bảy.
    expect([taxDeadline(2026, "Y"), taxDeadline(2026, "H1"), taxDeadline(2027, "H1")]).toEqual(["2027-02-01", "2026-07-31", "2027-08-02"]);
    expect(defaultTaxPeriod("2027-01-20", "2026-09-01")).toEqual({ year: 2026, period: "H2" });
    expect(defaultTaxPeriod("2026-07-15", "2026-02-01")).toEqual({ year: 2026, period: "H1" });
    expect(defaultTaxPeriod("2026-08-15", "2026-02-01")).toEqual({ year: 2026, period: "H2" });
  });

  it("nhóm doanh thu: đúng 1 tỷ vẫn không phải nộp; mức chọn cách tính lên 10 tỷ từ 2027", () => {
    expect([BILLION, BILLION + 1, 3 * BILLION, 5 * BILLION, 60 * BILLION].map((r) => groupOf(2026, BILLION, r))).toEqual([1, 2, 2, 3, 4]);
    expect(groupOf(2027, BILLION, 5 * BILLION)).toBe(2);
  });

  it("vượt 1 tỷ: GTGT trên toàn bộ, TNCN trên phần vượt và giảm 30%", () => {
    const base = { year: 2026, threshold: BILLION, cost: 0 };
    const none = estimateTax({ ...base, amounts: { ...noAmounts(), lodging: BILLION } });
    expect(none).toMatchObject({ over: false, separate: { total: 0 }, onProfit: null });
    const over = estimateTax({ ...base, cost: 700_000_000, amounts: { ...noAmounts(), lodging: 1_500_000_000 } });
    expect(over).toMatchObject({ over: true, separate: { vat: 75_000_000, pit: 7_000_000 }, onProfit: { rate: 0.15, pit: 84_000_000, required: false } });
    expect(estimateTax({ ...base, year: 2028, amounts: { ...noAmounts(), lodging: 1_500_000_000 } }).separate.pit).toBe(10_000_000);
  });

  it("lưu trú và cho thuê: tính cả hai cách hiểu, ngưỡng trừ vào phần thuế suất cao trước", () => {
    const e = estimateTax({ year: 2028, threshold: BILLION, cost: 0, amounts: { ...noAmounts(), lodging: 800_000_000, rental: 600_000_000 } });
    expect(e).toMatchObject({ over: false, rentalOver: false, unclear: true, separate: { total: 0 }, combined: { vat: 70_000_000, pit: 8_000_000 } });
  });

  it("quý phải khai bắt đầu từ quý có lũy kế vượt ngưỡng", () => {
    expect(quartersDue(2026, BILLION, [400_000_000, 500_000_000, 200_000_000, 0]).map((q) => [q.quarter, q.deadline])).toEqual([
      [3, "2026-11-02"],
      [4, "2027-02-01"],
    ]);
  });
});

describe("tờ khai", () => {
  let admin: Awaited<ReturnType<typeof createActor>>["actor"];
  let viewer: typeof admin;
  let roomId: number;
  let other: number;
  const IN = "2026-09-07";
  const at = (day: string) => vi.setSystemTime(new Date(`${day}T15:00:00+07:00`));
  const profile = { ...EMPTY_PROFILE, taxCode: "0123456789", taxName: "HỘ KINH DOANH NHÀ <MẪU>", taxAddress: "9 Đường Thử", wardCode: "10101001", wardName: "Phường Mẫu", provinceCode: "101", provinceName: "Thành phố Mẫu", officeCode: "10100", officeName: "Thuế Thành phố Mẫu", placeName: "Nhà Mẫu", startDate: "2026-08-01" };
  const setProfile = async (over: Record<string, string> = {}) => saveTaxProfile(admin, { ...profile, version: (await db.setting.findFirstOrThrow()).version, ...over });
  const book = async (over: Record<string, unknown> = {}) =>
    (await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId, checkInDate: IN, checkOutDate: addDays(IN, 3), fullName: "Emma Wilson", nationality: "GB", ...over })).id;
  const leave = (id: number, day: string) => db.booking.update({ where: { id }, data: { status: "CHECKED_OUT", actualCheckOutAt: new Date(`${day}T11:00:00+07:00`) } });
  const pay = (bookingId: number, amount: number, method: string) => recordPayment(admin, { bookingId, direction: "IN", amount, method, paidDate: IN });
  const save = (over: Record<string, unknown> = {}) => saveTaxForm(admin, { year: 2026, period: "H2", version: 0, note: "", ...over });
  const h2 = () => getTaxForm(admin, { year: 2026, period: "H2" });

  beforeAll(async () => {
    admin = (await createActor("sep", "ADMIN")).actor;
    viewer = (await createActor("xem", "VIEWER")).actor;
    await db.setting.create({ data: { id: 1 } });
  });
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(IN);
    for (const t of [db.payment, db.depositEntry, db.invoice, db.booking, db.guest, db.room, db.service, db.taxForm] as { deleteMany: () => Promise<unknown> }[]) await t.deleteMany();
    await db.setting.update({ where: { id: 1 }, data: { taxProfile: "{}", taxCode: "", taxThreshold: BILLION, ownerName: "", propertyAddress: "" } });
    const price = { dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_500_000 };
    roomId = (await db.room.create({ data: { roomNumber: "P301", floor: 3, ...price } })).id;
    other = (await db.room.create({ data: { roomNumber: "P302", floor: 3, ...price } })).id;
  });
  afterEach(() => vi.useRealTimers());

  it("ghi doanh thu khi trả phòng dù chưa thu tiền; đồ uống là hàng hóa; giảm giá được trừ", async () => {
    const id = await book();
    await pay(id, 1_500_000, "CASH");
    expect((await h2()).rows).toHaveLength(0);
    await services.addService(admin, { name: "Bia", nameEn: "Beer", unit: "CAN", price: "20000" });
    const beer = await db.service.findFirstOrThrow();
    await services.chargeService(admin, { bookingId: id, serviceId: beer.id, quantity: "3", unitPrice: "20000" });
    await db.bookingExtra.create({ data: { bookingId: id, type: "DISCOUNT", description: "Khách quen", amount: 100_000, date: IN } });
    await leave(id, "2026-10-01");
    const f = await h2();
    expect(f.app).toEqual({ ...noAmounts(), lodging: 1_400_000, goods: 60_000 });
    expect(f.rows).toMatchObject([{ date: "2026-10-01", total: 1_460_000 }]);
    expect((await getTaxState(viewer, 2026)).income.total).toBe(1_460_000);
    expect((await getTaxForm(admin, { year: 2026, period: "H1" })).rows).toHaveLength(0);
  });

  it("khách qua sàn: tách phần sàn thu hộ và phần trả tại nhà", async () => {
    const id = await book({ source: "AGODA" });
    await pay(id, 1_000_000, "OTA");
    await leave(id, addDays(IN, 3));
    expect((await h2()).app).toEqual({ ...noAmounts(), platformPaid: 1_000_000, platformSelf: 500_000 });
  });

  it("hủy phòng: chỉ tính tiền giữ lại", async () => {
    const id = await book();
    await pay(id, 500_000, "CASH");
    await db.booking.update({ where: { id }, data: { status: "CANCELLED" } });
    await db.bookingChange.create({ data: { bookingId: id, type: "CANCEL", effectiveDate: "2026-09-08", oldValue: "", newValue: "", notes: "" } });
    expect((await h2()).rows).toMatchObject([{ date: "2026-09-08", total: 500_000, what: "Tiền giữ lại khi hủy phòng" }]);
  });

  it("dài hạn: tính theo phiếu, không gồm tiền cọc; đổi cách khai thì đổi mục", async () => {
    const id = await book({ type: "LONG_TERM", checkInDate: "2026-09-01", checkOutDate: "2027-03-01", monthlyPrice: "8500000", depositRequired: "8500000" });
    await receiveDeposit(admin, { bookingId: id, amount: "8500000", method: "CASH", date: IN });
    await createFirstInvoiceNow(admin, id);
    await db.booking.update({ where: { id }, data: { status: "CHECKED_IN" } });
    expect((await h2()).app).toEqual({ ...noAmounts(), rental: 8_500_000 });
    at("2026-11-02");
    expect((await h2()).missing.map((m) => m.text)).toEqual(["P301, Emma Wilson: chưa lập phiếu tháng 10/2026, 11/2026"]);
    await setProfile({ longTermAs: "LODGING" });
    expect((await h2()).app).toEqual({ ...noAmounts(), lodging: 8_500_000 });
  });

  it("sửa tay phải ghi lý do; sai phiên bản thì báo; người chỉ xem không vào được", async () => {
    await expect(save({ lodging: "2000000" })).rejects.toThrow("lý do");
    await save({ lodging: "2000000", goods: "0", withheldVat: "50000", note: "Khách cũ" });
    const f = await h2();
    expect(f.amounts).toEqual({ ...noAmounts(), lodging: 2_000_000 });
    expect(f).toMatchObject({ app: noAmounts(), input: { goods: 0, rental: null, withheldVat: 50_000 }, version: 1 });
    await expect(save({})).rejects.toThrow();
    await expect(getTaxForm(viewer)).rejects.toThrow();
    await expect(exportTaxXml(viewer, 2026, "H2")).rejects.toThrow();
    await expect(saveTaxProfile({ ...admin, effectiveRole: "OPERATOR", role: "VIEWER" }, profile)).rejects.toThrow();
  });

  it("mục A của hộ từ 1 tỷ trở xuống: cột 2, 6, 7 bằng nhau, thuế 0, thuế sàn đã trừ là nộp thừa", () => {
    const a = buildSectionA({ lodging: 700, goods: 100, platformSelf: 50, platformPaid: 150, rental: 30 }, 8, 3, false);
    expect(a.fixed.map((l) => [l.code, l.cells[0]])).toEqual([["[08.1]", 100], ["[08.2]", 700]]);
    expect(a.c13).toEqual([1000, 0, 0, 0, 1000, 1000, 0, 0, 0, 8, 3, 0, 0, 8, 3]);
    expect([a.c18, a.c19[0], buildSectionA({ ...noAmounts(), rental: 30 }, 0, 0, true).c19[0]]).toEqual([3, 0, 30]);
  });

  it("file XML: đủ thẻ và đúng thứ tự như file mẫu của cổng thuế", async () => {
    await leave(await book(), addDays(IN, 3));
    await expect(exportTaxXml(admin, 2026, "H2")).rejects.toThrow("Còn thiếu mã số thuế");
    await setProfile();
    const xml = await exportTaxXml(admin, 2026, "H2", "2027-01-05");
    const depth: string[] = [];
    let level = 0;
    for (const m of xml.slice(xml.indexOf("<HSoThueDTu")).matchAll(/<(\/?)([\w]+)[^>]*?(\/?)>/g)) {
      if (m[1]) level--;
      else {
        depth.push("  ".repeat(level) + m[2]);
        if (!m[3]) level++;
      }
    }
    expect(level).toBe(0);
    expect(depth.join("\n") + "\n").toBe(fs.readFileSync("tests/fixtures/to-khai-01-tkn-cnkd.txt", "utf8").replace(/\r/g, ""));
    for (const t of [
      "<kyKKhai>2/2026</kyKKhai><kyKKhaiTuNgay>01/07/2026</kyKKhaiTuNgay><kyKKhaiDenNgay>31/12/2026</kyKKhaiDenNgay><kyKKhaiTuThang>07/2026</kyKKhaiTuThang><kyKKhaiDenThang>12/2026</kyKKhaiDenThang>",
      "<ngayLapTKhai>05/01/2027</ngayLapTKhai><nguoiKy /><ngayKy>2027-01-05</ngayKy>",
      "<tenNNT>HỘ KINH DOANH NHÀ &lt;MẪU&gt;</tenNNT>",
      "<hkd_DTduoi1ty>false</hkd_DTduoi1ty><hkd_moi_DTduoi1ty>true</hkd_moi_DTduoi1ty>",
      "<ct08_ma>[08.2]</ct08_ma><ct08_1_ma>02</ct08_1_ma>",
      "<ct08_2>1500000</ct08_2><ct08_3>0</ct08_3><ct08_4>0</ct08_4><ct08_5_soThue>0</ct08_5_soThue><ct08_6>1500000</ct08_6><ct08_7>1500000</ct08_7><ct08_8_soThue>0</ct08_8_soThue>",
      "<ct_13_1>1500000</ct_13_1>",
    ])
      expect(xml).toContain(t);
    expect(await db.auditLog.count({ where: { entity: "TaxForm", action: "EXPORT" } })).toBe(1);
  });

  it("không cho tải khi vượt ngưỡng hoặc file chưa ghi được mục II", async () => {
    await setProfile({ longTermAs: "IN_FORM" });
    await save({ rental: "5000000", note: "Thử" });
    expect((await h2()).xmlBlocked).toContain("mục II");
    await leave(await book({ roomId: other }), addDays(IN, 3));
    await db.setting.update({ where: { id: 1 }, data: { taxThreshold: 1_000_000 } });
    const f = await h2();
    expect(f.blocked).toContain("vượt ngưỡng");
    expect(f.quarters).toMatchObject([{ quarter: 3, amount: 1_500_000 }, { quarter: 4 }]);
    await expect(exportTaxXml(admin, 2026, "H2")).rejects.toThrow("vượt ngưỡng");
  });

  it("sổ S1a cùng kỳ có tổng bằng doanh thu trên tờ khai", async () => {
    await leave(await book(), addDays(IN, 3));
    const f = await h2();
    const { unzipSync, strFromU8 } = await import("fflate");
    const xml = strFromU8(unzipSync(await exportRevenueBook(admin, f.range))["xl/worksheets/sheet1.xml"]);
    expect([...xml.matchAll(/<v>(-?\d+)<\/v>/g)].at(-1)![1]).toBe(String(f.sectionA.c13[0]));
  });
});

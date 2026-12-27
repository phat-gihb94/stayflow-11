import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { vndInWords } from "@/lib/money";
import * as bookings from "@/server/bookings";
import { draftContract, exportContract } from "@/server/contracts";
import { createFirstInvoiceNow } from "@/server/invoices";
import { guestMessages } from "@/server/messages";
import { receiveDeposit, recordPayment } from "@/server/money";
import { exportRevenueBook, getReport, monthPeriod } from "@/server/reports";
import { getSettings, saveSettings } from "@/server/settings";
import { createActor, useTempData } from "./helpers";

useTempData("paperwork");
const MON = "2027-01-04";
const at = (day: string) => vi.setSystemTime(new Date(`${day}T15:00:00+07:00`));
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let roomId: number;
const bank = { bankBin: "970436", bankName: "Vietcombank", bankAccountNo: "00110022", bankAccountName: "NGUYEN VAN A" };
const owner = { ownerName: "Nguyễn Văn A", ownerIdNumber: "001099000123", ownerAddress: "1 Phố Mẫu", ownerIdIssueDate: "2021-05-10", ownerIdIssuePlace: "Bộ Công an", contactPhone: "0900000000", taxCode: "0123456789" };

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(MON);
  for (const t of [db.payment, db.depositEntry, db.invoice, db.booking, db.guest, db.room] as { deleteMany: () => Promise<unknown> }[]) await t.deleteMany();
  await db.setting.update({ where: { id: 1 }, data: { propertyName: "Nhà Mẫu", propertyAddress: "9 Đường Thử", electricUnitPrice: 3000, waterUnitPrice: 15000, contractTermsVi: "", contractTermsEn: "", arrivalGuideVi: "", arrivalGuideEn: "", ...bank, ...owner } });
  roomId = (await db.room.create({ data: { roomNumber: "P301", floor: 3, dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_500_000 } })).id;
});
afterEach(() => vi.useRealTimers());

const book = async (over: Record<string, unknown> = {}) =>
  (await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId, checkInDate: MON, checkOutDate: addDays(MON, 3), fullName: "Emma Wilson", nationality: "GB", ...over })).id;
const lease = (over: Record<string, unknown> = {}) => book({ type: "LONG_TERM", checkOutDate: "2027-07-04", monthlyPrice: "8500000", depositRequired: "8500000", ...over });
const part = (zip: Uint8Array, name: string) => strFromU8(unzipSync(zip)[name]);
const textOf = async (id: number, key: string, day?: string) => (await guestMessages(admin, id, day))!.messages.find((m) => m.key.startsWith(key))?.text ?? "";

it("đọc số tiền thành chữ", () => {
  expect([0, 8_500_000, 10_000_000, 1_005_000, 21_000_000, 115_000, 1_250_300_004].map(vndInWords)).toEqual([
    "Không đồng",
    "Tám triệu năm trăm nghìn đồng",
    "Mười triệu đồng",
    "Một triệu không trăm lẻ năm nghìn đồng",
    "Hai mươi mốt triệu đồng",
    "Một trăm mười lăm nghìn đồng",
    "Một tỷ hai trăm năm mươi triệu ba trăm nghìn không trăm lẻ bốn đồng",
  ]);
});

describe("hợp đồng", () => {
  const all = (d: NonNullable<Awaited<ReturnType<typeof draftContract>>>, lang: "vi" | "en") => d.contract.clauses.flatMap((c) => c.items.map((i) => i[lang])).join("\n");

  it("điền sẵn hai ngôn ngữ, đúng số tiền và ngày", async () => {
    const id = await lease();
    await db.guest.updateMany({ data: { idNumber: "540918273", dateOfBirth: "1988-04-12", idIssueDate: "2020-02-03", idIssuePlace: "Vương quốc Anh", idExpiry: "2030-02-03", permanentAddress: "10 Test Street, London" } });
    const d = (await draftContract(admin, id))!;
    expect(d.missing).toEqual([]);
    expect(d.options).toEqual({ signDate: MON, noticeDays: 30, refundDays: 7 });
    const rows = d.contract.parties.map((p) => p.rows.map((r) => r.value));
    expect(rows[0]).toContain("001099000123, 10/05/2021, Bộ Công an");
    expect(rows[1]).toEqual(expect.arrayContaining(["540918273, 03/02/2020, Vương quốc Anh / United Kingdom", "03/02/2030", "10 Test Street, London"]));
    const vi = all(d, "vi");
    const en = all(d, "en");
    expect(vi).toContain("phòng P301, tầng 3");
    expect(vi).toContain("đến 12:00 ngày 04/07/2027");
    expect(en).toContain("to 12:00 on 4 July 2027");
    expect(vi).toContain("8.500.000 ₫ mỗi tháng (Tám triệu năm trăm nghìn đồng)");
    expect(en).toContain("VND 8,500,000 per month");
    expect(vi).toContain("đến 7 đêm tính 25%, đến 14 đêm tính 50%, đến 21 đêm tính 75%, từ 22 đêm tính 100%");
    expect(vi).toContain("Điện 3.000 ₫/kWh, nước 15.000 ₫/m³");
    expect(en).toContain("Emma Wilson (United Kingdom, Passport 540918273)");
    for (const c of d.contract.clauses) for (const i of c.items) expect(i.vi && i.en).toBeTruthy();
  });

  it("thiếu thông tin thì chừa dòng chấm và chỉ chỗ bổ sung", async () => {
    await db.setting.update({ where: { id: 1 }, data: { ownerName: "", electricUnitPrice: null } });
    const d = (await draftContract(admin, await lease()))!;
    expect(d.missing.map((m) => m.text)).toEqual(["Cấu hình chưa có họ tên chủ cơ sở, giá điện", "Emma Wilson chưa có số giấy tờ, ngày sinh, ngày cấp, nơi cấp, địa chỉ thường trú"]);
    expect(all(d, "vi")).toContain("Điện ………… ₫/kWh");
  });

  it("điều khoản riêng, tùy chọn sai thì dùng mặc định", async () => {
    await db.setting.update({ where: { id: 1 }, data: { contractTermsVi: "Không hút thuốc\n\nKhông nuôi thú", contractTermsEn: "No smoking" } });
    const id = await lease();
    const d = (await draftContract(admin, id, { signDate: "hôm nay", noticeDays: "5", refundDays: "14" }))!;
    expect(d.options).toEqual({ signDate: MON, noticeDays: 30, refundDays: 14 });
    expect(d.contract.clauses.at(-2)!.items).toEqual([{ vi: "Không hút thuốc", en: "No smoking" }, { vi: "Không nuôi thú", en: "" }]);
  });

  it("file Word mở được, giữ ký tự đặc biệt", async () => {
    const id = await lease({ fullName: "A & B <Test>" });
    const file = (await exportContract(admin, id, {}))!;
    const doc = part(file.body, "word/document.xml");
    expect(doc).toContain("A &amp; B &lt;Test&gt;");
    expect(doc).toContain("HỢP ĐỒNG THUÊ PHÒNG Ở");
    expect(await db.auditLog.count({ where: { action: "EXPORT", entity: "Booking" } })).toBeGreaterThan(0);
  });

  it("chặn ngắn hạn, đã hủy và người chỉ xem", async () => {
    const short = await book();
    await expect(draftContract(admin, short)).rejects.toThrow("dài hạn");
    await db.booking.update({ where: { id: short }, data: { type: "LONG_TERM", status: "CANCELLED" } });
    await expect(draftContract(admin, short)).rejects.toThrow("đã hủy");
    await expect(draftContract(viewer, short)).rejects.toThrow();
    await expect(guestMessages(viewer, short)).rejects.toThrow();
    await expect(exportRevenueBook(viewer, monthPeriod("2027-01"))).rejects.toThrow();
  });
});

describe("tin nhắn", () => {
  it("nhận phòng: khách nước ngoài hai thứ tiếng, khách Việt một thứ tiếng", async () => {
    await db.setting.update({ where: { id: 1 }, data: { arrivalGuideVi: "Gửi xe ở tầng trệt", arrivalGuideEn: "Parking on the ground floor" } });
    const id = await book();
    const text = await textOf(id, "nhan-phong");
    expect(text).toMatch(/^Dear Emma Wilson \(Room P301\)/);
    expect(text).toContain("from 14:00 on 4 January 2027");
    expect(text).toContain("(3 nights)");
    expect(text).toContain("Total: VND 1,500,000");
    expect(text).toContain("Parking on the ground floor");
    expect(text).toContain("Chào Emma Wilson");
    expect(text).toContain("Nhà Mẫu · 0900000000");
    await recordPayment(admin, { bookingId: id, direction: "IN", amount: "500000", method: "CASH", paidDate: MON });
    expect(await textOf(id, "nhan-phong")).toContain("còn lại 1.000.000 ₫");
    await db.guest.updateMany({ data: { nationality: "VN" } });
    const vn = await textOf(id, "nhan-phong");
    expect(vn).toMatch(/^Chào Emma Wilson/);
    expect(vn).not.toContain("Dear");
    expect(vn).toContain("CCCD hoặc hộ chiếu");
  });

  it("nhắc tiền dài hạn theo từng phiếu, đúng nội dung chuyển khoản, trả đủ thì hết", async () => {
    const id = await lease();
    const inv = await createFirstInvoiceNow(admin, id);
    const text = await textOf(id, "tien-");
    expect(text).toContain("8.500.000 ₫ cho phiếu tháng 01/2027");
    expect(text).toContain("hạn trả ngày 04/01/2027");
    expect(text).toContain("Vietcombank, account 00110022");
    expect(text).toContain(`Nội dung: ${inv.number}`);
    expect(await textOf(id, "tien-", "2027-01-10")).toContain("overdue since 4 January 2027");
    await recordPayment(admin, { bookingId: id, invoiceId: inv.id, direction: "IN", amount: "8500000", method: "CASH", paidDate: MON });
    expect(await textOf(id, "tien-")).toBe("");
  });

  it("trả phòng: sắp đi thì đứng đầu, có tiền còn lại", async () => {
    const id = await book();
    await db.booking.update({ where: { id }, data: { status: "CHECKED_IN" } });
    const { messages } = (await guestMessages(admin, id, addDays(MON, 2)))!;
    expect(messages.map((m) => m.key)).toEqual(["tra-phong", "tien"]);
    expect(messages[0].text).toContain("before 12:00 on 7 January 2027 (tomorrow)");
    expect(messages[0].text).toContain("Còn phải trả: 1.500.000 ₫");
    expect(await textOf(id, "tra-phong", addDays(MON, 5))).toContain("đã qua 2 ngày");
  });
});

it("sổ doanh thu S1a: ghi khi khách trả phòng, không gồm tiền cọc", async () => {
  const id = await book();
  await recordPayment(admin, { bookingId: id, direction: "IN", amount: "1500000", method: "CASH", paidDate: MON });
  await recordPayment(admin, { bookingId: id, direction: "REFUND", amount: "200000", method: "CASH", paidDate: MON });
  await db.booking.update({ where: { id }, data: { status: "CHECKED_OUT", actualCheckOutAt: new Date() } });
  const long = await lease({ checkInDate: "2027-02-01", checkOutDate: "2027-08-01", fullName: "Kim & Co", nationality: "KR" });
  await receiveDeposit(admin, { bookingId: long, amount: "8500000", method: "CASH", date: MON });
  const period = monthPeriod("2027-01");
  const xml = part(await exportRevenueBook(admin, period), "xl/worksheets/sheet1.xml");
  expect((await getReport(admin, period)).income.total).toBe(1_300_000);
  expect([...xml.matchAll(/<v>(-?\d+)<\/v>/g)].map((m) => Number(m[1]))).toEqual([1_500_000, 1_500_000]);
  for (const t of ["HỘ, CÁ NHÂN KINH DOANH: Nguyễn Văn A", "Mã số thuế: 0123456789", "SỔ DOANH THU BÁN HÀNG HÓA, DỊCH VỤ", "Kỳ kê khai: Tháng 01/2027", "04/01/2027", "Tổng cộng"]) expect(xml).toContain(t);
});

it("cấu hình: lưu thông tin bên cho thuê, ô không gửi thì giữ nguyên", async () => {
  const s = await getSettings(admin);
  const base = { version: s.version, propertyName: s.propertyName, propertyAddress: s.propertyAddress, checkInTime: s.checkInTime, checkOutTime: s.checkOutTime, weekendDays: s.weekendDays, oddMonthTiers: s.oddMonthTiers, bankBin: s.bankBin, bankAccountNo: s.bankAccountNo, bankAccountName: s.bankAccountName, electricUnitPrice: "3000", waterUnitPrice: "15000", idPhotoRetentionMonths: 36, taxThreshold: "1000000000" };
  await saveSettings(admin, { ...base, arrivalGuideVi: " Dòng 1\r\nDòng 2 " });
  const after = await getSettings(admin);
  expect(after.arrivalGuideVi).toBe("Dòng 1\nDòng 2");
  expect(after.ownerName).toBe("Nguyễn Văn A");
});

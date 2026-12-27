import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ackDue, nextStep, requestDue } from "@/lib/data-request";
import { db } from "@/lib/db";
import { compareBill, usageMonth } from "@/lib/electric";
import * as bookings from "@/server/bookings";
import { draftContract } from "@/server/contracts";
import * as requests from "@/server/data-requests";
import * as electricity from "@/server/electricity";
import * as invoices from "@/server/invoices";
import { guestMessages } from "@/server/messages";
import { getOverview, getTodayTasks } from "@/server/overview";
import * as renewals from "@/server/renewals";
import { getSlip, getSlipSettings, saveSlipSettings } from "@/server/slips";
import { createActor, useTempData } from "./helpers";

useTempData("renewal");
const at = (day: string) => vi.setSystemTime(new Date(`${day}T10:00:00+07:00`));
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let room: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1, propertyName: "Nhà Mẫu", electricUnitPrice: 3_000, waterUnitPrice: 20_000 } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-01-01");
  await db.dataRequest.deleteMany();
  await db.utilityBill.deleteMany();
  await db.utilityReading.deleteMany();
  await db.invoice.deleteMany();
  await db.booking.deleteMany();
  await db.guest.deleteMany();
  await db.room.deleteMany();
  await db.setting.update({ where: { id: 1 }, data: { electricUnitPrice: 3_000, privacyNoticeVi: "", privacyNoticeEn: "" } });
  room = (await db.room.create({ data: { roomNumber: "P101", floor: 1, dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_000_000 } })).id;
});
afterEach(() => vi.useRealTimers());

const get = (id: number) => db.booking.findUniqueOrThrow({ where: { id } });
const ref = async (id: number) => ({ id, version: (await get(id)).version });
/** Thuê từ 01/01/2027, đang ở, đồng hồ điện 100, nước 10. */
async function lease(to = "2027-04-01", from = "2027-01-01") {
  const { id } = await bookings.createBooking(admin, { type: "LONG_TERM", source: "DIRECT", roomId: room, checkInDate: from, checkOutDate: to, fullName: "Emma Wilson", nationality: "GB", monthlyPrice: "8000000", depositRequired: "8000000" });
  await bookings.checkIn(admin, { ...(await ref(id)), electric: "100", water: "10" });
  return id;
}
const renew = async (id: number, more: Record<string, unknown> = {}) =>
  renewals.createRenewal(admin, { ...(await ref(id)), checkOutDate: "2027-10-01", signDate: "2027-03-01", monthlyPrice: "8000000", priceFrom: "2027-04", depositRequired: "8000000", ...more });
const close = (id: number, month: string, readDate: string, electric: string, more: Record<string, unknown> = {}) =>
  invoices.createMonthlyInvoices(admin, { month, readDate, dueDate: `${month}-05`, rows: { [id]: { chosen: "1", electric, water: "10", acceptJump: "1" } }, ...more });
const rentOf = async (invoiceId: number) => (await db.invoiceItem.findMany({ where: { invoiceId, type: "ROOM" }, orderBy: { id: "asc" } })).map((i) => [i.month, i.amount]);

describe("Phụ lục gia hạn", () => {
  it("giá mới chỉ tính từ tháng đã hẹn, tháng trước vẫn giá cũ", async () => {
    const id = await lease();
    at("2027-03-01");
    await renew(id, { monthlyPrice: "9000000", depositRequired: "9000000" });
    expect(await get(id)).toMatchObject({ checkOutDate: "2027-10-01", monthlyPrice: 9_000_000, depositRequired: 9_000_000 });
    // Tháng 2 bị bỏ sót được thu bù theo giá cũ cùng lúc với tháng 3.
    const [march] = await close(id, "2027-03", "2027-03-01", "150");
    expect(await rentOf(march)).toEqual([["2027-02", 8_000_000], ["2027-03", 8_000_000]]);
    at("2027-04-01");
    const [april] = await close(id, "2027-04", "2027-04-01", "200");
    expect(await rentOf(april)).toEqual([["2027-04", 9_000_000]]);
  });

  it("màn hình hiện giá đang trả, chưa tới tháng hẹn thì chưa đổi", async () => {
    const id = await lease();
    at("2027-03-01");
    await renew(id, { monthlyPrice: "9000000", depositRequired: "8000000" });
    const paying = async () => (await getOverview(admin)).rooms[0].stay?.paying?.price;
    expect([await paying(), (await bookings.getBooking(admin, id))!.rent.next?.newPrice]).toEqual([8_000_000, 9_000_000]);
    await expect(bookings.changePrices(admin, { ...(await ref(id)), monthlyPrice: "7000000", depositRequired: "8000000" })).rejects.toThrow("Phụ lục số 1");
    at("2027-04-01");
    expect([await paying(), (await bookings.getBooking(admin, id))!.rent.next]).toEqual([9_000_000, null]);
  });

  it("hết hạn giữa tháng: chọn được tháng đó hoặc tháng sau, trừ tháng đã lập phiếu", async () => {
    const id = await lease("2027-03-15");
    at("2027-02-20");
    expect((await renewals.getRenewals(admin, id))!.priceMonths).toEqual(["2027-03", "2027-04"]);
    await expect(renew(id, { monthlyPrice: "9000000", priceFrom: "2027-02" })).rejects.toMatchObject({ fieldErrors: { priceFrom: expect.any(String) } });
    at("2027-03-01");
    const [first] = await close(id, "2027-03", "2027-03-01", "150");
    expect((await rentOf(first)).at(-1)).toEqual(["2027-03", 4_000_000]);
    expect((await renewals.getRenewals(admin, id))!.priceMonths).toEqual(["2027-04"]);
    await renew(id, { monthlyPrice: "9000000", priceFrom: "2027-04" });
    at("2027-04-01");
    // Tháng 3 đã tính 50% theo giá cũ, nay ở đủ tháng nên thu nốt 50% cũng theo giá cũ.
    const [second] = await close(id, "2027-04", "2027-04-01", "200");
    expect(await rentOf(second)).toEqual([["2027-03", 4_000_000], ["2027-04", 9_000_000]]);
  });

  it("chặn ngày sai, giảm cọc, phòng đã có người đặt và người chỉ xem", async () => {
    const id = await lease();
    await expect(renew(id, { checkOutDate: "2027-04-01" })).rejects.toMatchObject({ fieldErrors: { checkOutDate: expect.any(String) } });
    await expect(renew(id, { depositRequired: "5000000" })).rejects.toThrow("tăng tiền cọc");
    await expect(renew(id, { monthlyPrice: "10000000", depositRequired: "9000000" })).rejects.toThrow("thấp hơn 1 tháng");
    await expect(renewals.getRenewals(viewer, id)).rejects.toThrow();
    await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId: room, checkInDate: "2027-05-01", checkOutDate: "2027-05-03", fullName: "Khách Sau", nationality: "VN" });
    await expect(renew(id)).rejects.toThrow();
    expect(await db.leaseRenewal.count()).toBe(0);
    expect((await get(id)).checkOutDate).toBe("2027-04-01");
  });

  it("hủy phụ lục trả về như cũ, số phụ lục không dùng lại", async () => {
    const id = await lease();
    await renew(id, { monthlyPrice: "9000000", depositRequired: "9000000" });
    const cancel = async () => renewals.cancelRenewal(admin, { ...(await ref(id)), renewalId: (await db.leaseRenewal.findFirstOrThrow({ where: { bookingId: id, cancelledAt: null }, orderBy: { number: "desc" } })).id });
    await cancel();
    expect(await get(id)).toMatchObject({ checkOutDate: "2027-04-01", monthlyPrice: 8_000_000, depositRequired: 8_000_000 });
    expect((await renew(id, { monthlyPrice: "8500000", depositRequired: "8500000" })).number).toBe(2);
    at("2027-04-01");
    const [bill] = await close(id, "2027-04", "2027-04-01", "200");
    await expect(cancel()).rejects.toThrow("Đã lập phiếu");
    expect((await rentOf(bill)).at(-1)).toEqual(["2027-04", 8_500_000]);
    await bookings.changeDates(admin, { ...(await ref(id)), checkOutDate: "2027-09-01" });
    await expect(cancel()).rejects.toThrow("sửa tay");
  });

  it("hợp đồng gốc giữ nguyên, phụ lục ghi phần thay đổi; đổi giá sau đó không làm đổi phụ lục", async () => {
    const id = await lease();
    await renew(id, { monthlyPrice: "9000000", depositRequired: "9000000" });
    const text = (c: { clauses: { items: { vi: string; en: string }[] }[] }, l: "vi" | "en") => c.clauses.flatMap((x) => x.items.map((i) => i[l])).join("\n");
    const original = text((await draftContract(admin, id))!.contract, "vi");
    expect(original).toContain("ngày 01/04/2027");
    expect(original).toContain("8.000.000");
    expect(original).not.toContain("9.000.000");
    at("2027-05-01");
    await bookings.changePrices(admin, { ...(await ref(id)), monthlyPrice: "9500000", depositRequired: "9500000" });
    const a = (await renewals.getAddendum(admin, id, 1))!;
    expect(a.paper.number).toMatch(/\/PL01$/);
    expect(text(a.paper, "vi")).toContain("Từ tháng 04/2027, tiền thuê là 9.000.000");
    expect(text(a.paper, "vi")).toContain("trả thêm 1.000.000");
    expect(text(a.paper, "en")).toContain("From April 2027");
    expect(text(a.paper, "en")).toContain("extended to 12:00 on 1 October 2027");
    expect((await renewals.exportAddendum(admin, id, 1))!.body.length).toBeGreaterThan(1000);
    expect(await renewals.getAddendum(admin, id, 2)).toBeNull();
    await expect(renewals.getAddendum(viewer, id, 1)).rejects.toThrow();
  });

  it("lưu bản đã ký riêng, không đè lên hợp đồng gốc", async () => {
    const id = await lease();
    await renew(id);
    await bookings.saveContract(admin, id, Buffer.from("%PDF-goc"));
    const { renewals: [r] } = (await renewals.getRenewals(admin, id))!;
    await renewals.saveSignedAddendum(admin, r.id, Buffer.from("%PDF-phu-luc"));
    expect((await renewals.readSignedAddendum(admin, id, 1))!.data.toString()).toBe("%PDF-phu-luc");
    expect((await bookings.readContract(admin, id))!.data.toString()).toBe("%PDF-goc");
    await expect(renewals.saveSignedAddendum(admin, r.id, Buffer.from("abc"))).rejects.toThrow("PDF");
  });

  it("nhắc và soạn sẵn tin hỏi khách từ 45 ngày trước khi hết hạn", async () => {
    const id = await lease();
    const state = async () => [(await getTodayTasks(admin)).ending.length, (await guestMessages(admin, id))!.messages.some((m) => m.key === "gia-han")];
    at("2027-02-14");
    expect(await state()).toEqual([0, false]);
    at("2027-02-15");
    expect(await state()).toEqual([1, true]);
    const m = (await guestMessages(admin, id))!.messages.find((x) => x.key === "gia-han")!;
    expect(m.text).toContain("in 45 days");
    expect(m.text).toContain("còn 45 ngày");
  });
});

describe("Tiền điện so với hóa đơn điện lực", () => {
  const bill = (month: string, totalUsage: string, totalAmount: string) => invoices.saveUtilityBill(admin, { month, type: "ELECTRIC", totalUsage, totalAmount });

  it("tính phần thu dư, bỏ qua lệch do làm tròn", () => {
    expect(compareBill({ totalUsage: 1000, totalAmount: 2_500_000 }, { lines: 1, usage: 100, amount: 300_000 })).toEqual({ allowed: 250_000, over: 50_000, tooMuchUsage: false });
    expect(compareBill({ totalUsage: 3, totalAmount: 10_000 }, { lines: 1, usage: 1, amount: 3_334 }).over).toBe(0);
    expect(compareBill({ totalUsage: 50, totalAmount: 100_000 }, { lines: 1, usage: 60, amount: 100_000 })).toMatchObject({ over: 0, tooMuchUsage: true });
    expect([usageMonth("2027-01-28", "2027-02-27"), usageMonth("2027-01-01", "2027-02-01")]).toEqual(["2027-02", "2027-01"]);
  });

  it("giá cao hơn hóa đơn thì phải xác nhận mới lập phiếu", async () => {
    const id = await lease();
    await bill("2027-01", "1000", "2500000");
    at("2027-02-01");
    await expect(close(id, "2027-02", "2027-02-01", "200")).rejects.toMatchObject({ fieldErrors: { acceptOverPrice: expect.any(String) } });
    expect(await db.invoice.count({ where: { month: "2027-02" } })).toBe(0);
    await close(id, "2027-02", "2027-02-01", "200", { acceptOverPrice: "1" });
    const [row] = await electricity.billsWithCheck(admin);
    expect(row.check).toMatchObject({ usage: 100, amount: 300_000, allowed: 250_000, over: 50_000 });
    expect(await electricity.electricAlert(admin)).toMatchObject({ price: 3_000, average: { price: 2_500 } });
  });

  it("sửa giảm tiền trên phiếu, hoặc hủy phiếu, thì hết báo thu dư", async () => {
    const id = await lease();
    await bill("2027-01", "1000", "2500000");
    at("2027-02-01");
    const [invoiceId] = await close(id, "2027-02", "2027-02-01", "200", { acceptOverPrice: "1" });
    const item = await db.invoiceItem.findFirstOrThrow({ where: { invoiceId, type: "ELECTRIC" }, include: { invoice: true } });
    await invoices.changeItemAmount(admin, { itemId: item.id, version: item.invoice.version, amount: "250000", reason: "Theo giá hóa đơn điện" });
    expect((await electricity.billsWithCheck(admin))[0].check).toMatchObject({ amount: 250_000, over: 0 });
    const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    await invoices.voidInvoice(admin, { id: inv.id, version: inv.version, reason: "Thử" });
    expect((await electricity.billsWithCheck(admin))[0].check).toBeNull();
  });

  it("nút dùng giá hóa đơn chỉ để hạ giá và chỉ dành cho quản lý", async () => {
    await bill("2027-01", "1000", "2500000");
    await expect(electricity.applySuggestedPrice(viewer, { price: "2500" })).rejects.toThrow();
    await expect(electricity.applySuggestedPrice(admin, { price: "2400" })).rejects.toThrow("tải lại");
    await electricity.applySuggestedPrice(admin, { price: "2500" });
    expect((await db.setting.findUniqueOrThrow({ where: { id: 1 } })).electricUnitPrice).toBe(2_500);
    expect(await electricity.electricAlert(admin)).toBeNull();
    await bill("2027-02", "1000", "2700000");
    await expect(electricity.applySuggestedPrice(admin, { price: "2700" })).rejects.toThrow("báo khách trước");
  });
});

describe("Dữ liệu cá nhân của khách", () => {
  it("tính hạn: báo nhận 2 ngày làm việc, xóa 20 ngày, gia hạn một lần", () => {
    // 01/01/2027 là thứ Sáu.
    expect(ackDue("2027-01-01")).toBe("2027-01-05");
    const r = { kind: "DELETE" as const, receivedDate: "2027-01-01", extended: false };
    expect([requestDue(r), requestDue({ ...r, extended: true }), requestDue({ ...r, kind: "VIEW" })]).toEqual(["2027-01-21", "2027-02-10", "2027-01-11"]);
    expect(nextStep({ ...r, ackedAt: null }, "2027-01-06")).toMatchObject({ due: "2027-01-05", late: true, urgent: true });
    expect(nextStep({ ...r, ackedAt: new Date() }, "2027-01-06")).toMatchObject({ due: "2027-01-21", late: false, urgent: false });
  });

  it("ghi sổ, báo nhận, gia hạn, xong; phải ghi đã làm gì", async () => {
    const guest = await db.guest.create({ data: { fullName: "Emma Wilson", nationality: "GB", phone: "0900000000" } });
    await requests.addDataRequest(admin, { guestId: String(guest.id), kind: "DELETE", receivedDate: "2027-01-01" });
    await expect(requests.addDataRequest(admin, { kind: "VIEW", receivedDate: "2027-01-01" })).rejects.toMatchObject({ fieldErrors: { personName: expect.any(String) } });
    await expect(requests.addDataRequest(admin, { personName: "A", kind: "VIEW", receivedDate: "2027-01-02" })).rejects.toThrow();
    const current = async () => (await requests.listDataRequests(admin)).open[0];
    const r = await current();
    expect(r).toMatchObject({ personName: "Emma Wilson", contact: "0900000000", finalDue: "2027-01-21" });
    await requests.acknowledgeRequest(admin, r);
    await expect(requests.acknowledgeRequest(admin, r)).rejects.toThrow("tải lại");
    await requests.extendRequest(admin, await current());
    await expect(requests.extendRequest(admin, await current())).rejects.toThrow("một lần");
    expect((await current()).finalDue).toBe("2027-02-10");
    await expect(requests.finishRequest(admin, { ...(await current()), result: "" })).rejects.toThrow("đã làm gì");
    await requests.finishRequest(admin, { ...(await current()), result: "Đã xóa ảnh và số điện thoại." });
    const { open, done } = await requests.listDataRequests(admin);
    expect([open.length, done[0].doneBy]).toEqual([0, "sep"]);
    expect(await requests.openDataRequests(admin)).toEqual([]);
  });

  it("người chỉ xem không thấy và không ghi được", async () => {
    await requests.addDataRequest(admin, { personName: "Khách A", kind: "VIEW", receivedDate: "2027-01-01" });
    expect(await requests.openDataRequests(viewer)).toEqual([]);
    await expect(requests.listDataRequests(viewer)).rejects.toThrow();
    await expect(requests.addDataRequest(viewer, { personName: "B", kind: "VIEW", receivedDate: "2027-01-01" })).rejects.toThrow();
  });

  it("thông báo in trên phiếu nhận phòng, không có trên phiếu xác nhận", async () => {
    const id = await lease();
    const text = async (kind: "confirm" | "checkin") => JSON.stringify((await getSlip(admin, id, kind))!.slip.blocks);
    expect(await text("confirm")).not.toContain("dữ liệu cá nhân");
    expect(await text("checkin")).toContain("sau 36 tháng");
    expect(await text("checkin")).toContain("Nhà Mẫu keeps your name");
  });

  it("sửa được nội dung, chặn mục app không có", async () => {
    const { version, template: t } = await getSlipSettings(admin);
    const form = { version, confirmTitleVi: t.titleVi, confirmTitleEn: t.titleEn, confirmGreetingVi: "", confirmGreetingEn: "", confirmClosingVi: "", confirmClosingEn: "", cancelPolicyVi: "", cancelPolicyEn: "", houseRulesVi: "", houseRulesEn: "", privacyNoticeEn: "" };
    await expect(saveSlipSettings(admin, { ...form, privacyNoticeVi: "Chào {Tên khách}" })).rejects.toMatchObject({ fieldErrors: { privacyNoticeVi: expect.stringContaining("Số tháng giữ ảnh") } });
    await saveSlipSettings(admin, { ...form, privacyNoticeVi: "Giữ ảnh {Số tháng giữ ảnh} tháng tại {Tên cơ sở}." });
    expect((await requests.getPrivacyNotice(admin)).block.items[0].vi).toBe("Giữ ảnh 36 tháng tại Nhà Mẫu.");
  });
});

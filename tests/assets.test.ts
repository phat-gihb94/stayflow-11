import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assetKey, isFreshCheck, issueLine, SUGGESTED_ASSETS } from "@/lib/assets";
import { addDays, addMonths } from "@/lib/dates";
import { db } from "@/lib/db";
import * as assets from "@/server/assets";
import * as bookings from "@/server/bookings";
import * as invoices from "@/server/invoices";
import { addMaintenance, cancelMaintenance, completeMaintenance, listMaintenance } from "@/server/maintenance";
import * as money from "@/server/money";
import { createActor, useTempData } from "./helpers";

useTempData("assets");
const at = (day: string, time = "15:00") => vi.setSystemTime(new Date(`${day}T${time}:00+07:00`));
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let r1: number;
let r2: number;
let r3: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1, electricUnitPrice: 3_000, waterUnitPrice: 20_000 } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2027-03-01");
  await db.payment.deleteMany();
  await db.depositEntry.deleteMany();
  await db.utilityReading.deleteMany();
  await db.invoice.deleteMany();
  await db.booking.deleteMany();
  await db.maintenance.deleteMany();
  await db.guest.deleteMany();
  await db.room.deleteMany();
  const make = async (roomNumber: string) => (await db.room.create({ data: { roomNumber, floor: 1, dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_000_000 } })).id;
  [r1, r2, r3] = [await make("P101"), await make("P102"), await make("P103")];
});
afterEach(() => vi.useRealTimers());

const row = (name: string, quantity: number, price: string, more: Record<string, unknown> = {}) => ({ name, nameEn: "", quantity: String(quantity), condition: "GOOD", price, note: "", ...more });
const LIST = [row("Ấm siêu tốc", 1, "350.000", { nameEn: "Electric kettle" }), row("Ly", 4, "20.000", { nameEn: "Glass" }), row("Tivi", 1, "")];
const roomVersion = async (id: number) => (await db.room.findUniqueOrThrow({ where: { id } })).version;
const save = async (roomId: number, rows: unknown[] = LIST) => assets.saveRoomAssets(admin, { roomId, version: await roomVersion(roomId), rows });
const listOf = async (roomId: number) => (await assets.getRoomAssets(admin, roomId))!.assets;
const ref = async (id: number) => ({ id, version: (await db.booking.findUniqueOrThrow({ where: { id } })).version });
const given = async (id: number) => (await assets.bookingAssets(admin, id))!.items;
const itemId = async (id: number, name: string) => (await given(id)).find((a) => a.name === name)!.id;
const check = async (id: number, issues: unknown[] = []) => assets.checkAssets(admin, { bookingId: id, version: (await ref(id)).version, issues });
const issue = async (id: number, name: string, kind: string, quantity: number, amount: string, note = "") => ({ id: await itemId(id, name), kind, quantity, amount, note });
const pending = async () => (await listMaintenance(admin)).pending;

async function short(roomId = r1, nights = 2, from = "2027-03-01") {
  const { id } = await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId, checkInDate: from, checkOutDate: addDays(from, nights), fullName: "Emma Wilson", nationality: "GB" });
  await money.recordPayment(admin, { bookingId: id, direction: "IN", amount: 500_000 * nights, method: "CASH", paidDate: from });
  return id;
}
async function stay(roomId = r1, nights = 2, from = "2027-03-01") {
  const id = await short(roomId, nights, from);
  await bookings.checkIn(admin, { ...(await ref(id)), acceptDirty: "1" });
  return id;
}

describe("Danh sách tài sản của phòng", () => {
  it("lưu, sửa, xóa món; giá để trống là chưa đặt", async () => {
    await save(r1);
    const [kettle, glass, tv] = await listOf(r1);
    expect([kettle.price, glass.quantity, tv.price]).toEqual([350_000, 4, 0]);
    await save(r1, [{ ...LIST[1], id: glass.id, quantity: "6" }, row("Gối", 2, "150000")]);
    expect((await listOf(r1)).map((a) => [a.id === glass.id, a.name, a.quantity])).toEqual([[true, "Ly", 6], [false, "Gối", 2]]);
  });

  it("chặn tên trùng, số lượng sai, món của phòng khác và bản cũ", async () => {
    await expect(save(r1, [LIST[0], row(" ấm  SIÊU tốc", 1, "")])).rejects.toMatchObject({ fieldErrors: { "rows.1.name": expect.any(String) } });
    await expect(save(r1, [row("Ly", 0, "")])).rejects.toMatchObject({ fieldErrors: { "rows.0.quantity": expect.any(String) } });
    await save(r2);
    const other = (await listOf(r2))[0];
    await expect(save(r1, [{ ...LIST[0], id: other.id }])).rejects.toThrow("tải lại");
    const version = await roomVersion(r1);
    await save(r1);
    await expect(assets.saveRoomAssets(admin, { roomId: r1, version, rows: [] })).rejects.toThrow("tải lại");
    expect(await listOf(r1)).toHaveLength(3);
  });

  it("chép sang phòng khác: thêm món thiếu, không xóa, chỉ đổi giá khi được yêu cầu", async () => {
    await save(r1, [...LIST, row("Bàn", 1, "900.000", { condition: "FAULTY", note: "Gãy chân" })]);
    await save(r2, [row("ly", 2, "15.000", { condition: "WORN" }), row("Sofa", 1, "5.000.000")]);
    await assets.copyRoomAssets(admin, { fromId: r1, toIds: [String(r2), String(r3)] });
    expect((await listOf(r2)).map((a) => [a.name, a.quantity, a.price])).toEqual([["ly", 2, 15_000], ["Sofa", 1, 5_000_000], ["Ấm siêu tốc", 1, 350_000], ["Tivi", 1, 0], ["Bàn", 1, 900_000]]);
    expect((await listOf(r3)).at(-1)).toMatchObject({ name: "Bàn", condition: "GOOD", note: "" });
    await assets.copyRoomAssets(admin, { fromId: r1, toIds: [r2], update: "1" });
    expect((await listOf(r2))[0]).toMatchObject({ name: "ly", quantity: 4, price: 20_000, condition: "WORN" });
    expect(await listOf(r2)).toHaveLength(5);
    await expect(assets.copyRoomAssets(admin, { fromId: r1, toIds: [] })).rejects.toThrow();
    await expect(assets.copyRoomAssets(admin, { fromId: r1, toIds: [r1] })).rejects.toThrow("phòng khác");
  });
});

describe("Bàn giao", () => {
  it("chốt danh sách lúc nhận phòng, sửa danh sách phòng sau đó không đổi biên bản", async () => {
    await save(r1);
    const id = await short();
    expect(await assets.getHandover(admin, id)).toMatchObject({ draft: true, items: [{ name: "Ấm siêu tốc" }, { name: "Ly" }, { name: "Tivi" }] });
    expect(await given(id)).toHaveLength(0);
    await bookings.checkIn(admin, await ref(id));
    await save(r1, [row("Gối", 2, "")]);
    const h = (await assets.getHandover(admin, id))!;
    expect(h).toMatchObject({ draft: false, long: false, guest: { fullName: "Emma Wilson" }, room: { number: "P101" } });
    expect(h.items.map((a) => [a.name, a.price])).toEqual([["Ấm siêu tốc", 350_000], ["Ly", 20_000], ["Tivi", 0]]);
  });

  it("lấy lại danh sách cho khách nhận phòng trước đó, không cho khi đã ghi món hỏng", async () => {
    const id = await stay();
    const refresh = async () => assets.refreshHandover(admin, { bookingId: id, version: (await ref(id)).version });
    await expect(refresh()).rejects.toThrow("chưa có danh sách");
    await save(r1);
    await refresh();
    await refresh();
    expect(await given(id)).toHaveLength(3);
    await check(id, [await issue(id, "Ly", "DAMAGED", 1, "0")]);
    await expect(refresh()).rejects.toThrow("Đã ghi món hỏng");
  });

  it("hoàn tác nhận phòng thì bỏ danh sách, có món hỏng thì chặn", async () => {
    await save(r1);
    const id = await stay();
    await check(id, [await issue(id, "Ly", "LOST", 1, "20.000")]);
    await expect(bookings.undoCheckIn(admin, await ref(id))).rejects.toThrow("đồ hỏng hoặc mất");
    await assets.removeAssetIssue(admin, (await given(id)).flatMap((a) => a.issues)[0].id);
    await bookings.undoCheckIn(admin, await ref(id));
    expect(await given(id)).toHaveLength(0);
  });

  it("chuyển phòng thì có cả hai danh sách, và phải kiểm tra lại", async () => {
    await save(r1);
    await save(r2, [row("Sofa", 1, "5.000.000")]);
    const id = await stay(r1, 4);
    await check(id);
    at("2027-03-02");
    await bookings.moveRoom(admin, { ...(await ref(id)), roomId: r2 });
    expect((await given(id)).map((a) => [a.name, a.room.roomNumber])).toEqual([["Ấm siêu tốc", "P101"], ["Ly", "P101"], ["Tivi", "P101"], ["Sofa", "P102"]]);
    expect((await assets.bookingAssets(admin, id))!.checkedAt).toBeNull();
    expect(await assets.getHandover(admin, id)).toMatchObject({ from: "2027-03-02", items: [{ name: "Sofa" }] });
    await check(id, [await issue(id, "Ấm siêu tốc", "DAMAGED", 1, "350.000")]);
    expect((await pending())[0]).toMatchObject({ equipment: "Ấm siêu tốc", room: { roomNumber: "P101" } });
  });
});

describe("Kiểm tra khi trả phòng", () => {
  it("khách ngắn hạn: món hỏng cộng vào số phải thu, tạo việc bảo trì, rồi mới trả phòng được", async () => {
    await save(r1);
    const id = await stay();
    at("2027-03-03", "11:00");
    await expect(bookings.checkOut(admin, await ref(id))).rejects.toMatchObject({ fieldErrors: { acceptUnchecked: expect.any(String) } });
    expect(await check(id, [await issue(id, "Ấm siêu tốc", "DAMAGED", 1, "200.000", "Cháy đế"), await issue(id, "Ly", "LOST", 2, "40.000")])).toContain("240.000");
    const m = (await money.getMoney(admin, id))!;
    expect(m.due).toBe(240_000);
    expect(m.extraList.map((e) => [e.type, e.description, e.descriptionEn, e.amount])).toEqual([
      ["DAMAGE", "Bồi thường hỏng: Ấm siêu tốc x1", "Damaged item: Electric kettle x1", 200_000],
      ["DAMAGE", "Bồi thường mất: Ly x2", "Lost item: Glass x2", 40_000],
    ]);
    const jobs = await pending();
    expect(jobs.map((j) => [j.equipment, j.nextDueDate, j.assetIssue?.kind])).toEqual([["Ấm siêu tốc", null, "DAMAGED"], ["Ly", null, "LOST"]]);
    expect(jobs[0].description).toContain("Cháy đế");
    await expect(bookings.checkOut(admin, await ref(id))).rejects.toThrow("còn nợ 240.000");
    await money.recordPayment(admin, { bookingId: id, direction: "IN", amount: 240_000, method: "CASH", paidDate: "2027-03-03" });
    await bookings.checkOut(admin, await ref(id));
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe("CHECKED_OUT");
  });

  it("đủ đồ, không thu tiền, bỏ qua kiểm tra, và phòng chưa có danh sách", async () => {
    await save(r1);
    const a = await stay();
    at("2027-03-03", "11:00");
    expect(await check(a)).toContain("đầy đủ");
    await bookings.checkOut(admin, await ref(a));
    const b = await stay(r1, 1, "2027-03-03");
    await check(b, [await issue(b, "Tivi", "DAMAGED", 1, "")]);
    expect((await money.getMoney(admin, b))!.extraList).toHaveLength(0);
    expect(await pending()).toHaveLength(1);
    const c = await stay(r2, 1, "2027-03-03");
    at("2027-03-04", "11:00");
    await bookings.checkOut(admin, await ref(b));
    await bookings.checkOut(admin, await ref(c));
    await save(r3);
    const d = await stay(r3, 1, "2027-03-04");
    at("2027-03-05", "11:00");
    await bookings.checkOut(admin, { ...(await ref(d)), acceptUnchecked: "1" });
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "CHECK_OUT" }, orderBy: { id: "desc" } })).summary).toContain("chưa kiểm tra tài sản");
  });

  it("lần kiểm tra giữa kỳ quá 2 ngày thì phải kiểm tra lại", async () => {
    await save(r1);
    const id = await stay(r1, 5);
    await check(id);
    at("2027-03-06", "11:00");
    await expect(bookings.checkOut(admin, await ref(id))).rejects.toThrow("Chưa kiểm tra tài sản");
    const now = new Date("2027-03-06T00:00:00Z");
    expect([isFreshCheck(null, now), isFreshCheck(new Date("2027-03-04T00:00:01Z"), now), isFreshCheck(new Date("2027-03-04T00:00:00Z"), now)]).toEqual([false, true, false]);
  });

  it("không ghi quá số đã giao, không ghi hai lần từ trang cũ, lỗi một món thì không lưu món nào", async () => {
    await save(r1);
    const id = await stay();
    await expect(check(id, [await issue(id, "Ấm siêu tốc", "LOST", 1, "350.000"), await issue(id, "Ly", "LOST", 5, "")])).rejects.toMatchObject({ fieldErrors: { "issues.1.quantity": "Tối đa 4." } });
    expect([await db.assetIssue.count(), await db.bookingExtra.count(), await db.maintenance.count()]).toEqual([0, 0, 0]);
    const glass = await issue(id, "Ly", "LOST", 3, "60.000");
    const { version } = await ref(id);
    await assets.checkAssets(admin, { bookingId: id, version, issues: [glass] });
    await expect(assets.checkAssets(admin, { bookingId: id, version, issues: [glass] })).rejects.toThrow("tải lại");
    await expect(check(id, [{ ...glass, quantity: 2 }])).rejects.toThrow("chỉ còn 1");
    await expect(check(id, [{ ...glass, id: 999_999 }])).rejects.toThrow("tải lại");
  });

  it("bỏ món ghi nhầm thì bỏ cả tiền và việc chờ; việc đã làm thì giữ", async () => {
    await save(r1);
    const id = await stay();
    await check(id, [await issue(id, "Ấm siêu tốc", "DAMAGED", 1, "350.000"), await issue(id, "Ly", "DAMAGED", 1, "20.000")]);
    const [kettle, glass] = await db.assetIssue.findMany({ orderBy: { id: "asc" } });
    await completeMaintenance(admin, { id: glass.maintenanceId, performedDate: "2027-03-01", cost: "", notes: "" });
    await assets.removeAssetIssue(admin, kettle.id);
    await assets.removeAssetIssue(admin, glass.id);
    expect((await money.getMoney(admin, id))!.due).toBe(0);
    expect((await db.maintenance.findMany()).map((m) => m.status)).toEqual(["DONE"]);
    await expect(assets.removeAssetIssue(admin, glass.id)).rejects.toThrow("đã được bỏ");
  });

  it("khách dài hạn: tiền đền vào phiếu quyết toán, vào phiếu rồi thì không bỏ được; phát hiện thêm sau khi trả phòng vẫn ghi được", async () => {
    await save(r1);
    const from = "2027-03-01";
    const { id } = await bookings.createBooking(admin, { type: "LONG_TERM", source: "DIRECT", roomId: r1, checkInDate: from, checkOutDate: addMonths(from, 1), fullName: "Kim Min-jun", nationality: "KR", monthlyPrice: "8.000.000", depositRequired: "8.000.000" });
    await money.receiveDeposit(admin, { bookingId: id, amount: "8.000.000", method: "CASH", date: from });
    await bookings.checkIn(admin, { ...(await ref(id)), electric: "1000", water: "100" });
    const [first] = (await money.getMoney(admin, id))!.invoices;
    await money.recordPayment(admin, { bookingId: id, invoiceId: first.id, direction: "IN", amount: first.total, method: "CASH", paidDate: from });
    at("2027-04-01", "11:00");
    await check(id, [await issue(id, "Ấm siêu tốc", "DAMAGED", 1, "350.000")]);
    await bookings.checkOut(admin, { ...(await ref(id)), electric: "1000", water: "100" });
    await invoices.createFinalInvoice(admin, id);
    const last = (await money.getMoney(admin, id))!.invoices.find((i) => i.month === null)!;
    expect((await invoices.getInvoice(admin, last.id))!.items.map((i) => [i.type, i.amount, i.descriptionEn])).toContainEqual(["DAMAGE", 350_000, "Damaged item: Electric kettle x1"]);
    await expect(assets.removeAssetIssue(admin, (await db.assetIssue.findFirstOrThrow()).id)).rejects.toThrow("đã vào phiếu");
    await check(id, [await issue(id, "Ly", "LOST", 1, "20.000")]);
    expect((await money.getMoney(admin, id))!.unbilled).toMatchObject([{ type: "DAMAGE", amount: 20_000 }]);
    expect(await assets.getHandover(admin, id)).toMatchObject({ long: true, readings: { start: { electric: "1000" }, end: { water: "100" } } });
  });
});

describe("Nối với Bảo trì", () => {
  it("khách sau không phải nhận món đang thiếu hoặc hỏng, sửa xong thì danh sách tự đủ lại", async () => {
    await save(r1);
    const a = await stay();
    at("2027-03-03", "11:00");
    await check(a, [await issue(a, "Ấm siêu tốc", "LOST", 1, "0"), await issue(a, "Ly", "LOST", 1, "0"), await issue(a, "Ly", "DAMAGED", 1, "0"), await issue(a, "Tivi", "DAMAGED", 1, "0")]);
    await bookings.checkOut(admin, await ref(a));
    expect((await listOf(r1)).map((x) => [x.name, x.lost, x.damaged])).toEqual([["Ấm siêu tốc", 1, 0], ["Ly", 1, 1], ["Tivi", 0, 1]]);
    const b = await stay(r1, 1, "2027-03-03");
    expect((await given(b)).map((x) => [x.name, x.quantity, x.condition])).toEqual([["Ly", 3, "FAULTY"], ["Tivi", 1, "FAULTY"]]);
    expect((await given(b))[0].note).toBe("1 cái đang hỏng, chờ sửa / 1 awaiting repair");
    const [kettle, , , tv] = await pending();
    await completeMaintenance(admin, { id: kettle.id, performedDate: "2027-03-03", cost: "300.000", notes: "Mua mới" });
    await cancelMaintenance(admin, tv.id);
    expect((await listOf(r1)).map((x) => [x.name, x.lost, x.damaged])).toEqual([["Ấm siêu tốc", 0, 0], ["Ly", 1, 1], ["Tivi", 0, 0]]);
    expect(await db.assetIssue.count()).toBe(4);
  });

  it("việc báo hỏng tự nhập không ảnh hưởng danh sách", async () => {
    await save(r1);
    await addMaintenance(admin, { roomId: r1, equipment: "Tivi" });
    expect((await listOf(r1)).every((a) => a.damaged === 0)).toBe(true);
  });
});

it("người chỉ xem không xem và không sửa được", async () => {
  await save(r1);
  const id = await stay();
  const denied = [
    () => assets.getRoomAssets(viewer, r1),
    () => assets.assetCounts(viewer),
    () => assets.saveRoomAssets(viewer, { roomId: r1, version: 1, rows: [] }),
    () => assets.copyRoomAssets(viewer, { fromId: r1, toIds: [r2] }),
    () => assets.bookingAssets(viewer, id),
    () => assets.getHandover(viewer, id),
    () => assets.refreshHandover(viewer, { bookingId: id, version: 1 }),
    () => assets.checkAssets(viewer, { bookingId: id, version: 1, issues: [] }),
    () => assets.removeAssetIssue(viewer, 1),
  ];
  for (const job of denied) await expect(job()).rejects.toThrow("không có quyền");
});

it("gợi ý không trùng tên và đều có tiếng Anh; dòng tiền đền có hai thứ tiếng", () => {
  expect(new Set(SUGGESTED_ASSETS.map(([n]) => assetKey(n))).size).toBe(SUGGESTED_ASSETS.length);
  expect(SUGGESTED_ASSETS.every(([, en, n]) => en && n > 0)).toBe(true);
  expect(issueLine("LOST", { name: "Gối", nameEn: "" }, 2)).toEqual({ vi: "Bồi thường mất: Gối x2", en: "Lost item: Gối x2" });
});

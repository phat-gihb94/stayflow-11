import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingQuery } from "@/lib/booking-query";
import { addDays, addMonths } from "@/lib/dates";
import { db } from "@/lib/db";
import * as bookings from "@/server/bookings";
import * as rooms from "@/server/rooms";
import { getOverview, getTodayTasks } from "@/server/overview";
import { createActor, useTempData } from "./helpers";

useTempData("booking");

// 2027-01-04 là thứ Hai; 08 và 09 là thứ Sáu, thứ Bảy.
const MON = "2027-01-04";
const at = (day: string, time = "15:00") => vi.setSystemTime(new Date(`${day}T${time}:00+07:00`));

let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let r1: number;
let r2: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(MON);
  await db.utilityReading.deleteMany();
  await db.invoice.deleteMany();
  await db.booking.deleteMany();
  await db.cleaningLog.deleteMany();
  await db.guest.deleteMany();
  await db.room.deleteMany();
  const make = (roomNumber: string, dailyPrice: number) =>
    db.room.create({ data: { roomNumber, floor: 1, dailyPrice, weekendPrice: dailyPrice + 100_000, monthlyPrice: 8_000_000, doorCode: "1111" } });
  r1 = (await make("P101", 500_000)).id;
  r2 = (await make("P102", 600_000)).id;
});
afterEach(() => vi.useRealTimers());

const book = (over: Record<string, unknown> = {}) =>
  bookings.createBooking(admin, {
    type: "SHORT_TERM",
    source: "DIRECT",
    roomId: r1,
    checkInDate: MON,
    checkOutDate: addDays(MON, 3),
    fullName: "Emma Wilson",
    nationality: "GB",
    ...over,
  });
const load = (id: number) =>
  db.booking.findUniqueOrThrow({ where: { id }, include: { stays: { orderBy: { fromDate: "asc" } }, nights: { orderBy: { date: "asc" } }, changes: true, guests: true } });
const ref = async (id: number) => ({ id, version: (await load(id)).version });
const checkIn = async (id: number, more = {}) => bookings.checkIn(admin, { ...(await ref(id)), ...more });
// Ở đây chỉ kiểm tra lịch phòng; việc chặn trả phòng khi còn nợ có test riêng trong money.test.ts.
const checkOut = async (id: number, more = {}) => bookings.checkOut(admin, { ...(await ref(id)), acceptDebt: "1", ...more });
const long = (over = {}) => book({ type: "LONG_TERM", checkOutDate: addMonths(MON, 3), monthlyPrice: "8.000.000", depositRequired: "8.000.000", ...over });

describe("chống trùng lịch", () => {
  it("trả ngày 7 và nhận ngày 7 là hợp lệ; chồng một đêm thì bị chặn", async () => {
    await book();
    await expect(book({ checkInDate: addDays(MON, 2), checkOutDate: addDays(MON, 4) })).rejects.toThrow("không trống");
    await expect(book({ checkInDate: addDays(MON, 3), checkOutDate: addDays(MON, 5) })).resolves.toBeTruthy();
    await expect(book({ checkInDate: MON, checkOutDate: addDays(MON, 9) })).rejects.toThrow("không trống");
    await expect(book({ roomId: r2 })).resolves.toBeTruthy();
  });

  it("hai người đặt cùng lúc: chỉ một người được", async () => {
    const results = await Promise.allSettled([book(), book(), book(), book()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.booking.count()).toBe(1);
    // Đặt thất bại không để lại khách thừa.
    expect(await db.guest.count()).toBe(1);
  });

  it("phòng khóa để bảo trì thì không đặt được, và ngược lại", async () => {
    await rooms.blockRoom(admin, { roomId: r1, startDate: MON, endDate: addDays(MON, 2), reason: "Sơn lại" });
    await expect(book()).rejects.toThrow("Sơn lại");
    await expect(book({ checkInDate: addDays(MON, 2) })).resolves.toBeTruthy();
    await expect(rooms.blockRoom(admin, { roomId: r1, startDate: addDays(MON, 1), endDate: addDays(MON, 4), reason: "x" })).rejects.toThrow("không trống");
  });

  it("hủy hoặc khách không đến thì phòng trống lại", async () => {
    const a = await book();
    await bookings.cancelBooking(admin, { ...(await ref(a.id)), kind: "CANCEL", reason: "Đổi ý" });
    const b = await book();
    await bookings.cancelBooking(admin, { ...(await ref(b.id)), kind: "NO_SHOW" });
    await expect(book()).resolves.toBeTruthy();
    expect((await load(a.id)).stays).toHaveLength(0);
  });

  it("khách ở quá hạn chưa trả phòng vẫn giữ phòng đến hết đêm nay", async () => {
    const a = await book();
    await checkIn(a.id);
    at(addDays(MON, 4));
    const t = addDays(MON, 4);
    await expect(book({ checkInDate: t, checkOutDate: addDays(t, 1) })).rejects.toThrow("chưa trả phòng");
    await expect(book({ checkInDate: addDays(t, 1), checkOutDate: addDays(t, 2) })).resolves.toBeTruthy();
    const line = (await bookings.getTimeline(viewer, MON, 14)).rooms[0].stays;
    expect(line.map((s) => [s.toDate, s.overdue])).toEqual([[addDays(t, 1), true], [addDays(t, 2), false]]);
  });
});

describe("giá", () => {
  it("giá sửa tay → giá đặc biệt → giá cuối tuần → giá thường", async () => {
    await rooms.setRates(admin, { roomIds: [r1], from: "2027-01-09", to: "2027-01-09", price: "900.000", label: "Lễ" });
    const { id } = await book({ checkInDate: "2027-01-06", checkOutDate: "2027-01-11", prices: { "2027-01-06": "450.000" } });
    expect((await load(id)).nights.map((n) => n.price)).toEqual([450_000, 500_000, 600_000, 900_000, 500_000]);
  });

  it("đổi giá phòng sau này không làm đổi booking cũ; gia hạn chỉ tính giá mới cho đêm thêm", async () => {
    const { id } = await book();
    await db.room.update({ where: { id: r1 }, data: { dailyPrice: 700_000 } });
    await bookings.changeDates(admin, { ...(await ref(id)), checkOutDate: addDays(MON, 4) });
    expect((await load(id)).nights.map((n) => n.price)).toEqual([500_000, 500_000, 500_000, 700_000]);
    await bookings.changePrices(admin, { ...(await ref(id)), prices: { [MON]: "0" } });
    expect((await load(id)).nights[0].price).toBe(0);
  });

  it("đặt giá nhiều phòng, gộp lại dễ đọc, rồi xóa", async () => {
    await rooms.setRates(admin, { roomIds: [r1, r2], from: "2027-02-05", to: "2027-02-10", price: "1.200.000", label: "Tết" });
    const [group, ...rest] = await rooms.listRates(admin);
    expect(rest).toHaveLength(0);
    expect(group).toMatchObject({ from: "2027-02-05", to: "2027-02-10", rooms: ["P101", "P102"], label: "Tết" });
    await rooms.deleteRates(admin, group.ids);
    expect(await rooms.listRates(admin)).toHaveLength(0);
  });

  it("xem trước giá và báo trùng trước khi lưu", async () => {
    await book();
    const q = await bookings.quote(admin, { roomId: r1, from: MON, to: addDays(MON, 2) });
    expect(q.nights.map((n) => n.price)).toEqual([500_000, 500_000]);
    expect(q.conflict).toContain("Emma Wilson");
  });
});

describe("nhận và trả phòng", () => {
  it("đủ vòng: nhận phòng, trả phòng, chờ dọn, dọn xong", async () => {
    const { id } = await book();
    await checkIn(id, { doorCode: "2580" });
    expect((await getOverview(viewer)).rooms[0]).toMatchObject({ state: "OCCUPIED", stay: { bookingId: id, undeclared: 1 } });
    expect((await db.room.findUniqueOrThrow({ where: { id: r1 } })).doorCode).toBe("2580");
    at(addDays(MON, 3), "11:00");
    expect((await getTodayTasks(viewer)).departures).toHaveLength(1);
    await checkOut(id);
    expect((await getOverview(viewer)).rooms[0].state).toBe("DIRTY");
    expect((await load(id)).guests[0].leftAt).not.toBeNull();
    await rooms.markClean(admin, r1);
    expect((await getOverview(viewer)).rooms[0].state).toBe("READY");
  });

  it("không nhận phòng khi chưa tới ngày, khách trước còn ở, hoặc phòng chưa dọn", async () => {
    const early = await book({ checkInDate: addDays(MON, 1), checkOutDate: addDays(MON, 2), roomId: r2 });
    await expect(checkIn(early.id)).rejects.toThrow("Chưa tới ngày");
    const a = await book();
    const b = await book({ checkInDate: addDays(MON, 3), checkOutDate: addDays(MON, 5) });
    await checkIn(a.id);
    at(addDays(MON, 3), "14:00");
    await expect(checkIn(b.id)).rejects.toThrow("chưa trả phòng");
    await checkOut(a.id);
    await expect(checkIn(b.id)).rejects.toThrow("chưa dọn");
    await checkIn(b.id, { acceptDirty: "1" });
    expect((await load(b.id)).status).toBe("CHECKED_IN");
  });

  it("trả sớm phải xác nhận, bỏ các đêm còn lại và mở phòng", async () => {
    const { id } = await book();
    await checkIn(id);
    at(addDays(MON, 1));
    await expect(checkOut(id)).rejects.toThrow("trả sớm 2 đêm");
    expect((await load(id)).status).toBe("CHECKED_IN");
    await checkOut(id, { acceptEarly: "1" });
    const b = await load(id);
    expect([b.checkOutDate, b.nights.length, b.stays[0].toDate]).toEqual([addDays(MON, 1), 1, addDays(MON, 1)]);
    await expect(book({ checkInDate: addDays(MON, 1), checkOutDate: addDays(MON, 3) })).resolves.toBeTruthy();
  });

  it("đi ngay trong ngày đến vẫn tính 1 đêm", async () => {
    const { id } = await book();
    await checkIn(id);
    await checkOut(id, { acceptEarly: "1" });
    expect((await load(id)).nights).toHaveLength(1);
  });

  it("ở quá hạn: gia hạn để tính tiền, hoặc xác nhận không tính", async () => {
    const { id } = await book();
    await checkIn(id);
    at(addDays(MON, 4));
    await expect(checkOut(id)).rejects.toThrow("quá 1 đêm");
    await bookings.changeDates(admin, { ...(await ref(id)), checkOutDate: addDays(MON, 4) });
    await checkOut(id);
    expect((await load(id)).nights).toHaveLength(4);
  });

  it("bấm nhầm nhận phòng thì hoàn tác được, trừ khi đã khai báo", async () => {
    const { id } = await long();
    await checkIn(id, { electric: "100", water: "10" });
    await bookings.undoCheckIn(admin, await ref(id));
    const b = await load(id);
    expect([b.status, b.guests[0].arrivedAt, await db.utilityReading.count()]).toEqual(["CONFIRMED", null, 0]);
    await checkIn(id, { electric: "100", water: "10" });
    await db.bookingGuest.updateMany({ data: { declaredAt: new Date() } });
    await expect(bookings.undoCheckIn(admin, await ref(id))).rejects.toThrow("không hoàn tác");
  });

  it("hai người bấm cùng lúc: người sau được báo dữ liệu đã đổi", async () => {
    const { id } = await book();
    const same = await ref(id);
    const results = await Promise.allSettled([bookings.checkIn(admin, same), bookings.checkIn(admin, same)]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("dài hạn", () => {
  it("từ 1 tháng, cọc thấp phải xác nhận, nhận và trả phòng phải có chỉ số", async () => {
    await expect(long({ checkOutDate: addDays(MON, 20) })).rejects.toThrow("Dài hạn từ 1 tháng");
    await expect(long({ depositRequired: "1.000.000" })).rejects.toThrow("cọc thấp hơn");
    const { id } = await long({ depositRequired: "1.000.000", acceptLowDeposit: "1" });
    expect((await load(id)).nights).toHaveLength(0);
    await expect(checkIn(id)).rejects.toMatchObject({ fieldErrors: { electric: expect.any(String), water: expect.any(String) } });
    expect((await load(id)).status).toBe("CONFIRMED");
    await checkIn(id, { electric: "1200,5", water: "85" });
    at(addMonths(MON, 3));
    await expect(checkOut(id, { electric: "1100", water: "90" })).rejects.toThrow("nhỏ hơn lần ghi trước");
    await checkOut(id, { electric: "1500", water: "99" });
    expect((await db.utilityReading.findMany({ orderBy: { id: "asc" } })).map((r) => [r.kind, r.electric])).toEqual([["MOVE_IN", 1200.5], ["MOVE_OUT", 1500]]);
  });
});

describe("chuyển phòng", () => {
  it("khách đang ở: tách thành hai đoạn, phòng cũ chờ dọn và bán lại được", async () => {
    const { id } = await book();
    await checkIn(id);
    at(addDays(MON, 1));
    await bookings.moveRoom(admin, { ...(await ref(id)), roomId: r2, useNewPrice: "1" });
    const b = await load(id);
    expect(b.stays.map((s) => [s.roomId, s.fromDate, s.toDate])).toEqual([[r1, MON, addDays(MON, 1)], [r2, addDays(MON, 1), addDays(MON, 3)]]);
    expect([b.roomId, ...b.nights.map((n) => n.price)]).toEqual([r2, 500_000, 600_000, 600_000]);
    const [a, c] = (await getOverview(viewer)).rooms;
    expect([a.state, c.state]).toEqual(["DIRTY", "OCCUPIED"]);
    await expect(book({ checkInDate: addDays(MON, 1), checkOutDate: addDays(MON, 3) })).resolves.toBeTruthy();
    // Trả sớm ngay ngày chuyển: phòng mới vẫn giữ đêm nay, phòng cũ không đổi.
    await checkOut(id, { acceptEarly: "1" });
    expect((await load(id)).stays.map((s) => s.toDate)).toEqual([addDays(MON, 1), addDays(MON, 2)]);
  });

  it("không chuyển vào phòng mà khách cũ chưa trả trong ngày đổi khách", async () => {
    const old = await book({ roomId: r2, checkOutDate: addDays(MON, 1) });
    const { id } = await book();
    await checkIn(old.id);
    await checkIn(id);
    at(addDays(MON, 1), "10:00");
    await expect(bookings.moveRoom(admin, { ...(await ref(id)), roomId: r2 })).rejects.toThrow("chưa trả phòng P102");
  });

  it("khách chưa đến: đổi cả booking, giữ giá cũ, và không chuyển vào phòng bận", async () => {
    const a = await book();
    const b = await book({ roomId: r2 });
    await expect(bookings.moveRoom(admin, { ...(await ref(a.id)), roomId: r2 })).rejects.toThrow("không trống");
    await bookings.cancelBooking(admin, { ...(await ref(b.id)), kind: "CANCEL" });
    await bookings.moveRoom(admin, { ...(await ref(a.id)), roomId: r2 });
    const moved = await load(a.id);
    expect([moved.stays.length, moved.stays[0].roomId, moved.nights[0].price]).toEqual([1, r2, 500_000]);
  });
});

describe("quyền", () => {
  it("người chỉ xem bị chặn mọi thao tác và không nhận mã cửa, ghi chú", async () => {
    const { id } = await book({ notes: "GHICHU-RIENG", phone: "0911222333" });
    const r = { ...(await ref(id)), roomId: r2, checkOutDate: addDays(MON, 5), kind: "CANCEL", prices: {} };
    const denied = "không có quyền";
    for (const f of [bookings.createBooking, bookings.updateBooking, bookings.changePrices, bookings.changeDates, bookings.moveRoom, bookings.cancelBooking, bookings.checkIn, bookings.checkOut, bookings.undoCheckIn, bookings.quote, rooms.updateRoom, rooms.blockRoom, rooms.setRates])
      await expect(f(viewer, r)).rejects.toThrow(denied);
    for (const f of [rooms.unblockRoom, rooms.markClean, rooms.markDirty, bookings.readContract]) await expect(f(viewer, r1)).rejects.toThrow(denied);
    await expect(bookings.saveContract(viewer, id, Buffer.from("%PDF-"))).rejects.toThrow(denied);
    for (const f of [rooms.listRooms, rooms.listRates, rooms.listCleaning, bookings.roomOptions]) await expect(f(viewer)).rejects.toThrow(denied);
    const seen = JSON.stringify([await bookings.getBooking(viewer, id), await bookings.listBookings(viewer, bookingQuery({ loc: "tat-ca" })), await bookings.getTimeline(viewer, MON, 30), await getTodayTasks(viewer)]);
    expect(seen).toContain("Emma Wilson");
    expect(seen).not.toMatch(/GHICHU-RIENG|0911222333|1111/);
    expect((await bookings.getBooking(admin, id))!.room.doorCode).toBe("1111");
  });
});

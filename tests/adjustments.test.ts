import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingQuery } from "@/lib/booking-query";
import { addDays, addMonths } from "@/lib/dates";
import { db } from "@/lib/db";
import { needsReminder, permitLeft } from "@/lib/stay-permit";
import { personStays, roomStays } from "@/lib/stays";
import * as bookings from "@/server/bookings";
import { getGuest, listInHouse } from "@/server/guests";
import { exportHistory, listHistory } from "@/server/history";
import { careCounts } from "@/server/maintenance";
import * as notes from "@/server/notes";
import { getOverview, getStayingVisitors, getTodayTasks } from "@/server/overview";
import { listPermits, markReminded } from "@/server/permits";
import { readMeterPhoto } from "@/server/readings";
import { blockRoom, getRoomBoard } from "@/server/rooms";
import { getSettings, saveSettings } from "@/server/settings";
import * as visitors from "@/server/visitors";
import { createActor, useTempData } from "./helpers";

const root = useTempData("adjustments");
const MON = "2027-01-04";
const at = (day: string, time = "15:00") => vi.setSystemTime(new Date(`${day}T${time}:00+07:00`));
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let r1: number;
let r2: number;
let photo: Buffer;
const stored = (folder: string) => {
  const dir = fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.parentPath.split(path.sep).includes(folder));
  return dir.length;
};

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
  photo = await sharp({ create: { width: 60, height: 40, channels: 3, background: "#888" } }).jpeg().toBuffer();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(MON);
  await db.utilityReading.deleteMany();
  await db.invoice.deleteMany();
  await db.visitor.deleteMany();
  await db.booking.deleteMany();
  await db.guest.deleteMany();
  await db.room.deleteMany();
  await db.note.deleteMany();
  await db.setting.update({ where: { id: 1 }, data: { codePrefixes: "{}", permitRemindDays: "14,7,3" } });
  const make = (roomNumber: string, floor: number, dailyPrice: number) =>
    db.room.create({ data: { roomNumber, floor, dailyPrice, weekendPrice: dailyPrice + 100_000, monthlyPrice: 8_000_000 } });
  r1 = (await make("P101", 1, 500_000)).id;
  r2 = (await make("P201", 2, 600_000)).id;
});
afterEach(() => vi.useRealTimers());

const book = async (over: Record<string, unknown> = {}) =>
  (await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId: r1, checkInDate: MON, checkOutDate: addDays(MON, 3), fullName: "Emma Wilson", nationality: "GB", ...over })).id;
const load = (id: number) => db.booking.findUniqueOrThrow({ where: { id } });
const ref = async (id: number) => ({ id, version: (await load(id)).version });
const enter = async (id: number, more = {}, meters = {}) => bookings.checkIn(admin, { ...(await ref(id)), ...more }, meters);
const long = () => book({ type: "LONG_TERM", checkOutDate: addMonths(MON, 3), monthlyPrice: "8.000.000", depositRequired: "8.000.000" });

describe("mã đặt phòng", () => {
  const save = async (codePrefixes?: object, permitRemindDays?: string[]) => {
    const s = await getSettings(admin);
    return saveSettings(admin, {
      version: String((await db.setting.findUniqueOrThrow({ where: { id: 1 } })).version), propertyName: "Nhà 11", propertyAddress: "", checkInTime: "14:00", checkOutTime: "12:00", weekendDays: ["5", "6"],
      oddMonthTiers: s.oddMonthTiers.map((t) => ({ maxNights: String(t.maxNights), percent: String(t.percent) })),
      bankBin: "", bankAccountNo: "", bankAccountName: "", electricUnitPrice: "", waterUnitPrice: "", idPhotoRetentionMonths: "36", taxThreshold: "1.000.000.000", codePrefixes, permitRemindDays,
    });
  };
  it("theo ký tự của từng nguồn, booking cũ giữ mã cũ", async () => {
    const old = await book();
    expect((await load(old)).code).toMatch(/^SF2701-/);
    await save({ AGODA: "ag", AIRBNB: "" });
    expect((await getSettings(admin)).codePrefixes).toMatchObject({ AGODA: "AG", AIRBNB: "SF", DIRECT: "SF" });
    const [a, b] = [await book({ source: "AGODA", roomId: r2 }), await book({ source: "AIRBNB", roomId: r2, checkInDate: addDays(MON, 5), checkOutDate: addDays(MON, 6) })];
    expect((await load(a)).code).toMatch(/^AG2701-/);
    expect((await load(b)).code).toMatch(/^SF2701-/);
    expect((await load(b)).code).not.toBe((await load(old)).code);
    expect((await load(old)).code).toMatch(/^SF2701-/);
  });
  it("chặn ký tự sai và mốc nhắc sai thứ tự", async () => {
    for (const bad of ["A", "ABCDE", "Đặt", "A1", "MAU"]) await expect(save({ AGODA: bad })).rejects.toMatchObject({ fieldErrors: { "codePrefixes.AGODA": expect.any(String) } });
    await expect(save(undefined, ["7", "14", "3"])).rejects.toMatchObject({ fieldErrors: { "permitRemindDays.1": expect.any(String) } });
    await save(undefined, ["20", "10", "5"]);
    expect((await getSettings(admin)).permitRemindDays).toEqual([20, 10, 5]);
  });
});

describe("các tab đặt phòng", () => {
  it("chia đúng tab; mã OTA chỉ quản lý tìm được", async () => {
    const today = await book({ source: "AGODA", externalId: "AGD-7788" });
    const later = await book({ roomId: r2, checkInDate: addDays(MON, 2), checkOutDate: addDays(MON, 4), fullName: "Kim Minsoo", nationality: "KR" });
    const ids = async (actor: typeof admin, loc: string, q = "", kq = "") => (await bookings.listBookings(actor, bookingQuery({ loc, q, kq }))).rows.map((b) => b.id);
    expect(await ids(admin, "nhan-phong")).toEqual([today]);
    expect(await ids(admin, "sap-den")).toEqual([later]);
    expect(await bookings.countWaiting(viewer)).toBe(1);
    expect(await ids(admin, "tat-ca", "agd-7788")).toEqual([today]);
    expect(await ids(viewer, "tat-ca", "agd-7788")).toEqual([]);
    expect(JSON.stringify(await bookings.listBookings(viewer, bookingQuery({ loc: "tat-ca" })))).not.toContain("AGD-7788");
    at(addDays(MON, 2));
    expect(await ids(admin, "nhan-phong")).toEqual([today, later]);
    await enter(later);
    await bookings.cancelBooking(admin, { ...(await ref(today)), reason: "Khách đổi ý", kind: "CANCEL" });
    expect(await ids(admin, "dang-o")).toEqual([later]);
    expect(await ids(admin, "lich-su")).toEqual([today]);
    expect(await ids(admin, "lich-su", "", "da-tra")).toEqual([]);
    expect(await ids(admin, "lich-su", "", "da-huy")).toEqual([today]);
  });

  it("khách đến sớm: dời ngày nhận về hôm nay, tính thêm đêm, không đè khách khác", async () => {
    const id = await book({ checkInDate: addDays(MON, 2), checkOutDate: addDays(MON, 4) });
    await expect(bookings.arriveEarly(viewer, await ref(id))).rejects.toThrow("không có quyền");
    await bookings.arriveEarly(admin, await ref(id));
    expect(await load(id)).toMatchObject({ checkInDate: MON, checkOutDate: addDays(MON, 4) });
    expect(await db.bookingNight.count({ where: { bookingId: id } })).toBe(4);
    await expect(bookings.arriveEarly(admin, await ref(id))).rejects.toThrow("đã tới ngày");
    await enter(id);
    const next = await book({ checkInDate: addDays(MON, 4), checkOutDate: addDays(MON, 6) });
    await expect(bookings.arriveEarly(admin, await ref(next))).rejects.toThrow("không trống");
  });
});

describe("nhận phòng", () => {
  it("lưu ghi chú và ảnh đồng hồ; hoàn tác thì ảnh cũng mất", async () => {
    const id = await long();
    const before = stored("meters");
    await expect(enter(id, {}, { electric: photo })).rejects.toThrow();
    expect(stored("meters")).toBe(before);
    await enter(id, { electric: "120", water: "8", notes: "Mang theo mèo" }, { electric: photo, water: photo });
    expect((await load(id)).notes).toBe("Mang theo mèo");
    const r = await db.utilityReading.findFirstOrThrow({ where: { bookingId: id } });
    expect(await readMeterPhoto(admin, r.id, "water")).toBeInstanceOf(Buffer);
    await expect(readMeterPhoto(viewer, r.id, "water")).rejects.toThrow("không có quyền");
    expect(stored("meters")).toBe(before + 2);
    await bookings.undoCheckIn(admin, await ref(id));
    expect(stored("meters")).toBe(before);
    await enter(id, { electric: "120", water: "8" });
    expect((await load(id)).notes).toBe("Mang theo mèo");
  });
});

describe("số đêm đã ở", () => {
  const time = (d: string) => new Date(`${d}T15:00:00+07:00`);
  const segments = [
    { roomNumber: "P101", fromDate: "2027-01-04", toDate: "2027-01-06" },
    { roomNumber: "P201", fromDate: "2027-01-06", toDate: "2027-01-10" },
  ];
  const stay = { status: "CHECKED_OUT", actualCheckInAt: time("2027-01-04"), actualCheckOutAt: time("2027-01-10"), checkOutDate: "2027-01-10" };
  it("tách theo phòng, đang ở chỉ đếm tới hôm nay, quá ngày thì đếm tới ngày trả thật", () => {
    expect(roomStays(segments, stay, "2027-02-01").map((r) => [r.roomNumber, r.nights, r.current])).toEqual([["P101", 2, false], ["P201", 4, false]]);
    expect(roomStays(segments, { ...stay, status: "CHECKED_IN", actualCheckOutAt: null }, "2027-01-07").map((r) => [r.nights, r.current])).toEqual([[2, false], [1, true]]);
    expect(roomStays(segments, { ...stay, actualCheckOutAt: time("2027-01-12") }, "2027-02-01")[1]).toMatchObject({ to: "2027-01-12", nights: 6 });
  });
  it("người vào sau, đi trước thì ít đêm hơn", () => {
    const all = roomStays(segments, stay, "2027-02-01");
    expect(personStays(all, stay, { arrivedAt: time("2027-01-07"), leftAt: time("2027-01-09") })).toEqual([{ roomNumber: "P201", from: "2027-01-07", to: "2027-01-09", nights: 2, current: false }]);
    expect(personStays(all, stay, { arrivedAt: null, leftAt: null })).toEqual([]);
  });
});

describe("khách đang ở và lịch sử", () => {
  it("xếp theo phòng, lọc theo phòng, tháng, tên và có người đến thăm", async () => {
    const a = await book({ roomId: r2, fullName: "Trần Thị Mẫu", nationality: "VN" });
    const b = await book();
    await enter(a);
    await enter(b);
    await visitors.addVisitor(admin, { bookingId: a, fullName: "Lê Văn Tám", idType: "CCCD", idNumber: "001099000123" });
    expect((await listInHouse(admin)).map((r) => [r.roomNumber, r.guests.map((g) => g.fullName)])).toEqual([["P101", ["Emma Wilson"]], ["P201", ["Trần Thị Mẫu"]]]);
    expect(await listInHouse(admin, "p201")).toHaveLength(1);
    await expect(listInHouse(viewer)).rejects.toThrow("không có quyền");

    at(addDays(MON, 3), "10:00");
    await bookings.checkOut(admin, { ...(await ref(a)), acceptDebt: "1" });
    const rooms = async (f = {}) => (await listHistory(admin, f)).map((r) => r.roomNumber);
    expect((await rooms()).sort()).toEqual(["P101", "P201"]);
    expect(await rooms({ room: "P201" })).toEqual(["P201"]);
    expect(await rooms({ q: "le van tam" })).toEqual(["P201"]);
    expect(await rooms({ q: "tran thi" })).toEqual(["P201"]);
    expect(await rooms({ month: "2026-12" })).toEqual([]);
    expect(await rooms({ month: "2027-01" })).toHaveLength(2);
    const [row] = await listHistory(admin, { room: "P201" });
    expect(row).toMatchObject({ nights: 3, current: false, visitors: [{ fullName: "Lê Văn Tám" }] });
    expect((await getGuest(admin, row.guests[0].id))!.stays[0]).toMatchObject({ bookingId: a, rooms: [{ roomNumber: "P201", nights: 3 }] });
    expect((await exportHistory(admin, {})).length).toBeGreaterThan(1000);
    await expect(listHistory(viewer)).rejects.toThrow("không có quyền");
  });
});

describe("người đến thăm có ảnh giấy tờ", () => {
  const who = { fullName: "Lê Văn Tám", idType: "CCCD", idNumber: "001099000123" };
  it("lưu, dùng lại ảnh cũ, xóa; người chỉ xem không mở được", async () => {
    const id = await book();
    await enter(id);
    await visitors.addVisitor(admin, { bookingId: id, ...who, phone: "0900000001" }, { front: photo });
    await visitors.addVisitor(admin, { bookingId: id, ...who, phone: "0900000002" });
    const [again, first] = await visitors.visitorsOf(admin, id);
    expect(again).toMatchObject({ hasFront: true, hasBack: false });
    expect(JSON.stringify(again)).not.toContain("Path");
    await visitors.deleteVisitorPhotos(admin, first.id);
    expect(await visitors.readVisitorPhoto(admin, first.id, "truoc")).toBeNull();
    expect(await visitors.readVisitorPhoto(admin, again.id, "truoc")).toBeInstanceOf(Buffer);
    await expect(visitors.readVisitorPhoto(viewer, again.id, "truoc")).rejects.toThrow("không có quyền");
    await expect(visitors.readVisitorPapers(viewer, { front: photo })).rejects.toThrow("không có quyền");
    expect(await visitors.knownVisitors(admin)).toEqual([expect.objectContaining({ ...who, phone: "0900000002" })]);
    await visitors.saveVisitorPhotos(admin, first.id, { back: photo });
    expect((await visitors.visitorsOf(admin, id))[1]).toMatchObject({ hasFront: false, hasBack: true });
    expect(await visitors.visitorsWithExpiredPhotos(admin)).toEqual([]);
    at("2030-02-01");
    expect(await visitors.visitorsWithExpiredPhotos(admin)).toHaveLength(2);
  });
  it("nhắc khi khuya hoặc sang ngày mà chưa ghi giờ ra", async () => {
    const id = await book();
    await enter(id);
    await visitors.addVisitor(admin, { bookingId: id, ...who });
    expect(await getStayingVisitors(admin)).toEqual([]);
    at(MON, "22:30");
    expect(await getStayingVisitors(admin)).toHaveLength(1);
    expect(await getStayingVisitors(viewer)).toEqual([]);
    at(addDays(MON, 1), "08:00");
    const [v] = await getStayingVisitors(admin);
    await visitors.visitorLeft(admin, v.id);
    expect(await getStayingVisitors(admin)).toEqual([]);
  });
});

describe("nhắc gia hạn tạm trú", () => {
  it("chia mức theo các mốc", () => {
    const level = (days: number) => permitLeft(addDays(MON, days), MON).level;
    expect([15, 14, 8, 7, 4, 3, 0, -1].map(level)).toEqual(["ok", "soon", "soon", "high", "high", "urgent", "urgent", "late"]);
  });
  it("nhắc rồi thì đợi mốc sau; quá hạn nhắc mỗi ngày; có hạn mới thì tính lại", () => {
    const expiry = "2027-01-20";
    const need = (day: string, remindedDay: string | null = null, over = {}) => needsReminder({ expiry, checkOut: "2027-03-01", day, remindedDay, remindedFor: remindedDay && expiry, ...over });
    expect(need("2027-01-05")).toBe(false);
    expect(need("2027-01-06")).toBe(true);
    expect(need("2027-01-10", "2027-01-06")).toBe(false);
    expect(need("2027-01-13", "2027-01-06")).toBe(true);
    expect(need("2027-01-22", "2027-01-21")).toBe(true);
    expect(need("2027-01-22", "2027-01-22")).toBe(false);
    expect(need("2027-01-10", "2027-01-06", { remindedFor: "2026-12-30" })).toBe(true);
    expect(need("2027-01-18", null, { checkOut: "2027-01-20" })).toBe(false);
  });
  it("ghi lại đã nhắc và lời nhắc đúng tên, phòng, ngày", async () => {
    const id = await book({ checkOutDate: addDays(MON, 20), fullName: "Kim Minsoo", nationality: "KR" });
    await enter(id);
    const { primaryGuestId } = await load(id);
    await db.guest.update({ where: { id: primaryGuestId }, data: { residencePermitExpiry: addDays(MON, 6) } });
    const [row] = await listPermits(admin);
    expect(row).toMatchObject({ remind: true, reminded: null, leaving: false, left: { level: "high" } });
    expect(row.message).toMatch(/Kim Minsoo \(Room P101\)[\s\S]*10 January 2027[\s\S]*10\/01\/2027/);
    await expect(markReminded(viewer, row.id)).rejects.toThrow("không có quyền");
    await markReminded(admin, row.id);
    expect((await listPermits(admin))[0]).toMatchObject({ remind: false, reminded: { day: MON, by: "sep" } });
    expect((await getTodayTasks(admin)).permits[0]).toMatchObject({ remindedDay: MON });
    at(addDays(MON, 3));
    expect((await listPermits(admin))[0]).toMatchObject({ remind: true, left: { level: "urgent" } });
    await db.guest.update({ where: { id: primaryGuestId }, data: { residencePermitExpiry: addDays(MON, 60) } });
    expect((await listPermits(admin))[0]).toMatchObject({ remind: false, reminded: null });
  });
});

describe("ghi chú chung", () => {
  it("quản lý viết, sửa, xong, xóa; người chỉ xem chỉ đọc", async () => {
    await notes.addNote(admin, { content: "Thợ nước tới thứ Ba" });
    const [n] = (await notes.listNotes(viewer)).open;
    for (const act of [() => notes.addNote(viewer, { content: "x" }), () => notes.editNote(viewer, { id: n.id, version: 1, content: "x" }), () => notes.toggleNote(viewer, n.id, true), () => notes.deleteNote(viewer, n.id)]) await expect(act()).rejects.toThrow("không có quyền");
    await notes.editNote(admin, { id: n.id, version: n.version, content: "Thợ nước tới thứ Tư" });
    await expect(notes.editNote(admin, { id: n.id, version: n.version, content: "Cũ" })).rejects.toThrow();
    await notes.toggleNote(admin, n.id, true);
    expect(await notes.listNotes(viewer)).toMatchObject({ open: [], done: [{ content: "Thợ nước tới thứ Tư", doneBy: { fullName: "sep" } }] });
    await notes.deleteNote(admin, n.id);
    expect((await notes.listNotes(viewer)).done).toEqual([]);
    await expect(notes.addNote(admin, { content: "  " })).rejects.toThrow();
  });
});

describe("phòng đã đặt trước ở Tổng quan", () => {
  it("phòng trống có lượt đặt gần nhất thì đánh dấu; đang ở thì chỉ ghi lượt tiếp theo", async () => {
    const later = await book({ checkInDate: addDays(MON, 60), checkOutDate: addDays(MON, 62), fullName: "Khách sau" });
    const soon = await book({ type: "LONG_TERM", checkInDate: addDays(MON, 5), checkOutDate: addDays(MON, 50), monthlyPrice: "8.000.000", depositRequired: "8.000.000", fullName: "Khách trước" });
    const board = async () => {
      const { rooms, stats } = await getOverview(viewer);
      return { p101: rooms[0], p201: rooms[1], stats };
    };
    let b = await board();
    expect(b.p101).toMatchObject({ state: "READY", reserved: true, next: { bookingId: soon, type: "LONG_TERM", guestName: "Khách trước", checkInDate: addDays(MON, 5), due: false } });
    expect(b.p201).toMatchObject({ reserved: false, next: null });
    expect(b.stats).toMatchObject({ ready: 1, reserved: 1 });
    await bookings.cancelBooking(admin, { ...(await ref(soon)), kind: "CANCEL" });
    expect((await board()).p101.next).toMatchObject({ bookingId: later });
    await enter(await book());
    b = await board();
    expect(b.p101).toMatchObject({ state: "OCCUPIED", reserved: false, next: { bookingId: later } });
    expect(b.stats).toMatchObject({ ready: 1, reserved: 0, shortTerm: 1 });
    // Đổi giá phòng: khách đang ở giữ giá cũ, phòng trống hiện giá mới.
    await db.room.updateMany({ data: { dailyPrice: 900_000 } });
    b = await board();
    expect(b.p101.stay).toMatchObject({ paying: { price: 500_000, unit: "đêm" } });
    expect(b.p201).toMatchObject({ tonight: { price: 900_000 }, monthlyPrice: 8_000_000 });
    await book({ roomId: r2 });
    expect((await board()).p201).toMatchObject({ reserved: true, next: { due: true, late: false } });
    at(addDays(MON, 1));
    expect((await board()).p201.next).toMatchObject({ late: true });
  });
});

describe("ngôi nhà ở Phòng và giá", () => {
  it("giá đêm nay, giá khách đang trả, phòng khóa và số việc", async () => {
    const id = await book();
    await enter(id);
    await db.room.update({ where: { id: r1 }, data: { dailyPrice: 700_000 } });
    await blockRoom(admin, { roomId: r2, startDate: MON, endDate: addDays(MON, 2), reason: "Sửa ống nước" });
    const [p101, p201] = await getRoomBoard(admin);
    expect(p101).toMatchObject({ tonight: { price: 700_000 }, block: null, stay: { bookingId: id, paying: { price: 500_000, unit: "đêm" } } });
    expect(p201).toMatchObject({ block: { endDate: addDays(MON, 2), reason: "Sửa ống nước" }, stay: undefined });
    expect((await getRoomBoard(admin, "2027-01-08"))[0].tonight).toMatchObject({ price: 600_000 });
    await expect(getRoomBoard(viewer)).rejects.toThrow("không có quyền");
    expect((await careCounts(admin)).dirty).toBe(0);
    await expect(careCounts(viewer)).rejects.toThrow("không có quyền");
  });
});

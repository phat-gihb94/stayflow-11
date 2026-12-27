import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { unzipSync, strFromU8 } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays, addMonths, formatDay, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { COUNTRY_GROUPS } from "@/lib/countries";
import { portalNation } from "@/lib/portal";
import { declarationDeadline, missingForDeclaration } from "@/lib/declaration";
import { uploadsDir } from "@/lib/paths";
import { toCsv, toXlsx } from "@/lib/sheet";
import { saveContract, readContract } from "@/server/bookings";
import * as declarations from "@/server/declarations";
import * as guests from "@/server/guests";
import { createActor, useTempData } from "./helpers";

useTempData("guests");
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let roomId: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
  roomId = (await db.room.create({ data: { roomNumber: "P101", floor: 1, dailyPrice: 1, weekendPrice: 1, monthlyPrice: 1 } })).id;
});

let n = 0;
async function stay(fullName: string, nationality: string, over: Record<string, unknown> = {}, booking: Record<string, unknown> = {}) {
  const guest = await db.guest.create({ data: { fullName, nationality, idType: nationality === "VN" ? "CCCD" : "PASSPORT", ...over } });
  const b = await db.booking.create({
    data: {
      code: `T${++n}`, roomId, primaryGuestId: guest.id, type: "SHORT_TERM", status: "CHECKED_IN",
      checkInDate: today(), checkOutDate: addDays(today(), 2), guests: { create: { guestId: guest.id, arrivedAt: new Date() } }, ...booking,
    },
    include: { guests: true },
  });
  return { guest, booking: b, stayId: b.guests[0].id };
}
const uploads = () => (fs.existsSync(uploadsDir()) ? fs.readdirSync(uploadsDir(), { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length : 0);

describe("hạn khai báo", () => {
  const vn = (time: string) => new Date(`2027-01-04T${time}:00+07:00`);
  it("khách nước ngoài: ngay khi đến; khách Việt: 23h, hoặc 8h sáng hôm sau", () => {
    expect(declarationDeadline("KR", vn("15:00"))).toEqual(vn("15:00"));
    expect(declarationDeadline("VN", vn("15:00"))).toEqual(vn("23:00"));
    expect(declarationDeadline("VN", vn("22:59"))).toEqual(vn("23:00"));
    expect(declarationDeadline("VN", vn("23:30"))).toEqual(new Date("2027-01-05T08:00:00+07:00"));
    expect(declarationDeadline("VN", vn("00:30"))).toEqual(vn("23:00"));
  });
  it("nêu đủ thông tin còn thiếu", () => {
    const g = { fullName: "A", gender: null, dateOfBirth: null, nationality: "KR", idNumber: "", residencePermitExpiry: null };
    expect(missingForDeclaration(g)).toEqual(["ngày sinh", "số hộ chiếu", "giới tính", "thời hạn tạm trú"]);
    expect(missingForDeclaration({ ...g, nationality: "VN", dateOfBirth: "1990-01-01", idNumber: "1" })).toEqual([]);
  });
});

describe("file tải lên cổng Bộ Công an", () => {
  const read = (file: Uint8Array, n: number) => {
    const parts = unzipSync(file);
    const cells = [...strFromU8(parts[`xl/worksheets/sheet${n}.xml`]).matchAll(/<c r="([A-Z]+\d+)"[^>]*><is><t[^>]*>([^<]*)</g)];
    return { names: [...strFromU8(parts["xl/workbook.xml"]).matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]), cell: Object.fromEntries(cells.map((m) => [m[1], m[2]])) };
  };

  it("khách Việt: đúng sheet, đúng dòng, đúng mã", async () => {
    const an = await stay("Trần An", "VN", { gender: "MALE", dateOfBirth: "1999-02-10", idNumber: "034 099 009 984", phone: "0912345678" });
    const thieu = await stay("Thiếu Ngày Sinh", "VN", { gender: "MALE", idNumber: "034099009985" });
    const reasons = { [an.stayId]: "2 - Công tác" };
    await expect(declarations.exportForPortal(admin, "viet-nam", [an.stayId, thieu.stayId], reasons)).rejects.toThrow("Thiếu Ngày Sinh cần bổ sung ngày sinh");
    await expect(declarations.exportForPortal(admin, "viet-nam", [an.stayId])).rejects.toThrow("lý do cư trú");
    await expect(declarations.exportForPortal(admin, "nuoc-ngoai", [an.stayId])).rejects.toThrow("đã thay đổi");
    await expect(declarations.exportForPortal(admin, "viet-nam", [])).rejects.toThrow("Chưa chọn");
    const { names, cell } = read(await declarations.exportForPortal(admin, "viet-nam", [an.stayId], reasons), 1);
    expect(names).toEqual(["DS_KHACH_VIET_NAM_LUU_TRU", "TINH_THANH", "PHUONG_XA", "DANH_MUC"]);
    expect(cell).toMatchObject({ B2: "HỌ TÊN (*)", S2: "GHI CHÚ", A4: "[EXAMPLE]", B5: "Trần An", C5: "10/02/1999", D5: "M - Nam", E5: "VNM - Viet Nam", F5: "1 - Thẻ CCCD", H5: "034099009984", I5: "0912345678", N5: formatDay(today()), O5: formatDay(addDays(today(), 2)), P5: "P101", Q5: "2 - Công tác" });
    await db.booking.deleteMany();
  });

  it("khách nước ngoài: đúng sheet, mã nước riêng của cổng, đánh dấu cả nhóm", async () => {
    const full = { gender: "FEMALE", dateOfBirth: "1990-01-05", residencePermitExpiry: "2027-03-01" };
    const de = await stay("Anna Muller", "DE", { ...full, idNumber: "c01x00t47" });
    const kr = await stay("Kim", "KR", { ...full, idNumber: "M1234" });
    const ids = [de.stayId, kr.stayId];
    const { names, cell } = read(await declarations.exportForPortal(admin, "nuoc-ngoai", ids), 2);
    expect(names).toEqual(["Lookup", "KBTT"]);
    expect(cell).toMatchObject({ B3: "[TEST] SAMPLE", B4: "Anna Muller", C4: "05/01/1990", D4: "D - Ngày", E4: "F - Nữ", F4: "D - Germany", G4: "C01X00T47", H4: "P101", I4: formatDay(today()), J4: formatDay(addDays(today(), 2)), K4: "", L4: "01/03/2027", F5: "KOR - Korea (South)" });
    await declarations.markManyDeclared(admin, ids);
    expect(await declarations.listDeclarations(admin, "nuoc-ngoai", false)).toHaveLength(0);
    await expect(declarations.markManyDeclared(admin, ids)).rejects.toThrow("đã được đánh dấu");
    await db.booking.deleteMany();
  });

  it("nêu rõ những gì cổng không nhận", () => {
    const g = { fullName: "A", gender: "OTHER", dateOfBirth: "1990-01-01", nationality: "VN", idType: "CCCD", idNumber: "123", residencePermitExpiry: null };
    expect(declarations.portalProblems(g).join()).toMatch(/Nam hoặc Nữ.*12 chữ số/);
    // Mọi nước trong app mà cổng không có thì phải báo, không được xuất ô trống.
    const missing = COUNTRY_GROUPS.flatMap((c) => c.codes).filter((c) => !portalNation(c));
    expect(missing.sort()).toEqual(["HK", "MO"]);
  });
});

describe("khai báo lưu trú", () => {
  it("tách hai nhóm, cảnh báo ngay với khách nước ngoài, đánh dấu và bỏ đánh dấu", async () => {
    const kr = await stay("Kim", "KR");
    await stay("An", "VN");
    const [d, ...rest] = await declarations.listDeclarations(admin, "nuoc-ngoai", false);
    expect(rest).toHaveLength(0);
    expect(d).toMatchObject({ late: true, guest: { fullName: "Kim" } });
    expect(await declarations.pendingCounts(viewer)).toEqual({ foreign: 1, vietnamese: 1 });
    await declarations.markDeclared(admin, kr.stayId, "XN-1");
    await expect(declarations.markDeclared(admin, kr.stayId, "")).rejects.toThrow("đã được đánh dấu");
    expect((await declarations.listDeclarations(admin, "nuoc-ngoai", true))[0]).toMatchObject({ declaredBy: "sep", declarationRef: "XN-1" });
    await declarations.unmarkDeclared(admin, kr.stayId);
    expect((await declarations.pendingCounts(viewer)).foreign).toBe(1);
  });

  it("khách đi rồi mà chưa khai báo vẫn còn trong danh sách", async () => {
    const g = await stay("Đi sớm", "FR");
    await db.bookingGuest.update({ where: { id: g.stayId }, data: { leftAt: new Date() } });
    expect((await declarations.listDeclarations(admin, "nuoc-ngoai", false)).map((d) => d.guest.fullName)).toContain("Đi sớm");
  });

  it("xuất Excel và CSV giữ số 0 ở đầu và chặn công thức", async () => {
    await stay("Số Không", "VN", { idNumber: "001099000123", phone: "0912345678" });
    const xlsx = (await declarations.exportDeclarations(admin, "viet-nam", false, "xlsx")) as Uint8Array;
    const sheet = strFromU8(unzipSync(xlsx)["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain(">001099000123<");
    expect(sheet).toContain(">0912345678<");
    expect(strFromU8(unzipSync(toXlsx("A", ["x"], [["<b> & \u0001"]]))["xl/worksheets/sheet1.xml"])).toContain("&lt;b&gt; &amp; <");
    expect(toCsv(["x"], [["=HYPERLINK(1)"], ['a"b']])).toBe('\uFEFF"x"\r\n"\'=HYPERLINK(1)"\r\n"a""b"\r\n');
  });
});

describe("khách", () => {
  it("tìm không dấu, theo tên, SĐT, số giấy tờ", async () => {
    await stay("Nguyễn Đình Đức", "VN", { phone: "0988 777 666", idNumber: "079000000001" });
    for (const q of ["nguyen dinh duc", "0988777", "079000000001"])
      expect((await guests.searchGuests(admin, q)).map((g) => g.fullName)).toEqual(["Nguyễn Đình Đức"]);
  });

  it("chặn số giấy tờ trùng, CCCD sai độ dài, ngày sinh ở tương lai", async () => {
    const { guest } = await stay("Mới", "VN");
    const base = { id: guest.id, version: 1, fullName: "Mới", nationality: "VN", idType: "CCCD", gender: "", dateOfBirth: "", residencePermitExpiry: "" };
    await expect(guests.updateGuest(admin, { ...base, idNumber: "079000000001" })).rejects.toThrow("đã có trong danh sách");
    await expect(guests.updateGuest(admin, { ...base, idNumber: "123" })).rejects.toMatchObject({ fieldErrors: { idNumber: "CCCD có 12 chữ số." } });
    await expect(guests.updateGuest(admin, { ...base, dateOfBirth: addDays(today(), 1) })).rejects.toMatchObject({ fieldErrors: { dateOfBirth: expect.any(String) } });
    await guests.updateGuest(admin, { ...base, idNumber: "079 000 000 002", dateOfBirth: "1990-05-01" });
    await expect(guests.updateGuest(admin, { ...base, idNumber: "" })).rejects.toThrow("người khác thay đổi");
    expect((await guests.getGuest(admin, guest.id))!.idNumber).toBe("079000000002");
  });

  it("thêm và bỏ người ở cùng; người đã ở thì giữ lại để khai báo", async () => {
    const { booking } = await stay("Đại diện", "JP");
    await guests.addBookingGuest(admin, { bookingId: booking.id, fullName: "Đi cùng", nationality: "JP" });
    const added = await db.bookingGuest.findFirstOrThrow({ where: { bookingId: booking.id, guest: { fullName: "Đi cùng" } } });
    expect(added.arrivedAt).not.toBeNull();
    await expect(guests.addBookingGuest(admin, { bookingId: booking.id, guestId: added.guestId })).rejects.toThrow("đã có trong booking");
    await expect(guests.removeBookingGuest(admin, booking.guests[0].id)).rejects.toThrow("đại diện");
    await guests.removeBookingGuest(admin, added.id);
    expect((await db.bookingGuest.findUniqueOrThrow({ where: { id: added.id } })).leftAt).not.toBeNull();
  });
});

describe("ảnh giấy tờ và hợp đồng", () => {
  const photo = () => sharp({ create: { width: 3000, height: 1000, channels: 3, background: "red" } }).withExif({ IFD0: { Copyright: "VITRI-GPS" } }).jpeg().toBuffer();

  it("thu nhỏ, bỏ thông tin ẩn, thay ảnh thì xóa ảnh cũ, file rác bị từ chối", async () => {
    const { guest } = await stay("Có ảnh", "US");
    await guests.savePhotos(admin, guest.id, { front: await photo(), back: await photo() });
    expect(uploads()).toBe(2);
    const saved = (await guests.readPhoto(admin, guest.id, "truoc"))!;
    const meta = await sharp(saved).metadata();
    expect([meta.format, meta.width, meta.exif]).toEqual(["jpeg", 1800, undefined]);
    await guests.savePhotos(admin, guest.id, { front: await photo() });
    expect(uploads()).toBe(2);
    await expect(guests.savePhotos(admin, guest.id, { front: await photo(), back: Buffer.from("<script>") })).rejects.toThrow("Không đọc được ảnh");
    expect(uploads()).toBe(2);
    await guests.deletePhotos(admin, guest.id);
    expect(uploads()).toBe(0);
  });

  it("nhắc xóa ảnh sau thời hạn, trừ khách còn booking", async () => {
    const old = { createdAt: startOfDay(addMonths(today(), -44)), idFrontPath: "guests/x.jpg" };
    const past = { status: "CHECKED_OUT", checkInDate: addMonths(today(), -38), checkOutDate: addMonths(today(), -37) };
    const gone = await stay("Đi lâu", "US", old, past);
    await stay("Mới đi", "US", old, { ...past, checkOutDate: addMonths(today(), -35) });
    await stay("Đang ở", "US", old);
    expect(await guests.guestsWithExpiredPhotos(admin)).toEqual([{ id: gone.guest.id, fullName: "Đi lâu" }]);
    await db.guest.updateMany({ data: { idFrontPath: null } });
  });

  it("hợp đồng chỉ nhận PDF thật", async () => {
    const { booking } = await stay("Ký", "VN");
    await expect(saveContract(admin, booking.id, Buffer.from("MZ..."))).rejects.toThrow("PDF");
    await saveContract(admin, booking.id, Buffer.from("%PDF-1.7 cũ"));
    await saveContract(admin, booking.id, Buffer.from("%PDF-1.7 mới"));
    expect(uploads()).toBe(1);
    expect((await readContract(admin, booking.id))!.data.toString()).toContain("mới");
  });

  it("đường dẫn lạ trong database không đọc được file ngoài thư mục ảnh", async () => {
    const { guest } = await stay("Lạ", "US", { idFrontPath: `..${path.sep}stayflow.db` });
    await expect(guests.readPhoto(admin, guest.id, "truoc")).rejects.toThrow("không hợp lệ");
  });
});

it("người chỉ xem không vào được khách, giấy tờ, khai báo", async () => {
  const denied = "không có quyền";
  const calls: (() => Promise<unknown>)[] = [
    () => guests.searchGuests(viewer, ""),
    () => guests.getGuest(viewer, 1),
    () => guests.updateGuest(viewer, {}),
    () => guests.savePhotos(viewer, 1, {}),
    () => guests.readPhoto(viewer, 1, "truoc"),
    () => guests.deletePhotos(viewer, 1),
    () => guests.guestsWithExpiredPhotos(viewer),
    () => guests.addBookingGuest(viewer, {}),
    () => guests.removeBookingGuest(viewer, 1),
    () => declarations.listDeclarations(viewer, "viet-nam", false),
    () => declarations.markDeclared(viewer, 1, ""),
    () => declarations.unmarkDeclared(viewer, 1),
    () => declarations.markManyDeclared(viewer, [1]),
    () => declarations.exportForPortal(viewer, "viet-nam", [1]),
    () => declarations.exportDeclarations(viewer, "viet-nam", false, "csv"),
  ];
  for (const call of calls) await expect(call()).rejects.toThrow(denied);
});

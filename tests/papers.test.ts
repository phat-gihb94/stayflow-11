import fs from "node:fs";
import qrcode from "qrcode-generator";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { countryFromPassport, COUNTRY_GROUPS } from "@/lib/countries";
import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { checkDigit, findMrz, fromPassport, mergeReads, parseCccdQr } from "@/lib/id-papers";
import { lastAllowedDay, permitConflict, permitLeft, visaFreeDays } from "@/lib/stay-permit";
import { getBooking } from "@/server/bookings";
import * as guests from "@/server/guests";
import { getTodayTasks } from "@/server/overview";
import { listPermits } from "@/server/permits";
import { closeReader } from "@/server/read-papers";
import { createActor, useTempData } from "./helpers";

useTempData("papers");
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let roomId: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
  roomId = (await db.room.create({ data: { roomNumber: "P101", floor: 1, dailyPrice: 1, weekendPrice: 1, monthlyPrice: 1 } })).id;
});
afterAll(closeReader);

/** Hộ chiếu với thông tin bịa. */
function lines(over: { name?: string; number?: string; nation?: string; issuer?: string; birth?: string; expiry?: string; sex?: string } = {}) {
  const { name = "KIM<<MINSOO", number = "M12345678", nation = "KOR", issuer = nation, birth = "950130", expiry = "350305", sex = "M" } = over;
  const first = `P<${issuer.padEnd(3, "<")}${name}`.padEnd(44, "<").slice(0, 44);
  const body = number.padEnd(9, "<") + checkDigit(number.padEnd(9, "<")) + nation.padEnd(3, "<") + birth + checkDigit(birth) + sex + expiry + checkDigit(expiry) + "<".repeat(14) + "0";
  return [first, body + checkDigit(body.slice(0, 10) + body.slice(13, 20) + body.slice(21, 43))];
}
const DAY = "2026-12-27";
const twice = (l: string[]) => fromPassport(mergeReads([findMrz(l.join("\n"))!, findMrz(l.join("\n"))!])!, DAY)!;

describe("mã QR trên CCCD", () => {
  const text = "001088012345|012345678|Nguyễn Văn Thử|15041988|Nam|Số 1, Phố Mẫu, Hà Nội|10052021";
  it("lấy đúng từng ô, kể cả thẻ không có số CMND cũ", () => {
    expect(parseCccdQr(text)).toEqual({
      kind: "CCCD", check: ["idIssuePlace"], warnings: [],
      fields: { idType: "CCCD", idNumber: "001088012345", fullName: "Nguyễn Văn Thử", dateOfBirth: "1988-04-15", nationality: "VN", gender: "MALE", permanentAddress: "Số 1, Phố Mẫu, Hà Nội", idIssueDate: "2021-05-10", idIssuePlace: "Cục Cảnh sát quản lý hành chính về trật tự xã hội" },
    });
    expect(parseCccdQr("079195067890||Trần Thị Mẫu|02091995|Nữ||")?.fields).toEqual({ idType: "CCCD", idNumber: "079195067890", fullName: "Trần Thị Mẫu", dateOfBirth: "1995-09-02", nationality: "VN", gender: "FEMALE" });
    expect(parseCccdQr(text.replace("10052021", "15082024"))?.fields.idIssuePlace).toBe("Bộ Công an");
    expect(parseCccdQr(text.replace("10052021", "31022021"))?.fields).not.toHaveProperty("idIssueDate");
  });
  it("bỏ qua mã QR khác hoặc dữ liệu hỏng", () => {
    for (const bad of ["https://example.com", "", "00020101021138540010A000000727", text.replace("15041988", "32131988"), text.replace("001088012345", "1088012345"), text.replace("Nguyễn Văn Thử", "")])
      expect(parseCccdQr(bad)).toBeNull();
  });
});

describe("dòng mã hộ chiếu", () => {
  it("lấy đúng thông tin; hai lần đọc giống nhau thì chắc chắn", () => {
    expect(twice(lines())).toEqual({
      kind: "PASSPORT", check: [], warnings: [],
      fields: { idType: "PASSPORT", idNumber: "M12345678", fullName: "KIM MINSOO", dateOfBirth: "1995-01-30", nationality: "KR", gender: "MALE", idExpiry: "2035-03-05", idIssuePlace: "Hàn Quốc" },
    });
    expect(twice(lines({ nation: "D", name: "MUELLER<<ANNA<LENA", sex: "F" })).fields).toMatchObject({ nationality: "DE", fullName: "MUELLER ANNA LENA", gender: "FEMALE" });
    expect(twice(lines({ birth: "150101" })).fields.dateOfBirth).toBe("2015-01-01");
  });
  it("đọc nhầm bất kỳ một chữ số nào ở số, ngày sinh, ngày hết hạn đều bị phát hiện", () => {
    const [a, b] = lines({ number: "123456789" });
    for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26])
      for (const wrong of "0123456789".replace(b[i], "")) expect(findMrz(`${a}\n${b.slice(0, i)}${wrong}${b.slice(i + 1)}`)).toBeNull();
  });
  it("sửa chữ và số dễ lẫn ở ô chỉ có số hoặc chỉ có chữ", () => {
    const [a, b] = lines();
    const found = findMrz(`rác\n${a.replace("MINSOO", "M1NS00")}\n${b.slice(0, 13)}${b.slice(13, 20).replaceAll("0", "O")}${b.slice(20)}`)!;
    expect(found.mrz).toMatchObject({ givenNames: "MINSOO", birth: "950130" });
  });
  it("chỉ bỏ ký tự thừa ở mép khi nó đứng rời, và không coi là chắc chắn", () => {
    const [a, b] = lines();
    const edge = findMrz(`${a}\n2 ${b}`)!;
    expect(edge.edge).toBe(true);
    expect(fromPassport(mergeReads([edge, edge])!, DAY)!.check).toContain("idNumber");
    expect(findMrz(`${a}\nM${b}`)).toBeNull();
  });
  it("tô vàng đúng ô: đọc một lần, quốc tịch khác nước cấp, tên Việt không dấu", () => {
    const one = fromPassport(mergeReads([findMrz(lines().join("\n"))!])!, DAY)!;
    expect(one.check.sort()).toEqual(["dateOfBirth", "fullName", "gender", "idExpiry", "idIssuePlace", "idNumber", "nationality"]);
    expect(twice(lines({ issuer: "USA" })).check).toEqual(["nationality"]);
    const vn = twice(lines({ nation: "VNM", name: "NGUYEN<<VAN<THU" }));
    expect(vn.check).toEqual(["fullName"]);
    expect(vn.warnings[0]).toContain("không dấu");
  });
  it("hai lần đọc ra hai số khác nhau thì không chọn bừa", () => {
    const read = (number: string) => findMrz(lines({ number }).join("\n"))!;
    expect(mergeReads([read("M12345678"), read("M12345679")])).toBeNull();
    expect(mergeReads([read("M12345678"), read("M12345679"), read("M12345678")])!.mrz.number).toBe("M12345678");
  });
  it("báo hộ chiếu hết hạn, và để trống quốc tịch không rõ", () => {
    const r = twice(lines({ nation: "XXA", expiry: "240101" }));
    expect(r.fields.nationality).toBeUndefined();
    expect(r.warnings.join()).toMatch(/Không rõ quốc tịch.*hết hạn ngày 01\/01\/2024/);
  });
  it("mọi nước trong danh sách đều có mã hộ chiếu riêng", () => {
    expect(["KOR", "GBR", "GBN", "TWN", "RKS", "ZWE", "ABW", "XXA"].map(countryFromPassport)).toEqual(["KR", "GB", "GB", "TW", "XK", "ZW", null, null]);
    expect(COUNTRY_GROUPS.flatMap((x) => x.codes)).toContain("KR");
  });
});

describe("đọc từ ảnh đã lưu", () => {
  const guest = (fullName: string, nationality: string) => db.guest.create({ data: { fullName, nationality } });
  const passport = () => fs.readFileSync("tests/fixtures/ho-chieu-mau.jpg");

  it("hộ chiếu: điền gợi ý mà không tự sửa hồ sơ", async () => {
    const g = await guest("Smith", "US");
    await guests.savePhotos(admin, g.id, { front: passport() });
    const r = await guests.readGuestPapers(admin, g.id);
    expect(r).toMatchObject({ kind: "PASSPORT", fields: { idNumber: "540918273", fullName: "SMITH OLIVER JAMES", dateOfBirth: "1988-04-12", nationality: "GB", gender: "MALE" } });
    expect(await db.guest.findUniqueOrThrow({ where: { id: g.id } })).toMatchObject({ fullName: "Smith", nationality: "US", idNumber: "" });
  });

  it("CCCD: đọc mã QR dù nằm ở ảnh thứ hai và bị xoay", async () => {
    qrcode.stringToBytes = (s: string) => [...Buffer.from(s, "utf8")];
    const qr = qrcode(0, "M");
    qr.addData("079195067890||Trần Thị Mẫu|02091995|Nữ|Tổ 5, Phường Thử, Đồng Nai|22122022");
    qr.make();
    const n = qr.getModuleCount();
    let cells = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) cells += `<rect x="${1300 + x * 6}" y="${80 + y * 6}" width="6.2" height="6.2"/>`;
    const card = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1700" height="1070"><rect width="1700" height="1070" fill="#cfe3dc"/>${cells}</svg>`)).rotate(97, { background: "#654" }).jpeg().toBuffer();
    const blank = await sharp({ create: { width: 800, height: 500, channels: 3, background: "white" } }).jpeg().toBuffer();
    const g = await guest("Mẫu", "VN");
    await guests.savePhotos(admin, g.id, { front: blank, back: card });
    expect((await guests.readGuestPapers(admin, g.id)).fields).toMatchObject({ idNumber: "079195067890", fullName: "Trần Thị Mẫu", gender: "FEMALE" });
  });

  it("ảnh không có gì, chưa có ảnh, và người chỉ xem", async () => {
    const g = await guest("Trống", "US");
    await expect(guests.readGuestPapers(admin, g.id)).rejects.toThrow("Chưa có ảnh");
    await guests.savePhotos(admin, g.id, { front: await sharp({ create: { width: 900, height: 600, channels: 3, background: "#ccc" } }).jpeg().toBuffer() });
    await expect(guests.readGuestPapers(admin, g.id)).rejects.toThrow("Không đọc được");
    await expect(guests.readGuestPapers(viewer, g.id)).rejects.toThrow("không có quyền");
  });
});

describe("hạn tạm trú", () => {
  it("đếm ngày và phát hiện ở quá hạn", () => {
    expect(permitLeft("2027-01-10", "2027-01-05")).toEqual({ days: 5, label: "còn 5 ngày", level: "high" });
    expect(permitLeft("2027-01-05", "2027-01-05").label).toBe("hết hạn hôm nay");
    expect(permitLeft("2027-01-04", "2027-01-05")).toMatchObject({ label: "quá hạn 1 ngày", level: "late" });
    expect(permitLeft("2027-03-01", "2027-01-05").level).toBe("ok");
    expect(permitConflict("2027-01-10", "2027-01-01", "2027-01-10")).toBeNull();
    expect(permitConflict(null, "2027-01-01", "2027-01-10")).toBeNull();
    expect(permitConflict("2027-01-10", "2027-01-01", "2027-01-13")).toContain("sau đó 3 ngày");
    expect(permitConflict("2026-12-01", "2027-01-01", "2027-01-13")).toContain("dấu nhập cảnh mới");
  });
  it("gợi ý theo diện miễn thị thực, tính cả ngày nhập cảnh", () => {
    expect(visaFreeDays("KR", "2027-01-01")).toBe(45);
    expect(lastAllowedDay("2027-01-01", 45)).toBe("2027-02-14");
    expect(visaFreeDays("KR", "2028-03-15")).toBeNull();
    expect(visaFreeDays("US", "2027-01-01")).toBeNull();
  });
  it("danh sách, trang tổng quan và trang booking", async () => {
    const add = async (fullName: string, nationality: string, expiry: string | null, status: "CHECKED_IN" | "CONFIRMED" | "CHECKED_OUT") => {
      const g = await db.guest.create({ data: { fullName, nationality, residencePermitExpiry: expiry } });
      return db.booking.create({
        data: { code: fullName, roomId, primaryGuestId: g.id, type: "SHORT_TERM", status, checkInDate: today(), checkOutDate: addDays(today(), 10), guests: { create: { guestId: g.id, arrivedAt: status === "CONFIRMED" ? null : new Date() } } },
      });
    };
    await add("Còn lâu", "FR", addDays(today(), 60), "CHECKED_IN");
    const soon = await add("Sắp hết", "KR", addDays(today(), 5), "CHECKED_IN");
    await add("Chưa nhập", "US", null, "CHECKED_IN");
    await add("Sắp đến", "JP", null, "CONFIRMED");
    await add("Người Việt", "VN", null, "CHECKED_IN");
    await add("Đã đi", "FR", addDays(today(), 1), "CHECKED_OUT");
    const list = await listPermits(admin);
    expect(list.map((r) => r.guest.fullName)).toEqual(["Chưa nhập", "Sắp hết", "Còn lâu", "Sắp đến"]);
    expect(list[1]).toMatchObject({ left: { days: 5 }, conflict: expect.stringContaining("sau đó 5 ngày") });
    expect((await getTodayTasks(viewer)).permits.map((p) => p.guest.fullName)).toContain("Sắp hết");
    expect((await getBooking(admin, soon.id))!.guests[0].permitExpiry).toBe(addDays(today(), 5));
    expect((await getBooking(viewer, soon.id))!.guests[0].permitExpiry).toBeNull();
    await expect(listPermits(viewer)).rejects.toThrow("không có quyền");
  });
});

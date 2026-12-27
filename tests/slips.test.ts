import { strFromU8, unzipSync } from "fflate";
import sharp from "sharp";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bookingQuery } from "@/lib/booking-query";
import { addDays } from "@/lib/dates";
import { db } from "@/lib/db";
import { slipHtml, slipText, unknownTokens, SAMPLE_RULES } from "@/lib/slip";
import { stayProgress } from "@/lib/stays";
import * as bookings from "@/server/bookings";
import * as guests from "@/server/guests";
import { createFirstInvoiceNow } from "@/server/invoices";
import * as mail from "@/server/mail";
import * as money from "@/server/money";
import { getOverview } from "@/server/overview";
import { exportReport, getReport, monthPeriod } from "@/server/reports";
import * as services from "@/server/services";
import { getSettings } from "@/server/settings";
import * as slips from "@/server/slips";
import { createActor, useTempData } from "./helpers";

useTempData("slips");
const MON = "2027-01-04";
const at = (day: string, hour = "15") => vi.setSystemTime(new Date(`${day}T${hour}:00:00+07:00`));
let admin: Awaited<ReturnType<typeof createActor>>["actor"];
let viewer: typeof admin;
let r1: number;
let r2: number;

beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  viewer = (await createActor("xem", "VIEWER")).actor;
  await db.setting.create({ data: { id: 1 } });
});
const blank = { confirmTitleVi: "", confirmTitleEn: "", confirmGreetingVi: "", confirmGreetingEn: "", confirmClosingVi: "", confirmClosingEn: "", cancelPolicyVi: "", cancelPolicyEn: "", houseRulesVi: "", houseRulesEn: "", privacyNoticeVi: "", privacyNoticeEn: "" };
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  at(MON);
  for (const t of [db.payment, db.depositEntry, db.invoice, db.utilityReading, db.roomBlock, db.booking, db.guest, db.service, db.room] as { deleteMany: () => Promise<unknown> }[]) await t.deleteMany();
  await db.setting.update({ where: { id: 1 }, data: { propertyName: "Nhà Mẫu", propertyAddress: "9 Đường Thử", contactPhone: "0900000000", mailUser: "", mailPassword: "", coverPath: null, logoPath: null, ...blank } });
  const room = (roomNumber: string, floor: number) => db.room.create({ data: { roomNumber, floor, dailyPrice: 500_000, weekendPrice: 500_000, monthlyPrice: 8_500_000 } });
  [r1, r2] = [(await room("P101", 1)).id, (await room("P201", 2)).id];
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const book = async (over: Record<string, unknown> = {}) =>
  (await bookings.createBooking(admin, { type: "SHORT_TERM", source: "DIRECT", roomId: r1, checkInDate: MON, checkOutDate: addDays(MON, 3), fullName: "Emma Wilson", nationality: "GB", ...over })).id;
const lease = (over: Record<string, unknown> = {}) => book({ type: "LONG_TERM", roomId: r2, checkOutDate: "2027-07-04", monthlyPrice: "8500000", depositRequired: "8500000", ...over });
const service = async (over: Record<string, unknown> = {}) => {
  await services.addService(admin, { name: "Thuê xe máy", nameEn: "Motorbike rental", unit: "DAY", price: "150.000", ...over });
  return (await services.listServices(admin)).at(-1)!;
};
const slip = async (id: number, kind: "confirm" | "checkin" = "confirm") => (await slips.getSlip(admin, id, kind))!;
const enter = (id: number) => db.booking.update({ where: { id }, data: { status: "CHECKED_IN", actualCheckInAt: new Date(), guests: { updateMany: { where: {}, data: { arrivedAt: new Date() } } } } });
const xml = (body: Uint8Array) => Object.entries(unzipSync(body)).filter(([k]) => k.startsWith("xl/")).map(([, v]) => strFromU8(v)).join("");

describe("bảng giá dịch vụ", () => {
  it("nhân đúng tiền, cộng vào tiền phòng, đổi giá sau không ảnh hưởng khoản đã ghi", async () => {
    const id = await book();
    const s = await service();
    await services.chargeService(admin, { bookingId: id, serviceId: s.id, quantity: "2", unitPrice: "150.000" });
    await services.chargeService(admin, { bookingId: id, serviceId: s.id, quantity: "1,5", unitPrice: "100000" });
    await services.updateService(admin, { id: s.id, version: s.version, name: "Xe máy", nameEn: "", unit: "TURN", price: "999000", selling: "1" });
    const m = (await money.getMoney(admin, id))!;
    expect(m.extraList.map((e) => [e.description, e.descriptionEn, e.amount])).toEqual([
      ["Thuê xe máy: 2 ngày x 150.000", "Motorbike rental: 2 days x 150,000", 300_000],
      ["Thuê xe máy: 1,5 ngày x 100.000", "Motorbike rental: 1.5 days x 100,000", 150_000],
    ]);
    expect(m.due).toBe(1_950_000);
    expect((await getReport(admin, monthPeriod("2027-01"))).services).toEqual([{ name: "Xe máy", unit: "lượt", quantity: 3.5, times: 2, amount: 450_000 }]);
    expect(xml(await exportReport(admin, monthPeriod("2027-01")))).toContain('name="Dịch vụ"');
    expect((await getReport(admin, monthPeriod("2027-02"))).services).toEqual([]);
  });

  it("khách dài hạn: vào phiếu kế tiếp, giữ số lượng và đơn giá", async () => {
    const id = await lease();
    const s = await service({ name: "Giặt ủi", nameEn: "Laundry", unit: "KG", price: "20000" });
    await services.chargeService(admin, { bookingId: id, serviceId: s.id, quantity: "3", unitPrice: "20000" });
    const inv = await createFirstInvoiceNow(admin, id);
    const items = await db.invoiceItem.findMany({ where: { invoiceId: inv.id, type: "SERVICE" } });
    expect(items).toMatchObject([{ description: "Giặt ủi: 3 kg x 20.000", descriptionEn: "Laundry: 3 kg x 20,000", quantity: 3, unitPrice: 20_000, amount: 60_000 }]);
    expect((await money.getMoney(admin, id))!.extraList[0].invoiceId).toBe(inv.id);
  });

  it("chặn số lượng sai, dịch vụ ngừng bán, booking đã hủy và người chỉ xem", async () => {
    const id = await book();
    const s = await service();
    const charge = (over: Record<string, unknown>, actor = admin) => services.chargeService(actor, { bookingId: id, serviceId: s.id, quantity: "1", unitPrice: "150000", ...over });
    for (const quantity of ["0", "-1", "abc", "", "1,234"]) await expect(charge({ quantity })).rejects.toMatchObject({ fieldErrors: { quantity: expect.any(String) } });
    await expect(charge({ unitPrice: "0" })).rejects.toMatchObject({ fieldErrors: { unitPrice: expect.any(String) } });
    await expect(charge({}, viewer)).rejects.toThrow("không có quyền");
    await expect(services.addService(viewer, {})).rejects.toThrow("không có quyền");
    await expect(services.listServices(viewer)).rejects.toThrow("không có quyền");
    await services.updateService(admin, { ...s, price: "150000", selling: "" });
    await expect(charge({})).rejects.toThrow("ngừng bán");
    await expect(services.updateService(admin, { ...s, price: "150000", selling: "1" })).rejects.toThrow();
    await db.booking.update({ where: { id }, data: { status: "CANCELLED" } });
    await expect(charge({})).rejects.toThrow("đã hủy");
  });
});

describe("phiếu xác nhận và phiếu nhận phòng", () => {
  it("phiếu gửi đi đủ tiền, đủ hai thứ tiếng, không có số giấy tờ", async () => {
    const id = await book();
    await db.guest.updateMany({ data: { idNumber: "540918273", email: "emma@example.com" } });
    await money.recordPayment(admin, { bookingId: id, direction: "IN", amount: "500000", method: "CASH", paidDate: MON });
    const s = await service();
    await services.chargeService(admin, { bookingId: id, serviceId: s.id, quantity: "2", unitPrice: "150000" });
    const page = await slip(id);
    const text = slipText(page.slip);
    for (const t of ["Dear Emma Wilson", "Chào Emma Wilson", page.slip.code, "from 14:00, 4 January 2027", "trước 12:00, 07/01/2027", "Motorbike rental: 2 days x 150,000: VND 300,000", "Total: VND 1,800,000", "Đã trả trước: 500.000 ₫", "Còn phải trả: 1.300.000 ₫", "9 Đường Thử"]) expect(text).toContain(t);
    expect(text.indexOf("Dear")).toBeLessThan(text.indexOf("Chào"));
    expect(JSON.stringify(page.slip) + text + slipHtml(page.slip)).not.toContain("540918273");
    expect(text).not.toMatch(/thuế|\{|Chính sách hủy|Nội quy/);
    expect(page.missing).toEqual(["chính sách hủy", "nội quy"]);
    expect(JSON.stringify((await slip(id, "checkin")).slip)).toContain("540918273");
  });

  it("khách Việt chỉ một thứ tiếng; phiếu nhận phòng có người ở cùng và hai ô ký", async () => {
    const id = await book({ fullName: "Trần Mẫu", nationality: "VN" });
    await guests.addBookingGuest(admin, { bookingId: id, fullName: "Lê Thử", nationality: "VN" });
    await enter(id);
    const { slip: s } = await slip(id, "checkin");
    expect(s.langs).toEqual(["vi"]);
    const facts = Object.fromEntries(s.facts.map((f) => [f.label.vi, f.value.vi]));
    expect(facts).toMatchObject({ "Ở cùng": "Lê Thử", Phòng: expect.stringContaining("P101"), "Nhận phòng lúc": expect.stringContaining("04/01/2027") });
    expect(s.signatures.map((x) => x.name)).toEqual(["Trần Mẫu", "sep"]);
    expect(slipText((await slip(id)).slip)).not.toContain("Dear");
  });

  it("khách dài hạn: tiền tháng, tiền cọc và chỉ số đồng hồ", async () => {
    const id = await lease();
    await money.receiveDeposit(admin, { bookingId: id, amount: "5000000", method: "CASH", date: MON });
    await db.utilityReading.create({ data: { roomId: r2, bookingId: id, kind: "MOVE_IN", readDate: MON, electric: 1234.5, water: 67 } });
    const { slip: s } = await slip(id, "checkin");
    expect(s.sums.map((x) => x.amount)).toEqual([8_500_000, 5_000_000, 3_500_000]);
    expect(JSON.stringify(s.facts)).toMatch(/1234,5 kWh.*67 m³/);
    expect(s.notes[0].vi).toContain("không thay hợp đồng");
  });

  it("mẫu riêng: điền đúng mục, chặn mục lạ, lưu đè bản cũ thì báo", async () => {
    const id = await book();
    const { version } = await slips.getSlipSettings(admin);
    const save = (over: Record<string, unknown>, v = version) => slips.saveSlipSettings(admin, { ...blank, version: v, ...over });
    await expect(save({ confirmGreetingVi: "Chào {Tên}" })).rejects.toMatchObject({ fieldErrors: { confirmGreetingVi: expect.stringContaining("{Tên}") } });
    expect(unknownTokens("{Tên khách} {abc}")).toEqual(["abc"]);
    await save({ confirmTitleEn: "Welcome", confirmGreetingEn: "Hi {Tên khách}, room {Số phòng} on {Ngày nhận}", houseRulesVi: SAMPLE_RULES.vi, houseRulesEn: "No smoking", cancelPolicyVi: "Hủy trước 3 ngày" });
    await expect(save({})).rejects.toThrow();
    const page = await slip(id);
    const text = slipText(page.slip);
    expect(page.slip.title.en).toBe("Welcome");
    expect(text).toContain("Hi Emma Wilson, room P101 on 4 January 2027");
    expect(page.slip.blocks.map((b) => b.title.vi)).toEqual(["Chính sách hủy", "Nội quy"]);
    expect(page.missing).toEqual([]);
    expect(slipHtml({ ...page.slip, property: { ...page.slip.property, name: "<b>A&B" } })).toContain("&lt;b&gt;A&amp;B");
  });

  it("ảnh bìa: lưu, xem, xóa; file không phải ảnh bị chặn", async () => {
    const png = await sharp({ create: { width: 40, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
    await slips.saveBrandImage(admin, "cover", png);
    const saved = (await slips.readBrandImage(admin, "cover"))!;
    expect((await sharp(saved).raw().toBuffer())[0]).toBeGreaterThan(250);
    expect((await slips.getSlipSettings(admin)).images.cover).toMatch(/^\/api\/thuong-hieu\/cover\?v=\w{8}$/);
    await expect(slips.saveBrandImage(admin, "logo", Buffer.from("không phải ảnh"))).rejects.toThrow("Không đọc được ảnh");
    await slips.removeBrandImage(admin, "cover");
    expect(await slips.readBrandImage(admin, "cover")).toBeNull();
  });

  it("người chỉ xem và booking đã hủy bị chặn", async () => {
    const id = await book();
    for (const f of [() => slips.getSlip(viewer, id, "confirm"), () => slips.sendConfirmation(viewer, { bookingId: id, to: "a@b.vn" }), () => slips.markConfirmationSent(viewer, { bookingId: id }), () => slips.saveSlipSettings(viewer, {}), () => slips.saveBrandImage(viewer, "logo", undefined), () => slips.readBrandImage(viewer, "logo"), () => mail.saveMail(viewer, {}), () => mail.testMail(viewer), () => mail.removeMail(viewer), () => mail.mailState(viewer)])
      await expect(f()).rejects.toThrow("không có quyền");
    await db.booking.update({ where: { id }, data: { status: "CANCELLED" } });
    await expect(slip(id)).rejects.toThrow("đã hủy");
  });
});

describe("email", () => {
  const PASS = "abcd efgh ijkl mnop";
  const fake = (sendMail = vi.fn(async (_: Parameters<ReturnType<typeof mail.mailer.open>["sendMail"]>[0]): Promise<unknown> => ({}))) => {
    const open = vi.spyOn(mail.mailer, "open").mockReturnValue({ sendMail });
    return { open, sendMail };
  };
  const guestMail = () => db.guest.updateMany({ data: { email: "emma@example.com" } });

  it("mật khẩu ứng dụng được mã hóa, không lộ ra trang cấu hình hay nhật ký", async () => {
    await expect(mail.saveMail(admin, { mailUser: "nha@gmail.com", mailPassword: "MatKhau123" })).rejects.toMatchObject({ fieldErrors: { mailPassword: expect.stringContaining("16 chữ cái") } });
    await mail.saveMail(admin, { mailUser: " Nha@Gmail.com ", mailPassword: PASS });
    const row = await db.setting.findUniqueOrThrow({ where: { id: 1 } });
    expect(row.mailUser).toBe("nha@gmail.com");
    const everywhere = JSON.stringify([row, await getSettings(admin), await slips.getSlipSettings(admin), await mail.mailState(admin), await db.auditLog.findMany()]);
    expect(everywhere).not.toMatch(/abcd ?efgh/);
    expect(await getSettings(admin)).not.toHaveProperty("mailPassword");
    const { open, sendMail } = fake();
    await mail.testMail(admin);
    expect(open).toHaveBeenCalledWith({ user: "nha@gmail.com", pass: "abcdefghijklmnop", name: "Nhà Mẫu" });
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: "nha@gmail.com" });
  });

  it("gửi đúng người, kèm ảnh, ghi lại lúc gửi", async () => {
    const id = await book();
    await guestMail();
    await mail.saveMail(admin, { mailUser: "nha@gmail.com", mailPassword: PASS });
    await slips.saveBrandImage(admin, "cover", await sharp({ create: { width: 40, height: 20, channels: 3, background: "#123456" } }).png().toBuffer());
    const { sendMail } = fake();
    await expect(slips.sendConfirmation(admin, { bookingId: id, to: "khac@example.com" })).rejects.toThrow("vừa thay đổi");
    expect(sendMail).not.toHaveBeenCalled();
    await slips.sendConfirmation(admin, { bookingId: id, to: "emma@example.com" });
    const sent = sendMail.mock.calls[0][0];
    expect(sent).toMatchObject({ from: { name: "Nhà Mẫu", address: "nha@gmail.com" }, to: "emma@example.com", subject: expect.stringContaining("Booking confirmation / Xác nhận đặt phòng"), attachments: [{ cid: "cover" }] });
    expect(sent.html).toContain('src="cid:cover"');
    expect((await slip(id)).sent).toMatchObject({ to: "emma@example.com", by: "sep" });
    expect(JSON.stringify(await bookings.getBooking(viewer, id))).not.toContain("emma@example.com");
    await slips.removeBrandImage(admin, "cover");
  });

  it("gửi hỏng thì nói rõ lý do và không ghi là đã gửi", async () => {
    const id = await book();
    await guestMail();
    await expect(slips.sendConfirmation(admin, { bookingId: id, to: "emma@example.com" })).rejects.toThrow("Chưa cài email");
    await mail.saveMail(admin, { mailUser: "nha@gmail.com", mailPassword: PASS });
    for (const [error, text] of [[{ code: "EAUTH", responseCode: 535 }, "không nhận mật khẩu"], [{ code: "EDNS" }, "Không kết nối được"], [{ code: "EENVELOPE", responseCode: 550 }, "từ chối địa chỉ"]] as const) {
      fake(vi.fn(async () => Promise.reject(Object.assign(new Error("x"), error))));
      await expect(slips.sendConfirmation(admin, { bookingId: id, to: "emma@example.com" })).rejects.toThrow(text);
    }
    expect((await slip(id)).sent).toBeNull();
    await db.setting.update({ where: { id: 1 }, data: { mailPassword: "hong" } });
    expect(await mail.mailState(admin)).toEqual({ ready: false, user: "nha@gmail.com", locked: true });
    await slips.markConfirmationSent(admin, { bookingId: id });
    expect((await slip(id)).sent).toMatchObject({ to: "", by: "sep" });
  });
});

describe("bảng đặt phòng, lịch và ngôi nhà", () => {
  it("bảng có tiền cho quản lý, người chỉ xem thì không; lọc theo ngày; Excel đủ cột", async () => {
    const a = await book();
    const b = await lease();
    await createFirstInvoiceNow(admin, b);
    await money.recordPayment(admin, { bookingId: a, direction: "IN", amount: "500000", method: "CASH", paidDate: MON });
    const list = await bookings.listBookings(admin, bookingQuery({ loc: "tat-ca" }));
    expect(new Map(list.rows.map((r) => [r.id, r.money]))).toEqual(
      new Map([
        [a, { total: 1_500_000, paid: 500_000, due: 1_000_000, low: 500_000, high: 500_000 }],
        [b, { total: 8_500_000, paid: 0, due: 8_500_000, low: 8_500_000, high: 8_500_000 }],
      ]),
    );
    expect((await bookings.listBookings(viewer, bookingQuery({ loc: "tat-ca" }))).rows.every((r) => r.money === null)).toBe(true);
    const ids = async (tu: string, den: string) => (await bookings.listBookings(admin, bookingQuery({ loc: "tat-ca", tu, den }))).rows.map((r) => r.id).sort();
    expect(await ids(addDays(MON, 3), "")).toEqual([a, b].sort());
    expect(await ids(addDays(MON, 4), "")).toEqual([b]);
    expect(await ids("2027-03-01", "2027-02-01")).toEqual([b]);
    expect(await ids("", addDays(MON, -1))).toEqual([]);
    const file = xml(await bookings.exportBookings(admin, bookingQuery({ loc: "tat-ca" })));
    for (const t of ["Còn phải trả (₫)", "Emma Wilson", "<v>1000000</v>"]) expect(file).toContain(t);
    await expect(bookings.exportBookings(viewer, bookingQuery({}))).rejects.toThrow("không có quyền");
  });

  it("bộ lọc trên thanh địa chỉ: giá trị lạ thì bỏ qua", () => {
    expect(bookingQuery({ loc: "abc", tu: "2027-13-01", kq: "x" })).toEqual({ filter: null, q: "", result: undefined, from: "", to: "" });
    expect(bookingQuery({ loc: "da-xong", kq: "da-huy" })).toMatchObject({ filter: "lich-su", result: "CANCELLED" });
    expect(bookingQuery({ loc: "dang-o", q: "emma" }).filter).toBe("tat-ca");
  });

  it("lịch: số phòng trống mỗi đêm, dấu còn nợ và chưa khai báo", async () => {
    const id = await book();
    await enter(id);
    await db.roomBlock.create({ data: { roomId: r2, startDate: addDays(MON, 1), endDate: addDays(MON, 2), reason: "Sửa" } });
    const { days, rooms } = await bookings.getTimeline(admin, addDays(MON, -1), 6);
    expect(days.map((d) => d.free)).toEqual([null, 1, 0, 1, 2, 2]);
    expect(rooms[0]).toMatchObject({ floor: 1, cleanStatus: "CLEAN", stays: [{ owing: true, undeclared: true }] });
    // Người chỉ xem không biết khách nào còn nợ.
    expect((await bookings.getTimeline(viewer, MON, 7)).rooms[0].stays[0]).toMatchObject({ owing: false, undeclared: true });
    await db.bookingGuest.updateMany({ data: { declaredAt: new Date() } });
    await money.recordPayment(admin, { bookingId: id, direction: "IN", amount: "1500000", method: "CASH", paidDate: MON });
    expect((await bookings.getTimeline(admin, MON, 7)).rooms[0].stays[0]).toMatchObject({ owing: false, undeclared: false });
  });

  it("đã ở tới đâu và mấy người", async () => {
    const short = { type: "SHORT_TERM", checkInDate: MON, checkOutDate: addDays(MON, 3) } as const;
    expect([0, 1, 2, 3, 9].map((n) => stayProgress(short, addDays(MON, n)))).toEqual(["1/3 đêm", "2/3 đêm", "3/3 đêm", "3/3 đêm", "3/3 đêm"]);
    const long = { type: "LONG_TERM", checkInDate: "2027-01-31", checkOutDate: "2027-07-31" } as const;
    expect(["2027-01-31", "2027-02-27", "2027-02-28", "2027-07-30", "2027-08-05"].map((d) => stayProgress(long, d))).toEqual(["tháng 1/6", "tháng 1/6", "tháng 2/6", "tháng 6/6", "tháng 6/6"]);
    expect(stayProgress({ ...long, checkOutDate: "2027-08-10" }, "2027-08-05")).toBe("tháng 7/7");
    const id = await book();
    await guests.addBookingGuest(admin, { bookingId: id, fullName: "Bạn đi cùng", nationality: "GB" });
    await enter(id);
    await db.bookingGuest.updateMany({ where: { guest: { fullName: "Bạn đi cùng" } }, data: { declaredAt: new Date() } });
    expect((await getOverview(viewer, addDays(MON, 1))).rooms[0].stay).toMatchObject({ progress: "2/3 đêm", people: 2, undeclared: 1 });
  });
});

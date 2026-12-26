import { beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, startOfDay, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { assertCan, can, type Permission } from "@/lib/permissions";
import { actorFromToken, changeOwnPassword, login } from "@/server/auth";
import { listAudit } from "@/server/audit";
import { getOverview } from "@/server/overview";
import { getSettings, saveBackupRemoteDir, saveSettings } from "@/server/settings";
import * as users from "@/server/users";
import { createActor, PASSWORD, session, useTempData } from "./helpers";

useTempData("access");
let admin: Awaited<ReturnType<typeof createActor>>;
let viewer: Awaited<ReturnType<typeof createActor>>;

beforeAll(async () => {
  admin = await createActor("sep", "ADMIN");
  viewer = await createActor("khach", "VIEWER");
});

describe("đăng nhập", () => {
  it("báo cùng một lỗi cho sai tên và sai mật khẩu", async () => {
    await expect(login("khong-co", "x")).rejects.toThrow("Sai tên đăng nhập hoặc mật khẩu.");
    await expect(login("sep", "sai")).rejects.toThrow("Sai tên đăng nhập hoặc mật khẩu.");
  });

  it("khóa sau 5 lần sai, kể cả khi thử song song, rồi tự mở sau 15 phút", async () => {
    await createActor("bikhoa", "VIEWER");
    await Promise.allSettled(Array.from({ length: 5 }, () => login("bikhoa", "sai")));
    await expect(login("bikhoa", PASSWORD)).rejects.toThrow("tạm khóa");
    await db.user.update({ where: { username: "bikhoa" }, data: { lockedUntil: new Date(Date.now() - 1) } });
    await expect(login("bikhoa", PASSWORD)).resolves.toBeTruthy();
  });

  it("không lưu token gốc và từ chối token lạ hoặc hết hạn", async () => {
    const { token } = await session("sep");
    expect(await db.session.count({ where: { tokenHash: token } })).toBe(0);
    expect(await actorFromToken("bịa")).toBeNull();
    await db.session.updateMany({ where: { userId: admin.id }, data: { expiresAt: new Date(0) } });
    expect(await actorFromToken(token)).toBeNull();
    admin = { id: admin.id, ...(await session("sep")) };
  });
});

describe("phân quyền", () => {
  it("người chỉ xem bị chặn ở mọi thao tác sửa, dù gọi thẳng hàm", async () => {
    const a = viewer.actor;
    const denied = "không có quyền";
    await expect(users.listUsers(a)).rejects.toThrow(denied);
    await expect(users.createUser(a, {})).rejects.toThrow(denied);
    await expect(users.updateUser(a, {})).rejects.toThrow(denied);
    await expect(users.resetPassword(a, admin.id)).rejects.toThrow(denied);
    await expect(users.grantAccess(a, {})).rejects.toThrow(denied);
    await expect(users.revokeGrant(a, 1)).rejects.toThrow(denied);
    await expect(getSettings(a)).rejects.toThrow(denied);
    await expect(saveSettings(a, {})).rejects.toThrow(denied);
    await expect(saveBackupRemoteDir(a, "")).rejects.toThrow(denied);
    await expect(listAudit(a)).rejects.toThrow(denied);
    for (const p of ["sensitive", "operate", "void", "settings", "users", "backup", "audit"] as Permission[])
      expect(can(a, p)).toBe(false);
  });

  it("người chỉ xem thấy phòng và tên khách, không nhận được mã cửa hay giấy tờ", async () => {
    const room = await db.room.create({
      data: { roomNumber: "P101", floor: 1, dailyPrice: 1, weekendPrice: 1, monthlyPrice: 1, doorCode: "MACUA99" },
    });
    const guest = await db.guest.create({ data: { fullName: "Emma", nationality: "GB", idNumber: "HOCHIEU77", phone: "0900000077" } });
    await db.booking.create({
      data: {
        code: "B1",
        roomId: room.id,
        primaryGuestId: guest.id,
        type: "SHORT_TERM",
        checkInDate: today(),
        checkOutDate: addDays(today(), 2),
        status: "CHECKED_IN",
        guests: { create: { guestId: guest.id } },
      },
    });
    const overview = await getOverview(viewer.actor);
    expect(overview.rooms[0]).toMatchObject({ state: "OCCUPIED", stay: { guestName: "Emma", undeclared: 1 } });
    expect(JSON.stringify(overview)).not.toMatch(/MACUA99|HOCHIEU77|0900000077/);
  });

  it("chưa đổi mật khẩu tạm thì chưa làm được gì", async () => {
    const { username, password } = await users.createUser(admin.actor, { username: "moi", fullName: "Mới", role: "ADMIN" });
    const s = await session(username, password);
    expect(() => assertCan(s.actor, "view")).toThrow("đổi mật khẩu");
    await expect(changeOwnPassword(s.actor, { currentPassword: password, newPassword: "ngan" }, s.token)).rejects.toThrow("ngắn");
    await changeOwnPassword(s.actor, { currentPassword: password, newPassword: "mot-mat-khau-dai" }, s.token);
    expect(can((await actorFromToken(s.token))!, "settings")).toBe(true);
    expect((await actorFromToken(s.token))!.mustChangePassword).toBe(false);
  });

  it("luôn còn ít nhất một quản lý, và khóa tài khoản thì đăng xuất ngay", async () => {
    const self = await db.user.findUniqueOrThrow({ where: { id: admin.id } });
    await expect(
      users.updateUser(admin.actor, { id: self.id, version: self.version, fullName: "x", role: "VIEWER", isActive: true }),
    ).rejects.toThrow("tự hạ quyền");
    const other = await createActor("tam", "VIEWER");
    await users.updateUser(admin.actor, { id: other.id, version: 1, fullName: "Tạm", role: "VIEWER", isActive: false });
    expect(await actorFromToken(other.token)).toBeNull();
    await expect(login("tam", PASSWORD)).rejects.toThrow("Sai tên");
  });

  it("hai người cùng sửa một tài khoản: người lưu sau bị báo", async () => {
    const u = await createActor("chung", "VIEWER");
    const edit = (fullName: string) => users.updateUser(admin.actor, { id: u.id, version: 1, fullName, role: "VIEWER", isActive: true });
    await edit("Lần 1");
    await expect(edit("Lần 2")).rejects.toThrow("người khác thay đổi");
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).fullName).toBe("Lần 1");
  });
});

describe("ủy quyền tạm thời", () => {
  it("có hiệu lực đúng khoảng ngày rồi tự hết", async () => {
    const u = await createActor("uyquyen", "VIEWER");
    const from = addDays(today(), 10);
    const to = addDays(today(), 12);
    await users.grantAccess(admin.actor, { userId: u.id, from, to });
    const roleAt = async (at: Date) => {
      vi.useFakeTimers({ now: at, toFake: ["Date"] });
      try {
        return (await actorFromToken(u.token))!.effectiveRole;
      } finally {
        vi.useRealTimers();
      }
    };
    expect(await roleAt(new Date())).toBe("VIEWER");
    expect(await roleAt(new Date(startOfDay(from).getTime() - 1000))).toBe("VIEWER");
    expect(await roleAt(startOfDay(from))).toBe("OPERATOR");
    expect(await roleAt(new Date(startOfDay(addDays(to, 1)).getTime() - 1000))).toBe("OPERATOR");
    expect(await roleAt(startOfDay(addDays(to, 1)))).toBe("VIEWER");
  });

  it("cho vận hành nhưng không cho đụng cấu hình, tài khoản, sao lưu; thu lại là mất ngay", async () => {
    const u = await createActor("trongnha", "VIEWER");
    await users.grantAccess(admin.actor, { userId: u.id, from: today(), to: today() });
    const actor = (await actorFromToken(u.token))!;
    expect(["view", "sensitive", "operate"].every((p) => can(actor, p as Permission))).toBe(true);
    expect(["void", "settings", "users", "backup", "audit"].some((p) => can(actor, p as Permission))).toBe(false);
    await expect(users.grantAccess(actor, { userId: u.id, from: today(), to: addDays(today(), 30) })).rejects.toThrow("không có quyền");
    const grant = await db.roleGrant.findFirstOrThrow({ where: { userId: u.id } });
    await users.revokeGrant(admin.actor, grant.id);
    expect((await actorFromToken(u.token))!.effectiveRole).toBe("VIEWER");
  });

  it("từ chối khoảng ngày sai, quá dài, chồng nhau", async () => {
    const u = await createActor("ngay", "VIEWER");
    const grant = (from: string, to: string) => users.grantAccess(admin.actor, { userId: u.id, from, to });
    const t = today();
    await expect(grant(addDays(t, 2), t)).rejects.toThrow("không hợp lệ");
    await expect(grant(addDays(t, -5), addDays(t, -1))).rejects.toThrow("không hợp lệ");
    await expect(grant(t, addDays(t, 200))).rejects.toThrow("quá dài");
    await expect(grant("2027-02-30", "2027-03-01")).rejects.toThrow("kiểm tra lại");
    await grant(t, addDays(t, 5));
    await expect(grant(addDays(t, 5), addDays(t, 8))).rejects.toThrow("đã được ủy quyền");
    await expect(users.grantAccess(admin.actor, { userId: admin.id, from: t, to: t })).rejects.toThrow("đã có quyền");
  });
});

describe("nhật ký", () => {
  it("ghi người làm và không bao giờ chứa mật khẩu", async () => {
    const { entries } = await listAudit(admin.actor);
    expect(entries.some((e) => e.summary.startsWith("Ủy quyền cho") && e.user?.fullName === "sep")).toBe(true);
    expect(JSON.stringify(await db.auditLog.findMany())).not.toContain("scrypt$");
  });
});

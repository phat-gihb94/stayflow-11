import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { blobName, decodeBackup, encodeBackup } from "@/lib/backup/format";
import { ensureKey, formatKey, parseKey, saveKey } from "@/lib/backup/key";
import { isBackupDue } from "@/lib/backup/scheduler";
import { createBackup, listBackups, previewBackup, readStatus, restoreBackup, selectExpired, type BackupInfo } from "@/lib/backup/service";
import { db } from "@/lib/db";
import { backupDir, uploadsDir } from "@/lib/paths";
import { actorFromToken } from "@/server/auth";
import { saveBackupRemoteDir } from "@/server/settings";
import { createActor, useTempData } from "./helpers";

const root = useTempData("backup");
const drive = path.join(root, "drive");
const SECRET = "HO-CHIEU-BI-MAT-0042";
let admin: Awaited<ReturnType<typeof createActor>>;

beforeAll(async () => {
  admin = await createActor("sep", "ADMIN");
  await saveBackupRemoteDir(admin.actor, drive);
  await db.guest.create({ data: { fullName: "Emma", idNumber: SECRET } });
  fs.mkdirSync(path.join(uploadsDir(), "2026"), { recursive: true });
  fs.writeFileSync(path.join(uploadsDir(), "2026/ho-chieu.jpg"), SECRET.repeat(50));
});

const walk = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe("khóa", () => {
  it("in ra rồi nhập lại được, kể cả gõ thường, thiếu gạch, nhầm O với 0", () => {
    const key = randomBytes(32);
    const text = formatKey(key);
    expect(parseKey(text).equals(key)).toBe(true);
    expect(parseKey(text.toLowerCase().replaceAll("-", " ").replaceAll("0", "o").replaceAll("1", "l")).equals(key)).toBe(true);
  });
  it("phát hiện chép sai một ký tự", () => {
    const text = formatKey(randomBytes(32));
    for (const i of [0, 7, 30, text.length - 2]) {
      if (text[i] === "-") continue;
      expect(() => parseKey(text.slice(0, i) + (text[i] === "A" ? "B" : "A") + text.slice(i + 1))).toThrow("Khóa không đúng");
    }
  });
});

describe("mã hóa", () => {
  const manifest = { createdAt: "", lastMigration: "", counts: { rooms: 0, guests: 0, bookings: 0, users: 0 }, files: [] };
  it("sai khóa, sửa một byte hay cắt cụt file đều bị từ chối", () => {
    const key = randomBytes(32);
    const data = encodeBackup(key, manifest, Buffer.from("noi dung"));
    expect(decodeBackup(key, data).database.toString()).toBe("noi dung");
    expect(() => decodeBackup(randomBytes(32), data)).toThrow("sai khóa");
    for (const at of [8, 30, 60, data.length - 1]) {
      const bad = Buffer.from(data);
      bad[at] ^= 1;
      expect(() => decodeBackup(key, bad)).toThrow();
    }
    expect(() => decodeBackup(key, data.subarray(0, data.length - 5))).toThrow("hỏng");
  });
});

describe("sao lưu và khôi phục", () => {
  it("bản trên máy và trên Drive không lộ dữ liệu khách", async () => {
    const { driveError } = await createBackup();
    expect(driveError).toBeNull();
    for (const dir of [backupDir(), drive]) {
      const files = walk(dir);
      expect(files.length).toBe(2);
      for (const f of files) expect(fs.readFileSync(f).includes(SECRET)).toBe(false);
    }
  });

  it("khôi phục lại đúng dữ liệu và ảnh, đăng xuất mọi người, giữ bản hiện tại", async () => {
    const [good] = listBackups("drive");
    expect(previewBackup("drive", good.name)).toMatchObject({ counts: { guests: 1 }, photos: 1, missing: 0 });

    await db.guest.updateMany({ data: { fullName: "Đã bị sửa nhầm" } });
    fs.writeFileSync(path.join(uploadsDir(), "2026/ho-chieu.jpg"), "hỏng");
    const { safetyBackup } = await restoreBackup("drive", good.name, undefined, "Sếp Lan");

    expect((await db.guest.findFirstOrThrow()).fullName).toBe("Emma");
    expect(fs.readFileSync(path.join(uploadsDir(), "2026/ho-chieu.jpg"), "utf8")).toBe(SECRET.repeat(50));
    expect(await actorFromToken(admin.token)).toBeNull();
    expect((await db.setting.findFirstOrThrow()).backupRemoteDir).toBe(drive);
    expect((await db.auditLog.findFirstOrThrow({ where: { action: "RESTORE" } })).summary).toContain("Sếp Lan");

    await restoreBackup("local", safetyBackup!);
    expect((await db.guest.findFirstOrThrow()).fullName).toBe("Đã bị sửa nhầm");
    expect(fs.readdirSync(process.env.DATA_DIR!).filter((n) => n.startsWith(".tmp"))).toEqual([]);
  });

  it("máy mới với khóa khác: phải nhập khóa cũ, sau đó tiếp tục dùng khóa cũ", async () => {
    const oldKey = ensureKey();
    const [backup] = listBackups("drive");
    saveKey(randomBytes(32));
    await expect(restoreBackup("drive", backup.name)).rejects.toThrow("sai khóa");
    await restoreBackup("drive", backup.name, oldKey);
    expect(ensureKey().equals(oldKey)).toBe(true);
    expect(fs.readdirSync(process.env.DATA_DIR!).some((n) => n.startsWith("backup.key.cu-"))).toBe(true);
  });

  it("thiếu ảnh hoặc sai tên file thì dừng, không đụng dữ liệu đang chạy", async () => {
    await createBackup();
    const [latest] = listBackups("drive");
    const before = await db.guest.findFirstOrThrow();
    fs.renameSync(path.join(drive, "files"), path.join(drive, "files-x"));
    await expect(restoreBackup("drive", latest.name)).rejects.toThrow("Thiếu ảnh");
    fs.renameSync(path.join(drive, "files-x"), path.join(drive, "files"));
    expect(await db.guest.findFirstOrThrow()).toEqual(before);
    await expect(restoreBackup("local", "../../data/stayflow.db")).rejects.toThrow("không hợp lệ");
  });

  it("Drive hỏng thì vẫn có bản trên máy và có báo lỗi", async () => {
    fs.renameSync(drive, `${drive}-x`);
    const { name, driveError } = await createBackup();
    expect(driveError).toContain("Không tìm thấy thư mục");
    expect(readStatus().driveError).toBe(driveError);
    expect(listBackups("local")[0].name).toBe(name);
    fs.renameSync(`${drive}-x`, drive);
  });

  it("tên ảnh mã hóa không phải là mã băm trần của nội dung", () => {
    const content = Buffer.from("x");
    expect(blobName(randomBytes(32), content)).not.toBe(blobName(randomBytes(32), content));
  });
});

describe("lịch", () => {
  const min = 60_000;
  const now = Date.parse("2027-01-10T05:00:00Z");
  const base = { now, lastSuccess: now - 120 * min, lastError: null, firstChange: null, lastChange: null };
  it("chờ 15 phút yên, tối đa 1 giờ, và mỗi ngày một bản", () => {
    expect(isBackupDue(base)).toBe(false);
    expect(isBackupDue({ ...base, firstChange: now - 10 * min, lastChange: now - 10 * min })).toBe(false);
    expect(isBackupDue({ ...base, firstChange: now - 16 * min, lastChange: now - 16 * min })).toBe(true);
    expect(isBackupDue({ ...base, firstChange: now - 61 * min, lastChange: now - min })).toBe(true);
    expect(isBackupDue({ ...base, lastSuccess: now - 24 * 60 * min })).toBe(true);
    expect(isBackupDue({ ...base, lastSuccess: null })).toBe(true);
    expect(isBackupDue({ ...base, lastSuccess: null, lastError: now - 5 * min })).toBe(false);
  });

  it("giữ 10 bản mới nhất và bản cuối mỗi ngày", () => {
    const at = (h: number): BackupInfo => ({ name: `${h}`, place: "drive", size: 0, createdAt: new Date(now - h * 60 * min) });
    const all = Array.from({ length: 24 * 40 }, (_, h) => at(h)); // mỗi giờ một bản, 40 ngày
    const expired = new Set(selectExpired(all, 30).map((b) => b.name));
    const kept = all.filter((b) => !expired.has(b.name));
    expect(kept.slice(0, 10).map((b) => b.name)).toEqual(all.slice(0, 10).map((b) => b.name));
    expect(new Set(kept.map((b) => new Date(b.createdAt.getTime() + 7 * 60 * min).toISOString().slice(0, 10))).size).toBe(30);
    expect(kept.length).toBeLessThanOrEqual(40);
  });
});

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import Database from "better-sqlite3";
import { toDay } from "@/lib/dates";
import { withDatabaseClosed } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { backupDir, backupStatusFile, dataDir, dbFile, dbUrl, uploadsDir } from "@/lib/paths";
import { blobName, decodeBackup, decodeBlob, decodeManifest, encodeBackup, encodeBlob, type Manifest } from "./format";
import { ensureKey, replaceKey } from "./key";

const NAME = /^stayflow-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z\.sfbak$/;
const KEEP_NEWEST = 10;
const KEEP_DAYS = { local: 7, drive: 30 } as const;

export type Place = "local" | "drive";
export type BackupInfo = { name: string; place: Place; createdAt: Date; size: number };
export type BackupStatus = {
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  /** Bản trên máy thành công nhưng Drive lỗi thì ghi ở đây. */
  driveError: string | null;
};

// Hai lượt sao lưu/khôi phục không được chạy chồng nhau.
const g = globalThis as unknown as { __stayflowBackupQueue?: Promise<unknown> };
function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = (g.__stayflowBackupQueue ?? Promise.resolve()).then(job, job);
  g.__stayflowBackupQueue = run.catch(() => {});
  return run;
}

export function readStatus(): BackupStatus {
  const empty = { lastSuccessAt: null, lastError: null, lastErrorAt: null, driveError: null };
  try {
    return { ...empty, ...JSON.parse(fs.readFileSync(backupStatusFile(), "utf8")) };
  } catch {
    return empty;
  }
}

function writeStatus(patch: Partial<BackupStatus>) {
  fs.mkdirSync(dataDir(), { recursive: true });
  writeAtomic(backupStatusFile(), Buffer.from(JSON.stringify({ ...readStatus(), ...patch }, null, 2)));
}

/** Ghi ra file tạm rồi đổi tên, để Drive không tải lên một file đang ghi dở. */
function writeAtomic(file: string, data: Buffer) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function tempDir() {
  const dir = path.join(dataDir(), `.tmp-${randomBytes(6).toString("hex")}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function listUploads(dir = uploadsDir(), prefix = ""): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? listUploads(path.join(dir, e.name), `${prefix}${e.name}/`) : [`${prefix}${e.name}`],
  );
}

function inspect(file: string) {
  const conn = new Database(file, { readonly: true });
  try {
    const check = conn.pragma("quick_check", { simple: true });
    if (check !== "ok") throw new AppError(`Database trong bản sao lưu bị hỏng: ${check}`);
    const count = (table: string) => (conn.prepare(`SELECT count(*) n FROM "${table}"`).get() as { n: number }).n;
    const row = conn
      .prepare("SELECT migration_name m FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1")
      .get() as { m: string } | undefined;
    return {
      lastMigration: row?.m ?? "",
      remoteDir: (conn.prepare("SELECT backupRemoteDir d FROM Setting WHERE id = 1").get() as { d: string } | undefined)?.d ?? "",
      counts: { rooms: count("Room"), guests: count("Guest"), bookings: count("Booking"), users: count("User") },
    };
  } finally {
    conn.close();
  }
}

function driveDir() {
  if (!fs.existsSync(dbFile())) return "";
  const conn = new Database(dbFile(), { readonly: true });
  try {
    return (conn.prepare("SELECT backupRemoteDir d FROM Setting WHERE id = 1").get() as { d: string } | undefined)?.d ?? "";
  } finally {
    conn.close();
  }
}

const dirOf = (place: Place) => (place === "local" ? backupDir() : driveDir());

export function listBackups(place: Place): BackupInfo[] {
  const dir = dirOf(place);
  if (!dir || !fs.existsSync(dir)) return [];
  return listIn(dir, place);
}

function listIn(dir: string, place: Place): BackupInfo[] {
  return fs
    .readdirSync(dir)
    .flatMap((name) => {
      const m = NAME.exec(name);
      if (!m) return [];
      return [{
        name,
        place,
        createdAt: new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`),
        size: fs.statSync(path.join(dir, name)).size,
      }];
    })
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Giữ 10 bản mới nhất, và bản cuối của mỗi ngày trong N ngày gần nhất. */
export function selectExpired(backups: BackupInfo[], keepDays: number) {
  const days = new Set<string>();
  return backups.filter((b, i) => {
    const day = toDay(b.createdAt);
    const newestOfDay = !days.has(day);
    if (newestOfDay && days.size < keepDays) {
      days.add(day);
      return false;
    }
    return i >= KEEP_NEWEST;
  });
}

function prune(dir: string, place: Place, key: Buffer) {
  const expired = selectExpired(listIn(dir, place), KEEP_DAYS[place]);
  for (const b of expired) fs.rmSync(path.join(dir, b.name), { force: true });
  const blobs = path.join(dir, "files");
  if (expired.length === 0 || !fs.existsSync(blobs)) return;
  // Chỉ xóa ảnh khi đọc được danh sách của MỌI bản còn lại, để không xóa nhầm.
  const used = new Set<string>();
  try {
    for (const b of listIn(dir, place))
      for (const f of decodeManifest(key, fs.readFileSync(path.join(dir, b.name))).files) used.add(f.blob);
  } catch {
    return;
  }
  for (const name of fs.readdirSync(blobs))
    if (name.endsWith(".sfenc") && !used.has(name)) fs.rmSync(path.join(blobs, name), { force: true });
}

function store(dir: string, name: string, data: Buffer, manifest: Manifest, key: Buffer) {
  const blobs = path.join(dir, "files");
  fs.mkdirSync(blobs, { recursive: true });
  // Ảnh trước, file chính sau: có file chính nghĩa là bản sao lưu đã đầy đủ.
  for (const f of manifest.files) {
    const target = path.join(blobs, f.blob);
    if (!fs.existsSync(target))
      writeAtomic(target, encodeBlob(key, f.blob, fs.readFileSync(path.join(uploadsDir(), f.path))));
  }
  writeAtomic(path.join(dir, name), data);
}

/** Tạo bản sao lưu, tự mở lại để kiểm tra, rồi chép sang Google Drive nếu đã cấu hình. */
export const createBackup = () =>
  exclusive(async () => {
    try {
      return backupNow();
    } catch (e) {
      writeStatus({ lastError: e instanceof Error ? e.message : String(e), lastErrorAt: new Date().toISOString() });
      throw e;
    }
  });

function backupNow() {
  const key = ensureKey();
  const tmp = tempDir();
  try {
    // VACUUM INTO chụp một bản nhất quán dù app vẫn đang ghi.
    const snapshot = path.join(tmp, "snapshot.db");
    const live = new Database(dbFile(), { readonly: true });
    try {
      live.prepare("VACUUM INTO ?").run(snapshot);
    } finally {
      live.close();
    }
    const { lastMigration, counts, remoteDir } = inspect(snapshot);
    const now = new Date();
    const manifest: Manifest = {
      createdAt: now.toISOString(),
      lastMigration,
      counts,
      files: listUploads().map((p) => {
        const content = fs.readFileSync(path.join(uploadsDir(), p));
        return { path: p, blob: blobName(key, content), size: content.length };
      }),
    };
    const name = `stayflow-${now.toISOString().replace(/[:.]/g, "")}.sfbak`;
    const data = encodeBackup(key, manifest, fs.readFileSync(snapshot));

    store(backupDir(), name, data, manifest, key);
    const verify = path.join(tmp, "verify.db");
    fs.writeFileSync(verify, decodeBackup(key, fs.readFileSync(path.join(backupDir(), name))).database);
    inspect(verify);
    prune(backupDir(), "local", key);

    let driveError: string | null = null;
    if (remoteDir) {
      try {
        if (!fs.existsSync(remoteDir)) throw new Error(`Không tìm thấy thư mục ${remoteDir}. Google Drive đã chạy chưa?`);
        store(remoteDir, name, data, manifest, key);
        if (!fs.readFileSync(path.join(remoteDir, name)).equals(data)) throw new Error("File trên Drive không khớp.");
        prune(remoteDir, "drive", key);
      } catch (e) {
        driveError = e instanceof Error ? e.message : String(e);
      }
    }
    writeStatus({ lastSuccessAt: now.toISOString(), lastError: null, lastErrorAt: null, driveError });
    return { name, driveError };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function locate(place: Place, name: string) {
  if (!NAME.test(name)) throw new AppError("Tên file sao lưu không hợp lệ.");
  const dir = dirOf(place);
  const file = path.join(dir, name);
  if (!dir || !fs.existsSync(file)) throw new AppError("Không tìm thấy file sao lưu.");
  return { dir, file };
}

export function previewBackup(place: Place, name: string, key = ensureKey()) {
  const { dir, file } = locate(place, name);
  const manifest = decodeManifest(key, fs.readFileSync(file));
  const missing = manifest.files.filter((f) => !fs.existsSync(path.join(dir, "files", f.blob))).length;
  return { createdAt: manifest.createdAt, counts: manifest.counts, photos: manifest.files.length, missing };
}

const run = promisify(execFile);
const knownMigrations = () =>
  fs.readdirSync(path.resolve("prisma/migrations"), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();

async function upgradeSchema(file: string, lastMigration: string) {
  const newest = knownMigrations().at(-1) ?? "";
  if (lastMigration === newest) return;
  if (lastMigration > newest)
    throw new AppError("Bản sao lưu được tạo bởi phiên bản app mới hơn. Hãy cập nhật app trước.");
  await run(process.execPath, [path.resolve("node_modules/prisma/build/index.js"), "migrate", "deploy"], {
    env: { ...process.env, PRISMA_DB_URL: dbUrl(file) },
    timeout: 60_000,
  });
}

/**
 * Khôi phục. Mọi thứ được giải mã và kiểm tra ở thư mục tạm trước, dữ liệu đang chạy
 * chỉ bị thay ở bước cuối. Trước đó luôn tạo một bản sao lưu của dữ liệu hiện tại.
 */
export async function restoreBackup(place: Place, name: string, enteredKey?: Buffer, by = "dòng lệnh trên máy chủ") {
  const { dir, file } = locate(place, name);
  const key = enteredKey ?? ensureKey();
  const { manifest, database } = decodeBackup(key, fs.readFileSync(file));
  const hasLive = fs.existsSync(dbFile());
  const tmp = tempDir();
  try {
    const newDb = path.join(tmp, "restored.db");
    fs.writeFileSync(newDb, database);
    await upgradeSchema(newDb, inspect(newDb).lastMigration);

    const newUploads = path.join(tmp, "uploads");
    fs.mkdirSync(newUploads);
    for (const f of manifest.files) {
      const target = path.resolve(newUploads, f.path);
      if (!target.startsWith(newUploads + path.sep)) throw new AppError("Danh sách ảnh không hợp lệ.");
      const blob = path.join(dir, "files", f.blob);
      if (!fs.existsSync(blob)) throw new AppError("Thiếu ảnh trong bản sao lưu. Chờ Google Drive tải về đủ rồi thử lại.");
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, decodeBlob(key, f.blob, fs.readFileSync(blob)));
    }

    const safety = hasLive ? await createBackup() : null;

    // Giữ cấu hình thư mục Drive của máy này, và đăng xuất mọi phiên cũ.
    const conn = new Database(newDb);
    try {
      conn.prepare("UPDATE Setting SET backupRemoteDir = ? WHERE id = 1").run(driveDir());
      conn.prepare("DELETE FROM Session").run();
      conn.prepare("INSERT INTO AuditLog (action, entity, summary, viaGrant, createdAt) VALUES ('RESTORE', 'Backup', ?, 0, ?)")
        .run(`Khôi phục từ bản sao lưu ${name}, thực hiện bởi ${by}`, new Date().toISOString());
      conn.pragma("wal_checkpoint(TRUNCATE)");
      conn.pragma("journal_mode = DELETE");
    } finally {
      conn.close();
    }

    await exclusive(() => withDatabaseClosed(() => swapIn(tmp, newDb, newUploads)));
    if (enteredKey) replaceKey(enteredKey); // khóa đã in ra giấy vẫn dùng được cho các bản sau
    return { manifest, safetyBackup: safety?.name ?? null };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function swapIn(tmp: string, newDb: string, newUploads: string) {
  const old = path.join(tmp, "old");
  fs.mkdirSync(old);
  const moved: [from: string, to: string][] = [];
  const move = (from: string, to: string) => {
    if (!fs.existsSync(from)) return;
    fs.renameSync(from, to);
    moved.push([from, to]);
  };
  try {
    for (const suffix of ["", "-wal", "-shm"]) move(dbFile() + suffix, path.join(old, `db${suffix}`));
    move(uploadsDir(), path.join(old, "uploads"));
    move(newDb, dbFile());
    move(newUploads, uploadsDir());
  } catch (e) {
    for (const [from, to] of moved.reverse()) fs.renameSync(to, from);
    throw e;
  }
}

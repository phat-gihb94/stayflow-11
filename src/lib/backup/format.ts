import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { AppError } from "@/lib/errors";

/*
 * File .sfbak:  "SFBAK1" | backupId(16) | khối manifest | khối database
 * File .sfenc:  "SFENC1" | khối ảnh
 * Khối:         độ dài(4, BE) | iv(12) | tag(16) | dữ liệu AES-256-GCM
 *
 * Manifest đứng trước để đọc được danh sách ảnh và số liệu mà không cần giải mã database.
 * AAD gắn mỗi khối với đúng bản sao lưu và đúng vai trò, nên không ghép lẫn được.
 */
const BACKUP_MAGIC = Buffer.from("SFBAK1");
const BLOB_MAGIC = Buffer.from("SFENC1");
const HEADER = 4 + 12 + 16;

export type Manifest = {
  createdAt: string;
  lastMigration: string;
  counts: { rooms: number; guests: number; bookings: number; users: number };
  files: { path: string; blob: string; size: number }[];
};

const subKey = (key: Buffer, purpose: string) =>
  Buffer.from(hkdfSync("sha256", key, Buffer.alloc(0), `stayflow:${purpose}`, 32));

function seal(key: Buffer, plain: Buffer, aad: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  return Buffer.concat([length, iv, cipher.getAuthTag(), body]);
}

function open(key: Buffer, data: Buffer, offset: number, aad: Buffer) {
  const damaged = new AppError("File sao lưu bị hỏng hoặc chưa tải về đủ.");
  if (data.length < offset + HEADER) throw damaged;
  const end = offset + HEADER + data.readUInt32BE(offset);
  if (data.length < end) throw damaged;
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(offset + 4, offset + 16));
  decipher.setAAD(aad);
  decipher.setAuthTag(data.subarray(offset + 16, offset + HEADER));
  try {
    const plain = Buffer.concat([decipher.update(data.subarray(offset + HEADER, end)), decipher.final()]);
    return { plain, end };
  } catch {
    throw new AppError("Không giải mã được: sai khóa, hoặc file đã bị thay đổi.", {
      key: "Khóa không khớp với bản sao lưu này.",
    });
  }
}

export function encodeBackup(key: Buffer, manifest: Manifest, database: Buffer) {
  const id = randomBytes(16);
  const k = subKey(key, "backup");
  const aad = (part: string) => Buffer.concat([BACKUP_MAGIC, id, Buffer.from(part)]);
  return Buffer.concat([
    BACKUP_MAGIC,
    id,
    seal(k, Buffer.from(JSON.stringify(manifest)), aad("manifest")),
    seal(k, gzipSync(database), aad("database")),
  ]);
}

function openManifest(key: Buffer, data: Buffer) {
  if (!data.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC))
    throw new AppError("Đây không phải file sao lưu của StayFlow.");
  const start = BACKUP_MAGIC.length + 16;
  const id = data.subarray(BACKUP_MAGIC.length, start);
  const k = subKey(key, "backup");
  const aad = (part: string) => Buffer.concat([BACKUP_MAGIC, id, Buffer.from(part)]);
  const { plain, end } = open(k, data, start, aad("manifest"));
  return { manifest: JSON.parse(plain.toString()) as Manifest, end, k, aad };
}

export const decodeManifest = (key: Buffer, data: Buffer) => openManifest(key, data).manifest;

export function decodeBackup(key: Buffer, data: Buffer) {
  const { manifest, end, k, aad } = openManifest(key, data);
  return { manifest, database: gunzipSync(open(k, data, end, aad("database")).plain) };
}

/** Tên file ảnh mã hóa: cùng nội dung thì cùng tên, nhưng không suy ngược ra ảnh gốc. */
export const blobName = (key: Buffer, content: Buffer) =>
  `${createHmac("sha256", subKey(key, "blob-name")).update(content).digest("hex")}.sfenc`;

export const encodeBlob = (key: Buffer, name: string, content: Buffer) =>
  Buffer.concat([BLOB_MAGIC, seal(subKey(key, "blob"), content, Buffer.concat([BLOB_MAGIC, Buffer.from(name)]))]);

export function decodeBlob(key: Buffer, name: string, data: Buffer) {
  if (!data.subarray(0, BLOB_MAGIC.length).equals(BLOB_MAGIC)) throw new AppError("File ảnh sao lưu bị hỏng.");
  return open(subKey(key, "blob"), data, BLOB_MAGIC.length, Buffer.concat([BLOB_MAGIC, Buffer.from(name)])).plain;
}

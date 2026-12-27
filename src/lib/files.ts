import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { AppError } from "./errors";
import { uploadsDir } from "./paths";

export const MAX_UPLOAD_MB = 15;

function resolveInside(relative: string) {
  const full = path.resolve(uploadsDir(), relative);
  if (!full.startsWith(uploadsDir() + path.sep)) throw new AppError("Đường dẫn file không hợp lệ.");
  return full;
}

function store(folder: string, ext: string, data: Buffer) {
  const relative = `${folder}/${randomBytes(16).toString("hex")}.${ext}`;
  const full = resolveInside(relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data, { mode: 0o600 });
  return relative;
}

const assertSize = (data: Buffer) => {
  if (data.length === 0) throw new AppError("Hãy chọn một file.");
  if (data.length > MAX_UPLOAD_MB * 1_048_576) throw new AppError(`File quá lớn, tối đa ${MAX_UPLOAD_MB} MB.`);
};

/** Mã hóa lại ảnh: xoay đúng chiều, thu nhỏ, và bỏ thông tin vị trí chụp trong file gốc. */
export async function cleanPhoto(data: Buffer) {
  assertSize(data);
  try {
    const image = sharp(data, { limitInputPixels: 60_000_000 });
    const { format } = await image.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error("format");
    return await image.rotate().resize(1800, 1800, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 82 }).toBuffer();
  } catch {
    throw new AppError("Không đọc được ảnh. Hãy dùng ảnh JPG, PNG hoặc WebP.");
  }
}

export const storePhoto = async (folder: string, data: Buffer) => store(folder, "jpg", await cleanPhoto(data));

/**
 * Lưu các ảnh rồi chạy việc ghi vào database. Việc ghi hỏng thì xóa ảnh vừa lưu,
 * để không còn ảnh giấy tờ nằm lại mà không ai biết.
 */
export async function withPhotos<K extends string, T>(folder: string, photos: Partial<Record<K, Buffer>>, job: (saved: Partial<Record<K, string>>) => Promise<T>): Promise<T> {
  const saved: Partial<Record<K, string>> = {};
  try {
    for (const [key, data] of Object.entries(photos) as [K, Buffer | undefined][]) if (data) saved[key] = await storePhoto(folder, data);
    return await job(saved);
  } catch (e) {
    (Object.values(saved) as string[]).forEach(removeStored);
    throw e;
  }
}

export function storePdf(folder: string, data: Buffer) {
  assertSize(data);
  if (data.subarray(0, 5).toString("latin1") !== "%PDF-") throw new AppError("Hợp đồng phải là file PDF.");
  return store(folder, "pdf", data);
}

export function readStored(relative: string) {
  const full = resolveInside(relative);
  return fs.existsSync(full) ? fs.readFileSync(full) : null;
}

export const removeStored = (relative: string | null | undefined) => {
  if (relative) fs.rmSync(resolveInside(relative), { force: true });
};

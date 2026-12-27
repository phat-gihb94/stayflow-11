import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { ensureKey, hasKey } from "./backup/key";

/**
 * Mã hóa một chuỗi bí mật trước khi ghi vào database. Khóa suy ra từ data/backup.key, file này không nằm
 * trong database và không nằm trong bản sao lưu, nên chỉ có database thì không đọc được.
 */
const subKey = () => Buffer.from(hkdfSync("sha256", ensureKey(), Buffer.alloc(0), "stayflow:mail", 32));

export function sealSecret(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", subKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

/** null khi khóa đã đổi (ví dụ khôi phục sang máy khác): phải nhập lại. */
export function openSecret(sealed: string) {
  if (!sealed || !hasKey()) return null;
  try {
    const data = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", subKey(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

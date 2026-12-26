import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { AppError } from "@/lib/errors";
import { backupKeyFile } from "@/lib/paths";

// Base32 Crockford: không có I, L, O, U nên chép tay ít nhầm.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const KEY_BYTES = 32;
const CHECK_BYTES = 3;

const checksum = (key: Buffer) => createHash("sha256").update(key).digest().subarray(0, CHECK_BYTES);

/** Khóa dạng chữ để in ra giấy, có mã kiểm tra để phát hiện chép sai. */
export function formatKey(key: Buffer) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of Buffer.concat([key, checksum(key)])) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >>> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join("-");
}

export function parseKey(text: string): Buffer {
  const invalid = new AppError("Khóa không đúng.", { key: "Khóa không đúng. Kiểm tra lại từng nhóm ký tự." });
  const chars = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of chars) {
    const n = ALPHABET.indexOf(c);
    if (n < 0) throw invalid;
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((value >>> bits) & 255);
    }
    value &= (1 << bits) - 1;
  }
  const all = Buffer.from(bytes);
  if (all.length !== KEY_BYTES + CHECK_BYTES) throw invalid;
  const key = all.subarray(0, KEY_BYTES);
  if (!checksum(key).equals(all.subarray(KEY_BYTES))) throw invalid;
  return key;
}

export const hasKey = () => fs.existsSync(backupKeyFile());

export function saveKey(key: Buffer) {
  fs.mkdirSync(path.dirname(backupKeyFile()), { recursive: true });
  const tmp = `${backupKeyFile()}.tmp`;
  fs.writeFileSync(tmp, `${formatKey(key)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, backupKeyFile());
}

/** Tạo khóa lần đầu; không bao giờ ghi đè khóa đã có. */
export function ensureKey(): Buffer {
  if (!hasKey()) saveKey(randomBytes(KEY_BYTES));
  return parseKey(fs.readFileSync(backupKeyFile(), "utf8"));
}

/** Đổi sang khóa khác; khóa cũ được giữ lại vì các bản sao lưu trước đó vẫn cần nó. */
export function replaceKey(key: Buffer) {
  if (hasKey()) {
    if (ensureKey().equals(key)) return;
    fs.copyFileSync(backupKeyFile(), `${backupKeyFile()}.cu-${Date.now()}`);
  }
  saveKey(key);
}

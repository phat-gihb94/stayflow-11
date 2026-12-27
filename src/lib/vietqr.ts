import qrcode from "qrcode-generator";
import { fold } from "./text";

const field = (id: string, value: string) => `${id}${String(value.length).padStart(2, "0")}${value}`;

/** CRC-16/CCITT-FALSE theo chuẩn EMVCo. */
export function crc16(text: string) {
  let crc = 0xffff;
  for (const ch of text) {
    crc ^= ch.charCodeAt(0) << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Nội dung chuyển khoản: chỉ chữ không dấu và số, vì nhiều ngân hàng bỏ ký tự khác. */
export const transferNote = (code: string) => fold(code).replace(/[^a-z0-9 ]/g, "").toUpperCase().slice(0, 25);

/** Nội dung chuyển tiền cọc, khác với tiền phòng để dễ đối chiếu sao kê. */
export const depositNote = (code: string) => transferNote(`COC ${code}`);

/** Chuỗi VietQR chuyển nhanh tới số tài khoản. Tạo tại chỗ, không gửi gì ra ngoài. */
export function vietQrPayload(input: { bankBin: string; accountNo: string; amount: number; note: string }) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("amount");
  const account = field("00", input.bankBin) + field("01", input.accountNo);
  const body = [
    field("00", "01"),
    field("01", "12"),
    field("38", field("00", "A000000727") + field("01", account) + field("02", "QRIBFTTA")),
    field("53", "704"),
    field("54", String(input.amount)),
    field("58", "VN"),
    field("62", field("08", transferNote(input.note))),
    "6304",
  ].join("");
  return body + crc16(body);
}

/** Mã QR thành đường vẽ SVG: vuông `size` ô, gồm cả lề trắng 4 ô theo chuẩn. */
export function qrPath(text: string) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  return { size: n + 8, d };
}

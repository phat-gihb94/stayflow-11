/** 4500000 → "4.500.000 ₫" */
export const formatVnd = (amount: number) =>
  `${amount < 0 ? "-" : ""}${Math.abs(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")} ₫`;
/** 4500000 → "4.500.000", dùng cho ô nhập. */
export const formatAmount = (amount: number) => formatVnd(amount).slice(0, -2);
/** "4.500.000" → 4500000. Không đọc được thì trả NaN. */
export const parseAmount = (value: string | number) => {
  const digits = String(value).replace(/[.\s₫]/g, "");
  return /^\d{1,10}$/.test(digits) ? Number(digits) : NaN;
};
/** 4500000 → "VND 4,500,000", dùng trong câu tiếng Anh. */
export const formatVndEn = (amount: number) => `VND ${formatAmount(amount).replace(/\./g, ",")}`;

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
function readTriple(n: number, full: boolean) {
  const [h, t, u] = [Math.floor(n / 100), Math.floor(n / 10) % 10, n % 10];
  const words: string[] = [];
  if (h || full) words.push(DIGITS[h], "trăm");
  if (t > 1) words.push(DIGITS[t], "mươi");
  else if (t === 1) words.push("mười");
  else if (u && words.length) words.push("lẻ");
  if (u) words.push(u === 1 && t > 1 ? "mốt" : u === 5 && t > 0 ? "lăm" : DIGITS[u]);
  return words.join(" ");
}
/** 8500000 → "Tám triệu năm trăm nghìn đồng" */
export function vndInWords(amount: number) {
  if (amount === 0) return "Không đồng";
  const parts: string[] = [];
  for (const [size, unit] of [[1e9, "tỷ"], [1e6, "triệu"], [1e3, "nghìn"], [1, ""]] as const) {
    const n = Math.floor(amount / size) % 1000;
    if (n) parts.push(`${readTriple(n, parts.length > 0)} ${unit}`.trim());
  }
  const text = `${parts.join(" ")} đồng`;
  return text[0].toUpperCase() + text.slice(1);
}
/** 1350.5 → "1350,5", dùng cho chỉ số đồng hồ. */
export const formatReading = (value: number) => String(value).replace(".", ",");

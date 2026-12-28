const D = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];

/** Đọc nhóm 3 chữ số. full = phía trước còn số, nên phải đọc cả "không trăm". */
function triple(n: number, full: boolean) {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10;
  const out: string[] = [];
  if (h || full) out.push(D[h], "trăm");
  if (t > 1) out.push(D[t], "mươi");
  else if (t === 1) out.push("mười");
  else if (u && out.length) out.push("linh");
  if (u) out.push(u === 1 && t > 1 ? "mốt" : u === 4 && t > 1 ? "tư" : u === 5 && t ? "lăm" : D[u]);
  return out.join(" ");
}

function read(n: number, full: boolean): string {
  if (n >= 1e9) {
    const rest = n % 1e9;
    return `${read(Math.floor(n / 1e9), full)} tỷ${rest ? ` ${read(rest, true)}` : ""}`;
  }
  const out: string[] = [];
  for (const [unit, name] of [[1e6, " triệu"], [1e3, " nghìn"], [1, ""]] as const) {
    const group = Math.floor(n / unit) % 1000;
    if (group) out.push(triple(group, full || out.length > 0) + name);
  }
  return out.join(" ");
}

/** 1500000 → "Một triệu năm trăm nghìn đồng" */
export function moneyWords(n: number) {
  if (!Number.isSafeInteger(n)) return "";
  const s = `${n < 0 ? "âm " : ""}${n === 0 ? "không" : read(Math.abs(n), false)} đồng`;
  return s[0].toUpperCase() + s.slice(1);
}

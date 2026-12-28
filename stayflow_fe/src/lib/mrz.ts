import { countryFromPassport } from "./country-codes.ts";

/** Hai dòng mã ở cuối trang hộ chiếu (ICAO 9303, loại TD3). Phần đọc ảnh nằm ở passport.ts. */

const VALUE = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Mã kiểm tra: máy đọc nhầm một ký tự thì gần như luôn lệch. */
export const checkDigit = (s: string) => String([...s].reduce((sum, c, i) => sum + (c === "<" ? 0 : VALUE.indexOf(c)) * [7, 3, 1][i % 3], 0) % 10);

const TO_DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", B: "8", G: "6" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "6": "G", "8": "B" };
const swap = (s: string, map: Record<string, string>) => [...s].map((c) => map[c] ?? c).join("");

const PARTS = ["surname", "given", "issuer", "nationality", "number", "birth", "sex", "expiry"] as const;
type Part = (typeof PARTS)[number];
/** `unsure`: tên không có mã kiểm tra, nên true khi phần tên bị cắt hoặc có ký tự lạ. */
export type Mrz = Record<Part, string> & { unsure: boolean };
/** `edge`: đầu dòng có một ký tự thừa do mép trang bị đọc thành chữ, nên không được coi là chắc chắn. */
export interface Read { mrz: Mrz; edge: boolean }
export interface Merged { mrz: Mrz; doubt: Set<Part> }

function parseLines(first: string, second: string): Mrz | null {
  const digits = (from: number, to: number) => swap(second.slice(from, to), TO_DIGIT);
  const number = second.slice(0, 9);
  const [numberCheck, birth, expiry, last] = [digits(9, 10), digits(13, 20), digits(21, 28), digits(42, 44)];
  if (!/^\d{7}$/.test(birth) || !/^\d{7}$/.test(expiry) || !number.replace(/</g, "")) return null;
  if (checkDigit(number) !== numberCheck || checkDigit(birth.slice(0, 6)) !== birth[6] || checkDigit(expiry.slice(0, 6)) !== expiry[6]) return null;
  if (checkDigit(number + numberCheck + birth + expiry + second.slice(28, 42) + last[0]) !== last[1]) return null;

  const letters = (s: string) => swap(s, TO_LETTER).replace(/</g, "");
  const spaced = (s: string) => s.replace(/</g, " ").trim();
  const names = swap(first.slice(5), TO_LETTER);
  const [surname, given = "", ...rest] = names.split("<<");
  return {
    surname: spaced(surname), given: spaced(given), issuer: letters(first.slice(2, 5)), nationality: letters(second.slice(10, 13)),
    number: number.replace(/</g, ""), birth: birth.slice(0, 6), sex: second[20], expiry: expiry.slice(0, 6),
    unsure: !/^[A-Z ]+$/.test(spaced(`${surname}<${given}`)) || !!spaced(rest.join("<")) || !names.endsWith("<"),
  };
}

/** Tìm hai dòng mã trong chữ máy đọc được. Chỉ nhận khi khớp cả bốn mã kiểm tra. */
export function findMrz(text: string): Read | null {
  const lines = text.split("\n").map((raw) => ({ raw: raw.trim(), clean: raw.replace(/[^A-Z0-9<]/g, "") })).filter((l) => l.clean.length >= 36);
  for (let i = 0; i + 1 < lines.length; i++) {
    const first = lines[i].clean.replace(/^[^P]{1,2}(?=P[<A-Z])/, "");
    const second = lines[i + 1];
    // Chỉ bỏ ký tự đầu khi nó đứng rời hoặc là dấu "<": bỏ bừa một chữ có thể ra số khác mà vẫn khớp mã kiểm tra.
    const edge = second.clean.length === 45 && /^(<|\S\s)/.test(second.raw);
    if (first[0] !== "P" || first.length < 36 || first.length > 46 || (second.clean.length !== 44 && !edge)) continue;
    const mrz = parseLines(first.slice(0, 44).padEnd(44, "<"), edge ? second.clean.slice(1) : second.clean);
    if (mrz) return { mrz, edge };
  }
  return null;
}

function mostSeen(values: string[]): [value: string, times: number] {
  const count = new Map<string, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0];
}

/**
 * Gộp nhiều lần đọc cùng một ảnh. Số, ngày sinh, ngày hết hạn có mã kiểm tra nên phải giống hệt nhau;
 * tên và quốc tịch không có nên lấy kết quả gặp nhiều nhất. `doubt`: ô chưa có hai lần đọc trùng nhau.
 */
export function mergeReads(reads: Read[]): Merged | null {
  const key = (m: Mrz) => `${m.number}|${m.birth}|${m.expiry}`;
  const full = reads.filter((r) => !r.edge);
  const pool = (full.length ? full : reads).map((r) => r.mrz);
  if (!pool.length) return null;
  const [top, seen] = mostSeen(pool.map(key));
  if (pool.length - seen >= seen) return null;
  const group = pool.filter((m) => key(m) === top);
  const mrz = { ...group[0], unsure: group.every((m) => m.unsure) };
  const doubt = new Set<Part>();
  for (const f of PARTS) {
    const clean = f === "surname" || f === "given" ? group.filter((m) => !m.unsure) : group; // tên sạch hơn tên có ký tự lạ
    const [value, times] = mostSeen((clean.length ? clean : group).map((m) => m[f]));
    mrz[f] = value;
    if (times < 2 || !full.length) doubt.add(f);
  }
  return { mrz, doubt };
}
/** Mọi ô đã có hai lần đọc trùng nhau, không cần đọc thêm. */
export const certain = (m: Merged | null) => !!m && !m.doubt.size && !m.mrz.unsure;

/** Dòng nào trông giống mã hộ chiếu nhất, để biết ảnh đã đúng chiều chưa. Tối đa 44. */
export const mrzScore = (text: string) =>
  Math.max(0, ...text.split("\n").map((l) => l.replace(/\s/g, "")).filter((l) => /<{4}/.test(l) || /^P</.test(l)).map((l) => Math.min(44, l.length)));

function day(yymmdd: string, century: string) {
  const v = `${century}${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4)}`;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) ? v : "";
}

/** Giá trị điền vào hồ sơ khách. `check`: tên các ô phải nhìn lại trên hộ chiếu. `notes`: điều cần nói thêm. */
export interface PassportReading { values: Record<string, string>; issuer: string; check: string[]; notes: string[] }

export function fromPassport({ mrz: m, doubt }: Merged, today: string): PassportReading | null {
  const recent = day(m.birth, "20");
  const birth = recent && recent <= today ? recent : day(m.birth, "19");
  const expiry = day(m.expiry, "20");
  if (!birth || !expiry) return null;
  const nationality = countryFromPassport(m.nationality), issuer = countryFromPassport(m.issuer);
  const gender = { M: "MALE", F: "FEMALE" }[m.sex] ?? "";
  const name = `${m.surname} ${m.given}`.trim();
  const readable = /^[A-Z ]+$/.test(name);
  const vietnamese = nationality === "VN" && readable;
  const check = [
    readable && (m.unsure || vietnamese || doubt.has("surname") || doubt.has("given")) && "họ tên",
    doubt.has("number") && "số hộ chiếu",
    doubt.has("birth") && "ngày sinh",
    gender && doubt.has("sex") && "giới tính",
    // Quốc tịch không có mã kiểm tra riêng, nên so thêm với nước cấp hộ chiếu.
    nationality && (doubt.has("nationality") || nationality !== issuer) && "quốc tịch",
    doubt.has("expiry") && "ngày hết hạn",
    issuer && doubt.has("issuer") && "nơi cấp",
  ].filter((v) => typeof v === "string" && v !== "") as string[];
  const notes = [
    !readable && "Không đọc rõ họ tên, hãy tự nhập.",
    !nationality && "Không rõ quốc tịch, hãy tự chọn.",
    vietnamese && "Hộ chiếu ghi tên không dấu, hãy thêm dấu.",
    expiry < today && `Hộ chiếu đã hết hạn ngày ${expiry.split("-").reverse().join("/")}.`,
  ].filter((v) => typeof v === "string");
  return {
    values: { id_type: "PASSPORT", id_number: m.number, date_of_birth: birth, id_expiry: expiry, ...(readable && { full_name: name }), ...(nationality && { nationality }), ...(gender && { gender }) },
    issuer, check, notes,
  };
}

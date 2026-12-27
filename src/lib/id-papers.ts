import { countryFromPassport, countryName } from "./countries";
import { formatDay, isDay } from "./dates";
import { cccdIssuer } from "./issue-places";
import { fold } from "./text";

/** Thông tin đọc được từ ảnh, dùng để điền sẵn vào hồ sơ khách. Tên trường trùng tên ô trên form. */
export type PaperFields = Partial<Record<"fullName" | "gender" | "dateOfBirth" | "nationality" | "idType" | "idNumber" | "idIssueDate" | "idIssuePlace" | "idExpiry" | "permanentAddress", string>>;
export type PaperReading = {
  kind: "CCCD" | "PASSPORT";
  fields: PaperFields;
  /** Các ô máy chưa chắc, phải nhìn lại trên giấy tờ. */
  check: (keyof PaperFields)[];
  warnings: string[];
};

// ───────────── Mã QR trên CCCD ─────────────

/** "15041988" → "1988-04-15" */
function vnDay(v: string) {
  const day = v.replace(/^(\d{2})\/?(\d{2})\/?(\d{4})$/, "$3-$2-$1");
  return isDay(day) ? day : null;
}

/** Nội dung mã QR: số CCCD|số CMND cũ|họ tên|ngày sinh|giới tính|địa chỉ|ngày cấp. Mã QR khác thì trả về null. */
export function parseCccdQr(text: string): PaperReading | null {
  const [id, , name, birth, gender, address, issued] = text.normalize("NFC").split("|").map((s) => s.trim());
  const dateOfBirth = vnDay(birth ?? "");
  if (!/^\d{12}$/.test(id) || !name || name.length > 100 || !dateOfBirth) return null;
  const sex = { nam: "MALE", nu: "FEMALE" }[fold(gender ?? "")];
  const idIssueDate = vnDay(issued ?? "");
  const idIssuePlace = idIssueDate && cccdIssuer(idIssueDate);
  return {
    kind: "CCCD",
    fields: {
      idType: "CCCD",
      idNumber: id,
      fullName: name,
      dateOfBirth,
      nationality: "VN",
      ...(sex && { gender: sex }),
      ...(address && { permanentAddress: address.slice(0, 300) }),
      ...(idIssueDate && { idIssueDate }),
      ...(idIssuePlace && { idIssuePlace }),
    },
    check: idIssuePlace ? ["idIssuePlace"] : [],
    warnings: [],
  };
}

// ───────────── Hai dòng mã cuối trang hộ chiếu (ICAO 9303, loại TD3) ─────────────

const VALUE = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Mã kiểm tra: máy đọc nhầm một ký tự thì gần như luôn lệch. */
export const checkDigit = (s: string) => String([...s].reduce((sum, c, i) => sum + (c === "<" ? 0 : VALUE.indexOf(c)) * [7, 3, 1][i % 3], 0) % 10);

const TO_DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", B: "8", G: "6" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "6": "G", "8": "B" };
const swap = (s: string, map: Record<string, string>) => [...s].map((c) => map[c] ?? c).join("");

export type Mrz = {
  surname: string;
  givenNames: string;
  issuer: string;
  nationality: string;
  number: string;
  birth: string;
  sex: string;
  expiry: string;
  /** Tên không có mã kiểm tra: true khi phần tên bị cắt hoặc có ký tự lạ. */
  nameDoubt: boolean;
};

function parseLines(first: string, second: string): Mrz | null {
  const number = second.slice(0, 9);
  const digits = (from: number, to: number) => swap(second.slice(from, to), TO_DIGIT);
  const [numberCheck, birth, expiry, last] = [digits(9, 10), digits(13, 20), digits(21, 28), digits(42, 44)];
  if (checkDigit(number) !== numberCheck) return null;
  if (checkDigit(birth.slice(0, 6)) !== birth[6] || checkDigit(expiry.slice(0, 6)) !== expiry[6]) return null;
  if (checkDigit(number + numberCheck + birth + expiry + second.slice(28, 42) + last[0]) !== last[1]) return null;
  if (!/^\d{7}$/.test(birth) || !/^\d{7}$/.test(expiry) || !number.replace(/</g, "")) return null;

  const country = (s: string) => swap(s, TO_LETTER).replace(/</g, "");
  const names = swap(first.slice(5), TO_LETTER);
  const [surname, givenNames = "", ...rest] = names.split("<<");
  const clean = (s: string) => s.replace(/</g, " ").trim();
  return {
    surname: clean(surname),
    givenNames: clean(givenNames),
    issuer: country(first.slice(2, 5)),
    nationality: country(second.slice(10, 13)),
    number: number.replace(/</g, ""),
    birth: birth.slice(0, 6),
    sex: second[20],
    expiry: expiry.slice(0, 6),
    nameDoubt: !/^[A-Z ]+$/.test(clean(surname + "<" + givenNames)) || !!clean(rest.join("<")) || !names.endsWith("<"),
  };
}

/**
 * Tìm hai dòng mã trong chữ máy đọc được. Chỉ nhận khi khớp cả 4 mã kiểm tra.
 * `edge`: đầu dòng có một ký tự thừa do mép trang bị đọc thành chữ, nên không được coi là chắc chắn.
 */
export function findMrz(text: string): { mrz: Mrz; edge: boolean } | null {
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

const mostSeen = (values: string[]) => {
  const count = new Map<string, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0];
};
const READ_FIELDS = ["surname", "givenNames", "issuer", "nationality", "number", "birth", "sex", "expiry"] as const;

/**
 * Gộp nhiều lần đọc cùng một ảnh. Số, ngày sinh, ngày hết hạn có mã kiểm tra nên phải giống hệt nhau;
 * tên và quốc tịch không có mã kiểm tra nên lấy kết quả gặp nhiều nhất. `doubt`: ô chưa có hai lần đọc trùng nhau.
 */
export function mergeReads(reads: { mrz: Mrz; edge: boolean }[]): { mrz: Mrz; doubt: Set<keyof Mrz> } | null {
  const key = (m: Mrz) => `${m.number}|${m.birth}|${m.expiry}`;
  const full = reads.filter((r) => !r.edge);
  const pool = (full.length ? full : reads).map((r) => r.mrz);
  if (pool.length === 0) return null;
  const [top, seen] = mostSeen(pool.map(key));
  const others = pool.length - seen;
  if (others >= seen) return null;
  const group = pool.filter((m) => key(m) === top);
  const mrz = { ...group[0] };
  const doubt = new Set<keyof Mrz>();
  for (const f of READ_FIELDS) {
    // Tên sạch được ưu tiên hơn tên có ký tự lạ.
    const clean = f === "surname" || f === "givenNames" ? group.filter((m) => !m.nameDoubt) : group;
    const [value, n] = mostSeen((clean.length ? clean : group).map((m) => m[f]));
    mrz[f] = value;
    if (n < 2 || full.length === 0) doubt.add(f);
  }
  mrz.nameDoubt = group.every((m) => m.nameDoubt);
  return { mrz, doubt };
}

/** Dòng nào trông giống mã hộ chiếu nhất, để biết ảnh đã đúng chiều chưa. Tối đa 44. */
export const mrzScore = (text: string) =>
  Math.max(0, ...text.split("\n").map((l) => l.replace(/\s/g, "")).filter((l) => /<{4}/.test(l) || /^P</.test(l)).map((l) => Math.min(44, l.length)));

const century = (yymmdd: string, prefix: string) => `${prefix}${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4)}`;

export function fromPassport({ mrz: m, doubt }: { mrz: Mrz; doubt: Set<keyof Mrz> }, day: string): PaperReading | null {
  const recent = century(m.birth, "20");
  const dateOfBirth = recent <= day ? recent : century(m.birth, "19");
  const expiry = century(m.expiry, "20");
  if (!isDay(dateOfBirth) || !isDay(expiry)) return null;
  const nationality = countryFromPassport(m.nationality);
  const gender = { M: "MALE", F: "FEMALE" }[m.sex];
  const name = `${m.surname} ${m.givenNames}`.trim();
  const readable = /^[A-Z ]+$/.test(name);
  const issuer = countryFromPassport(m.issuer);
  const fields: PaperFields = {
    idType: "PASSPORT",
    idNumber: m.number,
    ...(readable && { fullName: name }),
    dateOfBirth,
    ...(nationality && { nationality }),
    ...(gender && { gender }),
    idExpiry: expiry,
    ...(issuer && { idIssuePlace: countryName(issuer) }),
  };
  const check = new Set<keyof PaperFields>();
  if (doubt.has("expiry")) check.add("idExpiry");
  if (doubt.has("issuer") && issuer) check.add("idIssuePlace");
  if (doubt.has("number")) check.add("idNumber");
  if (doubt.has("birth")) check.add("dateOfBirth");
  if (doubt.has("sex") && gender) check.add("gender");
  if (doubt.has("nationality") && nationality) check.add("nationality");
  if (readable && (m.nameDoubt || doubt.has("surname") || doubt.has("givenNames"))) check.add("fullName");
  const warnings: string[] = [];
  if (!readable) warnings.push("Không đọc rõ họ tên. Hãy tự nhập.");
  // Quốc tịch không có mã kiểm tra riêng, nên so với nước cấp hộ chiếu.
  if (nationality && nationality !== issuer) check.add("nationality");
  if (!nationality) warnings.push(`Không rõ quốc tịch (mã ${m.nationality || "trống"} trên hộ chiếu). Hãy tự chọn.`);
  if (nationality === "VN" && readable) {
    check.add("fullName");
    warnings.push("Mã trên hộ chiếu ghi tên không dấu. Hãy thêm dấu cho họ tên.");
  }
  if (expiry < day) warnings.push(`Hộ chiếu đã hết hạn ngày ${formatDay(expiry)}.`);
  return { kind: "PASSPORT", fields, check: [...check], warnings };
}

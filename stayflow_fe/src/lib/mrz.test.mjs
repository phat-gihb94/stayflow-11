import assert from "node:assert/strict";
import { test } from "node:test";
import { CODES, countryFromPassport } from "./country-codes.ts";
import { certain, checkDigit, findMrz, fromPassport, mergeReads } from "./mrz.ts";

/** Hộ chiếu với thông tin bịa. */
function lines({ name = "KIM<<MINSOO", number = "M12345678", nation = "KOR", issuer = nation, birth = "950130", expiry = "350305", sex = "M" } = {}) {
  const first = `P<${issuer.padEnd(3, "<")}${name}`.padEnd(44, "<").slice(0, 44);
  const body = number.padEnd(9, "<") + checkDigit(number.padEnd(9, "<")) + nation.padEnd(3, "<") + birth + checkDigit(birth) + sex + expiry + checkDigit(expiry) + "<".repeat(14) + "0";
  return [first, body + checkDigit(body.slice(0, 10) + body.slice(13, 20) + body.slice(21, 43))];
}
const DAY = "2026-12-28";
const find = (l) => findMrz(l.join("\n"));
const twice = (over) => fromPassport(mergeReads([find(lines(over)), find(lines(over))]), DAY);

test("đọc hai lần giống nhau thì điền đủ và không ô nào phải nghi ngờ", () => {
  assert.deepEqual(twice(), { values: { id_type: "PASSPORT", id_number: "M12345678", full_name: "KIM MINSOO", date_of_birth: "1995-01-30", nationality: "KR", gender: "MALE", id_expiry: "2035-03-05" }, issuer: "KR", check: [], notes: [] });
  assert.equal(twice({ nation: "D", name: "MUELLER<<ANNA<LENA", sex: "F" }).values.full_name, "MUELLER ANNA LENA");
  assert.equal(twice({ nation: "D" }).values.nationality, "DE");
  assert.equal(twice({ birth: "150101" }).values.date_of_birth, "2015-01-01");
  assert.equal(twice({ sex: "<" }).values.gender, undefined);
});

test("đọc nhầm một chữ số ở số hộ chiếu, ngày sinh, ngày hết hạn đều bị phát hiện", () => {
  const [a, b] = lines({ number: "123456789" });
  for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15, 16, 17, 18, 21, 22, 23, 24, 25, 26])
    for (const wrong of "0123456789".replace(b[i], "")) assert.equal(find([a, b.slice(0, i) + wrong + b.slice(i + 1)]), null);
});

test("sửa chữ và số dễ lẫn ở ô chỉ có số hoặc chỉ có chữ", () => {
  const [a, b] = lines();
  const { mrz } = find(["rác", a.replace("MINSOO", "M1NS00"), b.slice(0, 13) + b.slice(13, 20).replaceAll("0", "O") + b.slice(20)]);
  assert.equal(mrz.given, "MINSOO");
  assert.equal(mrz.birth, "950130");
});

test("ký tự thừa ở mép: chỉ bỏ khi đứng rời, và không coi là chắc chắn", () => {
  const [a, b] = lines();
  const edge = find([a, `2 ${b}`]);
  assert.equal(edge.edge, true);
  assert.equal(certain(mergeReads([edge, edge])), false);
  assert.ok(fromPassport(mergeReads([edge, edge]), DAY).check.includes("số hộ chiếu"));
  assert.equal(find([a, `M${b}`]), null);
});

test("nêu đúng ô cần nhìn lại", () => {
  const one = fromPassport(mergeReads([find(lines())]), DAY);
  assert.deepEqual(one.check, ["họ tên", "số hộ chiếu", "ngày sinh", "giới tính", "quốc tịch", "ngày hết hạn", "nơi cấp"]);
  assert.deepEqual(twice({ issuer: "USA" }).check, ["quốc tịch"]);
  const vn = twice({ nation: "VNM", name: "NGUYEN<<VAN<THU" });
  assert.deepEqual(vn.check, ["họ tên"]);
  assert.match(vn.notes[0], /không dấu/);
});

test("hai lần đọc ra hai số khác nhau thì không chọn bừa", () => {
  const read = (number) => find(lines({ number }));
  assert.equal(mergeReads([read("M12345678"), read("M12345679")]), null);
  assert.equal(mergeReads([read("M12345678"), read("M12345679"), read("M12345678")]).mrz.number, "M12345678");
});

test("báo hộ chiếu hết hạn, để trống quốc tịch không rõ", () => {
  const r = twice({ nation: "XXA", expiry: "240101" });
  assert.equal(r.values.nationality, undefined);
  assert.match(r.notes.join(" "), /Không rõ quốc tịch.*hết hạn ngày 01\/01\/2024/);
});

test("mã nước trên hộ chiếu", () => {
  assert.deepEqual(["KOR", "GBR", "GBN", "TWN", "RKS", "ZWE", "VNM", "XXA"].map(countryFromPassport), ["KR", "GB", "GB", "TW", "XK", "ZW", "VN", ""]);
  assert.equal(CODES[0], "VN");
});

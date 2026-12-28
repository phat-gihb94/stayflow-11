// Chạy: node --test "src/print/*.test.mjs"
import assert from "node:assert/strict";
import test from "node:test";
import { moneyWords } from "./words.ts";

const cases = {
  0: "Không đồng", 5: "Năm đồng", 10: "Mười đồng", 11: "Mười một đồng", 14: "Mười bốn đồng", 15: "Mười lăm đồng", 20: "Hai mươi đồng", 21: "Hai mươi mốt đồng", 24: "Hai mươi tư đồng", 55: "Năm mươi lăm đồng",
  100: "Một trăm đồng", 101: "Một trăm linh một đồng", 105: "Một trăm linh năm đồng", 110: "Một trăm mười đồng", 115: "Một trăm mười lăm đồng", 999: "Chín trăm chín mươi chín đồng",
  1000: "Một nghìn đồng", 1005: "Một nghìn không trăm linh năm đồng", 10_500: "Mười nghìn năm trăm đồng", 500_000: "Năm trăm nghìn đồng", 1_500_000: "Một triệu năm trăm nghìn đồng", 8_590_000: "Tám triệu năm trăm chín mươi nghìn đồng",
  1_000_001: "Một triệu không trăm linh một đồng", 1_050_000: "Một triệu không trăm năm mươi nghìn đồng", 21_004_000: "Hai mươi mốt triệu không trăm linh bốn nghìn đồng", 104_250_015: "Một trăm linh bốn triệu hai trăm năm mươi nghìn không trăm mười lăm đồng",
  1_000_000_000: "Một tỷ đồng", 1_000_000_005: "Một tỷ không trăm linh năm đồng", 2_050_000_000: "Hai tỷ không trăm năm mươi triệu đồng", 1_000_000_000_000: "Một nghìn tỷ đồng", 3_000_000_001_000: "Ba nghìn tỷ không trăm linh một nghìn đồng",
  "-1500": "Âm một nghìn năm trăm đồng",
};
for (const [n, text] of Object.entries(cases)) test(`${n}`, () => assert.equal(moneyWords(Number(n)), text));
test("số lẻ, quá lớn", () => { assert.equal(moneyWords(1.5), ""); assert.equal(moneyWords(NaN), ""); });

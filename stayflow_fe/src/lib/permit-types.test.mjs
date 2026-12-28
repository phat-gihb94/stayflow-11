import assert from "node:assert/strict";
import { test } from "node:test";
import { permitLabel, permitTypes, visaFreeDays } from "./permit-types.ts";

test("số ngày miễn thị thực theo quốc tịch và ngày nhập cảnh", () => {
  assert.equal(visaFreeDays("DE", "2027-01-01"), 45);
  assert.equal(visaFreeDays("DE", "2028-03-14"), 45);
  assert.equal(visaFreeDays("DE", "2028-03-15"), null);
  assert.equal(visaFreeDays("SG", "2030-01-01"), 30);
  assert.equal(visaFreeDays("US", "2027-01-01"), null);
});

test("chỉ giấy tờ miễn thị thực mới có chữ miễn", () => {
  // Phiếu in dựa vào chữ "miễn" để ghi "Không có" ở số thị thực.
  for (const t of permitTypes) assert.equal(/miễn/i.test(t.value), /miễn thị thực/i.test(permitLabel(t)), t.value);
  assert.equal(new Set(permitTypes.map((t) => t.value)).size, permitTypes.length);
  assert.equal(permitLabel(permitTypes[0]), "Miễn thị thực theo quốc tịch");
  assert.equal(permitLabel(permitTypes.find((t) => t.value === "DL")), "DL, Du lịch");
});

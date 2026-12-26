import { beforeAll, expect, it } from "vitest";
import { addDays, formatDateTime, formatDay, isDay, startOfDay, toDay } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { formatVnd } from "@/lib/money";
import type { Actor } from "@/lib/permissions";
import { getSettings, getSettingRow, saveSettings } from "@/server/settings";
import { createActor, useTempData } from "./helpers";

useTempData("settings");
let admin: Actor;
beforeAll(async () => {
  admin = (await createActor("sep", "ADMIN")).actor;
  await getSettingRow();
});

const form = (patch: object = {}) => ({
  version: "1",
  propertyName: "Nhà 11",
  propertyAddress: "",
  checkInTime: "14:00",
  checkOutTime: "12:00",
  weekendDays: ["6", "5"],
  oddMonthTiers: [
    { maxNights: "7", percent: "25" },
    { maxNights: "14", percent: "50" },
    { maxNights: "21", percent: "75" },
  ],
  bankBin: "",
  bankAccountNo: "",
  bankAccountName: "",
  electricUnitPrice: "",
  waterUnitPrice: "",
  idPhotoRetentionMonths: "36",
  taxThreshold: "1.000.000.000",
  ...patch,
});

const errorsOf = async (patch: object) => {
  const e = await saveSettings(admin, form(patch)).then(() => null, (e: AppError) => e);
  return Object.keys(e?.fieldErrors ?? {});
};

it("báo lỗi đúng ô", async () => {
  expect(await errorsOf({ bankBin: "970436" })).toEqual(["bankAccountNo", "bankAccountName"]);
  expect(await errorsOf({ bankBin: "123456", bankAccountNo: "1", bankAccountName: "A" })).toEqual(["bankBin"]);
  expect(await errorsOf({ electricUnitPrice: "ba nghìn" })).toEqual(["electricUnitPrice"]);
  expect(await errorsOf({ checkInTime: "25:00" })).toEqual(["checkInTime"]);
  const tiers = form().oddMonthTiers;
  expect(await errorsOf({ oddMonthTiers: [tiers[1], tiers[0], tiers[2]] })).toEqual(["oddMonthTiers.1.maxNights", "oddMonthTiers.1.percent"]);
  expect(await errorsOf({ oddMonthTiers: [{ maxNights: "", percent: "25" }, tiers[1], tiers[2]] })).toEqual(["oddMonthTiers.0.maxNights"]);
});

it("lưu đúng và chặn ghi đè khi hai người cùng sửa", async () => {
  await saveSettings(admin, form({ electricUnitPrice: "2.894", bankBin: "970436", bankAccountNo: "0011 0022", bankAccountName: "NGUYEN VAN A" }));
  expect(await getSettings(admin)).toMatchObject({
    electricUnitPrice: 2894,
    waterUnitPrice: null,
    weekendDays: [5, 6],
    bankName: "Vietcombank",
    bankAccountNo: "00110022",
    version: 2,
  });
  await expect(saveSettings(admin, form({ propertyName: "Ghi đè" }))).rejects.toThrow("người khác thay đổi");
  expect((await getSettings(admin)).propertyName).toBe("Nhà 11");
});

it("ngày và tiền theo kiểu Việt Nam", () => {
  expect(formatVnd(4_500_000)).toBe("4.500.000 ₫");
  expect(formatDay("2026-12-26")).toBe("26/12/2026");
  expect(toDay(new Date("2026-12-31T17:00:00Z"))).toBe("2027-01-01");
  expect(toDay(startOfDay("2027-01-01"))).toBe("2027-01-01");
  expect(formatDateTime(new Date("2026-12-31T17:05:00Z"))).toBe("01/01/2027 00:05");
  expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  expect(isDay("2027-02-29")).toBe(false);
});

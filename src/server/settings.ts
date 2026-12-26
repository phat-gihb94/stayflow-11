import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { BANKS } from "@/lib/banks";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { assertCan, type Actor } from "@/lib/permissions";
import type { OddMonthTier } from "@/lib/rent";
import { parse, zMoney } from "@/lib/validate";
import { audit } from "./audit";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ không hợp lệ.");
const optionalPrice = z
  .string()
  .trim()
  .transform((v) => v.replace(/[.\s₫]/g, ""))
  .refine((v) => /^\d{0,9}$/.test(v), "Chỉ nhập số tiền, VD: 3.500.")
  .transform((v) => (v === "" ? null : Number(v)))
  .refine((v) => v !== 0, "Để trống nếu chưa có giá.");

const tier = z.object({
  maxNights: z.coerce.number("Nhập số đêm.").int("Nhập số nguyên.").min(1, "Từ 1 đêm.").max(30, "Tối đa 30."),
  percent: z.coerce.number("Nhập phần trăm.").int("Nhập số nguyên.").min(0, "Từ 0%.").max(100, "Tối đa 100%."),
});

const tiersSchema = z
  .array(tier)
  .length(3)
  .superRefine((tiers, ctx) => {
    tiers.forEach((t, i) => {
      const prev = tiers[i - 1];
      if (!prev) return;
      if (t.maxNights <= prev.maxNights)
        ctx.addIssue({ code: "custom", path: [i, "maxNights"], message: "Phải lớn hơn bậc trước." });
      if (t.percent < prev.percent)
        ctx.addIssue({ code: "custom", path: [i, "percent"], message: "Không được thấp hơn bậc trước." });
    });
  });

const schema = z
  .object({
    version: z.coerce.number().int(),
    propertyName: z.string().trim().min(1, "Hãy nhập tên cơ sở.").max(100),
    propertyAddress: z.string().trim().max(300),
    checkInTime: time,
    checkOutTime: time,
    weekendDays: z.array(z.coerce.number().int().min(0).max(6)).max(7),
    oddMonthTiers: tiersSchema,
    bankBin: z.string().refine((v) => v === "" || v in BANKS, "Hãy chọn ngân hàng trong danh sách."),
    bankAccountNo: z
      .string()
      .transform((v) => v.replace(/\s/g, ""))
      .refine((v) => /^[A-Za-z0-9]{0,19}$/.test(v), "Tối đa 19 chữ hoặc số, không dấu."),
    bankAccountName: z.string().trim().max(100),
    electricUnitPrice: optionalPrice,
    waterUnitPrice: optionalPrice,
    idPhotoRetentionMonths: z.coerce.number("Nhập số tháng.").int("Nhập số nguyên.").min(1, "Từ 1 tháng.").max(120),
    taxThreshold: zMoney.refine((v) => v >= 1_000_000, "Hãy nhập ngưỡng doanh thu cả năm."),
  })
  .superRefine((s, ctx) => {
    // Điền dở dang sẽ tạo mã QR sai, nên phải đủ cả ba hoặc để trống cả ba.
    const bank = ["bankBin", "bankAccountNo", "bankAccountName"] as const;
    if (bank.some((k) => s[k]) && !bank.every((k) => s[k]))
      for (const k of bank)
        if (!s[k]) ctx.addIssue({ code: "custom", path: [k], message: "Cần điền đủ thông tin ngân hàng." });
  });

export const getSettingRow = () => db.setting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });

export const tiersOf = (row: { oddMonthTiers: string }) => JSON.parse(row.oddMonthTiers) as OddMonthTier[];

export async function getSettings(actor: Actor) {
  assertCan(actor, "settings");
  const row = await getSettingRow();
  return {
    ...row,
    weekendDays: row.weekendDays ? row.weekendDays.split(",").map(Number) : [],
    oddMonthTiers: tiersOf(row),
  };
}

export async function saveSettings(actor: Actor, raw: unknown) {
  assertCan(actor, "settings");
  const { version, weekendDays, oddMonthTiers, ...rest } = parse(schema, raw);
  const data = {
    ...rest,
    bankName: BANKS[rest.bankBin] ?? "",
    weekendDays: [...new Set(weekendDays)].sort().join(","),
    oddMonthTiers: JSON.stringify(oddMonthTiers),
  };
  await db.$transaction(async (tx) => {
    const before = await tx.setting.findUnique({ where: { id: 1 } });
    const { count } = await tx.setting.updateMany({
      where: { id: 1, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0)
      throw new AppError("Cấu hình vừa được người khác thay đổi. Hãy tải lại trang rồi thử lại.");
    await audit(tx, actor, {
      action: "UPDATE",
      entity: "Setting",
      entityId: 1,
      summary: "Sửa cấu hình",
      before,
      after: data,
    });
  });
}

/** Thư mục Google Drive nằm riêng vì gắn với máy đang chạy, không đi theo bản sao lưu. */
export async function saveBackupRemoteDir(actor: Actor, raw: string) {
  assertCan(actor, "backup");
  const dir = raw.trim();
  if (dir) {
    const fail = (m: string) => new AppError(m, { backupRemoteDir: m });
    if (!path.isAbsolute(dir)) throw fail("Hãy nhập đường dẫn đầy đủ, VD: G:\\My Drive\\StayFlow.");
    if (!fs.existsSync(path.parse(dir).root)) throw fail("Không tìm thấy ổ đĩa này. Google Drive đã chạy chưa?");
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, `.stayflow-test-${process.pid}`);
      fs.writeFileSync(probe, "ok");
      fs.rmSync(probe);
    } catch {
      throw fail("Không ghi được vào thư mục này.");
    }
  }
  await db.$transaction(async (tx) => {
    await tx.setting.upsert({
      where: { id: 1 },
      create: { id: 1, backupRemoteDir: dir },
      update: { backupRemoteDir: dir },
    });
    await audit(tx, actor, {
      action: "UPDATE",
      entity: "Setting",
      entityId: 1,
      summary: dir ? `Đặt thư mục sao lưu Google Drive: ${dir}` : "Bỏ thư mục sao lưu Google Drive",
    });
  });
}

import { z } from "zod";
import { isDay } from "./dates";
import { AppError } from "./errors";

/** Kiểm tra dữ liệu đầu vào; lỗi được gắn theo từng ô nhập. */
export function parse<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
  throw new AppError("Vui lòng kiểm tra lại các ô được đánh dấu.", fieldErrors);
}

export const zId = z.coerce.number("Hãy chọn một mục.").int().positive("Hãy chọn một mục.");
export const zVersion = z.coerce.number().int();
export const zDay = z.string("Hãy chọn ngày.").refine(isDay, "Hãy chọn ngày.");
export const zText = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).default("");
export const zCheck = z.preprocess((v) => v === true || v === "1" || v === "on", z.boolean());

/** Ô tiền: chấp nhận "500000", "500.000", "500.000 ₫". */
export const zMoney = z
  .union([z.string(), z.number()], "Hãy nhập số tiền.")
  .transform((v) => String(v).replace(/[.\s₫]/g, ""))
  .refine((v) => /^\d{1,10}$/.test(v), "Hãy nhập số tiền, VD: 500.000.")
  .transform(Number);

/** Chỉ số đồng hồ. Không nhận dấu chấm ngăn nghìn để tránh hiểu nhầm 1.234 là 1,234. */
export const zReading = z
  .string("Hãy nhập chỉ số.")
  .trim()
  .refine((v) => /^\d{1,7}([.,]\d{1,2})?$/.test(v), "Nhập như 1234 hoặc 1234,5.")
  .transform((v) => Number(v.replace(",", ".")));

export const STALE = "Dữ liệu vừa được người khác thay đổi. Hãy tải lại trang rồi thử lại.";

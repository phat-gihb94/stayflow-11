import type { z } from "zod";
import { AppError } from "./errors";

/** Kiểm tra dữ liệu đầu vào; lỗi được gắn theo từng ô nhập. */
export function parse<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) fieldErrors[issue.path.join(".")] ??= issue.message;
  throw new AppError("Vui lòng kiểm tra lại các ô được đánh dấu.", fieldErrors);
}

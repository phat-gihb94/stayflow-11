import { addDays, startOfDay, toDay } from "./dates";

export const isForeign = (nationality: string) => nationality !== "VN";

/**
 * Hạn khai báo lưu trú (SPEC 9).
 * - Khách nước ngoài: ngay khi đến.
 * - Khách Việt: trước 23:00 ngày đến; đến từ 23:00 thì trước 8:00 sáng hôm sau.
 */
export function declarationDeadline(nationality: string, arrivedAt: Date): Date {
  if (isForeign(nationality)) return arrivedAt;
  const day = toDay(arrivedAt);
  const at23 = new Date(startOfDay(day).getTime() + 23 * 3_600_000);
  return arrivedAt < at23 ? at23 : new Date(startOfDay(addDays(day, 1)).getTime() + 8 * 3_600_000);
}

export type DeclarableGuest = {
  fullName: string;
  gender: string | null;
  dateOfBirth: string | null;
  nationality: string;
  idNumber: string;
  residencePermitExpiry: string | null;
};

/** Các thông tin còn thiếu để khai báo được. */
export function missingForDeclaration(g: DeclarableGuest): string[] {
  const missing: string[] = [];
  if (!g.dateOfBirth) missing.push("ngày sinh");
  if (!g.idNumber) missing.push(isForeign(g.nationality) ? "số hộ chiếu" : "số CCCD");
  if (isForeign(g.nationality)) {
    if (!g.gender) missing.push("giới tính");
    if (!g.residencePermitExpiry) missing.push("thời hạn tạm trú");
  }
  return missing;
}

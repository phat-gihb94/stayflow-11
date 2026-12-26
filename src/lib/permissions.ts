import { ForbiddenError } from "./errors";

/** OPERATOR không lưu trong database: là VIEWER đang có ủy quyền còn hiệu lực. */
export type EffectiveRole = "ADMIN" | "OPERATOR" | "VIEWER";

export type Permission =
  | "view" // tổng quan, phòng, lịch, tên người thuê, báo cáo
  | "sensitive" // số và ảnh giấy tờ, SĐT, mã cửa
  | "operate" // booking, khách, thu tiền, chi phí, bảo trì
  | "void" // hủy hóa đơn, hủy khoản thu
  | "settings"
  | "users" // tài khoản và ủy quyền
  | "backup"
  | "audit";

const MATRIX: Record<EffectiveRole, ReadonlySet<Permission>> = {
  ADMIN: new Set(["view", "sensitive", "operate", "void", "settings", "users", "backup", "audit"]),
  OPERATOR: new Set(["view", "sensitive", "operate"]),
  VIEWER: new Set(["view"]),
};

export type Actor = {
  id: number;
  username: string;
  fullName: string;
  role: "ADMIN" | "VIEWER";
  effectiveRole: EffectiveRole;
  /** Có giá trị khi quyền đến từ ủy quyền tạm thời. */
  grantEndsAt: Date | null;
  mustChangePassword: boolean;
};

export const can = (actor: Pick<Actor, "effectiveRole">, permission: Permission) =>
  MATRIX[actor.effectiveRole].has(permission);

/** Gọi ở đầu MỌI hàm nghiệp vụ. Không dựa vào việc giao diện đã ẩn nút. */
export function assertCan(actor: Actor, permission: Permission) {
  if (actor.mustChangePassword) throw new ForbiddenError("Bạn cần đổi mật khẩu trước khi tiếp tục.");
  if (!can(actor, permission)) throw new ForbiddenError();
}

export const ROLE_LABEL: Record<EffectiveRole, string> = {
  ADMIN: "Quản lý",
  OPERATOR: "Được ủy quyền",
  VIEWER: "Chỉ xem",
};

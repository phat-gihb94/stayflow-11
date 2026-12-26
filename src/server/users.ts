import { z } from "zod";
import { db, type Tx } from "@/lib/db";
import { addDays, daysBetween, formatDay, isDay, startOfDay, today, toDay } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { generatePassword, hashPassword } from "@/lib/password";
import { assertCan, type Actor } from "@/lib/permissions";
import { parse } from "@/lib/validate";
import { audit } from "./audit";

export const MAX_GRANT_DAYS = 90;
const STALE = "Dữ liệu vừa được người khác thay đổi. Hãy tải lại trang rồi thử lại.";

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,30}$/, "3–30 ký tự: chữ không dấu, số, dấu chấm, gạch."),
  fullName: z.string().trim().min(1, "Hãy nhập họ tên.").max(100),
  role: z.enum(["ADMIN", "VIEWER"]),
});

const updateSchema = z.object({
  id: z.coerce.number().int(),
  version: z.coerce.number().int(),
  fullName: z.string().trim().min(1, "Hãy nhập họ tên.").max(100),
  role: z.enum(["ADMIN", "VIEWER"]),
  isActive: z.boolean(),
});

const publicFields = {
  id: true,
  username: true,
  fullName: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  lockedUntil: true,
  mustChangePassword: true,
  version: true,
} as const;

export async function listUsers(actor: Actor) {
  assertCan(actor, "users");
  return db.user.findMany({
    select: {
      ...publicFields,
      grants: {
        where: { revokedAt: null, endsAt: { gt: new Date() } },
        orderBy: { startsAt: "asc" },
        select: { id: true, startsAt: true, endsAt: true },
      },
    },
    orderBy: [{ role: "asc" }, { id: "asc" }],
  });
}

/** Trả về mật khẩu tạm, chỉ hiện một lần. */
export async function createUser(actor: Actor, raw: unknown) {
  assertCan(actor, "users");
  const input = parse(createSchema, raw);
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    if (await tx.user.findUnique({ where: { username: input.username } }))
      throw new AppError("Tên đăng nhập đã có.", { username: "Tên đăng nhập này đã được dùng." });
    const user = await tx.user.create({ data: { ...input, passwordHash }, select: publicFields });
    await audit(tx, actor, {
      action: "CREATE",
      entity: "User",
      entityId: user.id,
      summary: `Tạo tài khoản ${user.username}`,
      after: user,
    });
  });
  return { username: input.username, password };
}

async function assertAdminRemains(tx: Tx) {
  if ((await tx.user.count({ where: { role: "ADMIN", isActive: true } })) === 0)
    throw new AppError("Phải còn ít nhất một tài khoản Quản lý đang hoạt động.");
}

export async function updateUser(actor: Actor, raw: unknown) {
  assertCan(actor, "users");
  const { id, version, ...data } = parse(updateSchema, raw);
  if (id === actor.id && (data.role !== "ADMIN" || !data.isActive))
    throw new AppError("Bạn không thể tự hạ quyền hoặc khóa tài khoản của mình.");
  await db.$transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id }, select: publicFields });
    const { count } = await tx.user.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (!before || count === 0) throw new AppError(STALE);
    await assertAdminRemains(tx);
    if (!data.isActive) await tx.session.deleteMany({ where: { userId: id } });
    await audit(tx, actor, {
      action: "UPDATE",
      entity: "User",
      entityId: id,
      summary: `Sửa tài khoản ${before.username}`,
      before,
      after: data,
    });
  });
}

export async function resetPassword(actor: Actor, userId: number) {
  assertCan(actor, "users");
  if (userId === actor.id) throw new AppError("Hãy dùng mục Đổi mật khẩu cho tài khoản của bạn.");
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError("Không tìm thấy tài khoản.");
    await tx.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: true,
        failedLogins: 0,
        lockedUntil: null,
        version: { increment: 1 },
      },
    });
    await tx.session.deleteMany({ where: { userId } });
    await audit(tx, actor, {
      action: "RESET_PASSWORD",
      entity: "User",
      entityId: userId,
      summary: `Đặt lại mật khẩu cho ${user.username}`,
    });
    return { username: user.username, password };
  });
}

const grantSchema = z.object({
  userId: z.coerce.number().int(),
  from: z.string().refine(isDay, "Ngày không hợp lệ."),
  to: z.string().refine(isDay, "Ngày không hợp lệ."),
});

/** Ủy quyền từ 00:00 ngày `from` đến hết ngày `to`, giờ Việt Nam. */
export async function grantAccess(actor: Actor, raw: unknown) {
  assertCan(actor, "users");
  const { userId, from, to } = parse(grantSchema, raw);
  if (to < from) throw new AppError("Khoảng ngày không hợp lệ.", { to: "Phải bằng hoặc sau ngày bắt đầu." });
  if (to < today()) throw new AppError("Khoảng ngày không hợp lệ.", { to: "Ngày kết thúc đã qua." });
  if (daysBetween(from, to) + 1 > MAX_GRANT_DAYS)
    throw new AppError("Khoảng ngày quá dài.", { to: `Tối đa ${MAX_GRANT_DAYS} ngày mỗi lần.` });
  const startsAt = startOfDay(from);
  const endsAt = startOfDay(addDays(to, 1));
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw new AppError("Không tìm thấy tài khoản đang hoạt động.");
    if (user.role !== "VIEWER") throw new AppError("Tài khoản này đã có quyền Quản lý.");
    const overlap = await tx.roleGrant.findFirst({
      where: { userId, revokedAt: null, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
    });
    if (overlap)
      throw new AppError(
        `Người này đã được ủy quyền từ ${formatDay(toDay(overlap.startsAt))} đến ${formatDay(
          addDays(toDay(overlap.endsAt), -1),
        )}. Hãy thu lại trước nếu muốn đổi.`,
      );
    const grant = await tx.roleGrant.create({ data: { userId, startsAt, endsAt, grantedById: actor.id } });
    await audit(tx, actor, {
      action: "GRANT",
      entity: "RoleGrant",
      entityId: grant.id,
      summary: `Ủy quyền cho ${user.fullName} từ ${formatDay(from)} đến hết ${formatDay(to)}`,
    });
  });
}

export async function revokeGrant(actor: Actor, grantId: number) {
  assertCan(actor, "users");
  await db.$transaction(async (tx) => {
    const { count } = await tx.roleGrant.updateMany({
      where: { id: grantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new AppError("Ủy quyền này đã được thu lại.");
    const grant = await tx.roleGrant.findUniqueOrThrow({ where: { id: grantId }, include: { user: true } });
    await audit(tx, actor, {
      action: "REVOKE",
      entity: "RoleGrant",
      entityId: grantId,
      summary: `Thu lại ủy quyền của ${grant.user.fullName}`,
    });
  });
}

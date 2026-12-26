import { createHash, randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { burnPasswordCheck, hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from "@/lib/password";
import type { Actor } from "@/lib/permissions";
import { audit } from "./audit";

export const SESSION_DAYS = 14;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function login(username: string, password: string) {
  const wrong = new AppError("Sai tên đăng nhập hoặc mật khẩu.");
  const user = await db.user.findUnique({ where: { username: username.trim().toLowerCase() } });
  if (!user || !user.isActive) {
    await burnPasswordCheck(password);
    throw wrong;
  }
  const now = new Date();
  if (user.lockedUntil && user.lockedUntil > now) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 60_000);
    throw new AppError(`Tài khoản tạm khóa do nhập sai nhiều lần. Thử lại sau ${minutes} phút.`);
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    // Tăng ngay trong database để nhiều lần thử song song vẫn được đếm đủ.
    const { failedLogins } = await db.user.update({
      where: { id: user.id },
      data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    if (failedLogins >= MAX_FAILED) {
      await db.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
        });
        await audit(tx, null, {
          action: "LOGIN_LOCKED",
          entity: "User",
          entityId: user.id,
          summary: `Khóa tạm ${user.username} do nhập sai mật khẩu ${MAX_FAILED} lần`,
        });
      });
    }
    throw wrong;
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000);
  await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    db.session.create({ data: { tokenHash: hashToken(token), userId: user.id, expiresAt } }),
    db.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now },
    }),
  ]);
  return { token, expiresAt };
}

/** Quyền được tính lại từ database ở mỗi yêu cầu, nên hết hạn ủy quyền là mất quyền ngay. */
export async function actorFromToken(token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  const now = new Date();
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      user: {
        include: {
          grants: {
            where: { revokedAt: null, startsAt: { lte: now }, endsAt: { gt: now } },
            orderBy: { endsAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });
  if (!session || session.expiresAt <= now || !session.user.isActive) return null;
  const { user } = session;
  const grant = user.role === "VIEWER" ? user.grants[0] : undefined;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    role: user.role,
    effectiveRole: user.role === "ADMIN" ? "ADMIN" : grant ? "OPERATOR" : "VIEWER",
    grantEndsAt: grant?.endsAt ?? null,
    mustChangePassword: user.mustChangePassword,
  };
}

export async function logout(token: string | undefined) {
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export function checkNewPassword(password: string, username: string) {
  if (password.length < MIN_PASSWORD_LENGTH)
    throw new AppError("Mật khẩu quá ngắn.", {
      newPassword: `Mật khẩu cần ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`,
    });
  if (password.length > 200) throw new AppError("Mật khẩu quá dài.", { newPassword: "Tối đa 200 ký tự." });
  if (password.toLowerCase().includes(username.toLowerCase()))
    throw new AppError("Mật khẩu không hợp lệ.", { newPassword: "Mật khẩu không được chứa tên đăng nhập." });
}

export async function assertPassword(actor: Actor, password: string, field = "password") {
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.id } });
  if (!(await verifyPassword(password, user.passwordHash)))
    throw new AppError("Mật khẩu không đúng.", { [field]: "Mật khẩu không đúng." });
}

/** Đổi mật khẩu của chính mình; đăng xuất mọi thiết bị khác. */
export async function changeOwnPassword(
  actor: Actor,
  input: { currentPassword: string; newPassword: string },
  currentToken: string | undefined,
) {
  await assertPassword(actor, input.currentPassword, "currentPassword");
  checkNewPassword(input.newPassword, actor.username);
  if (input.newPassword === input.currentPassword)
    throw new AppError("Mật khẩu mới trùng mật khẩu cũ.", { newPassword: "Hãy chọn mật khẩu khác." });
  const passwordHash = await hashPassword(input.newPassword);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: actor.id },
      data: { passwordHash, mustChangePassword: false, version: { increment: 1 } },
    });
    await tx.session.deleteMany({
      where: { userId: actor.id, ...(currentToken && { tokenHash: { not: hashToken(currentToken) } }) },
    });
    await audit(tx, actor, {
      action: "CHANGE_PASSWORD",
      entity: "User",
      entityId: actor.id,
      summary: `${actor.fullName} đổi mật khẩu`,
    });
  });
}

import "server-only";
import { cookies, headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { DatabaseBusyError } from "@/lib/db";
import { AppError, ForbiddenError } from "@/lib/errors";
import { can, type Actor, type Permission } from "@/lib/permissions";
import { actorFromToken } from "./auth";

const COOKIE = "stayflow_session";

export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;

export async function setSessionCookie(token: string, expires: Date) {
  // Mạng nhà chạy HTTP; khi lên VPS sau proxy HTTPS thì cookie tự thành Secure.
  const https = (await headers()).get("x-forwarded-proto")?.split(",")[0].trim() === "https";
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: https, path: "/", expires });
}

export const clearSessionCookie = async () => (await cookies()).delete(COOKIE);

export const getActor = cache(async () => actorFromToken(await sessionToken()));

/** Gọi trong MỌI trang. Layout không chạy lại khi chuyển trang nên không đủ để bảo vệ. */
export async function requirePage(permission: Permission): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/dang-nhap");
  if (actor.mustChangePassword) redirect("/doi-mat-khau");
  if (!can(actor, permission)) redirect("/");
  return actor;
}

export type ActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Thông tin chỉ hiện một lần: mật khẩu tạm hoặc khóa sao lưu. */
  secret?: { label: string; value: string };
} | null;

/** Chạy một thao tác cho người đang đăng nhập và đổi lỗi thành thông báo tiếng Việt. */
export async function runAction(
  job: (actor: Actor) => Promise<Omit<NonNullable<ActionState>, "ok">>,
): Promise<ActionState> {
  try {
    const actor = await getActor();
    if (!actor) throw new ForbiddenError("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
    return { ok: true, ...(await job(actor)) };
  } catch (e) {
    return toFailure(e);
  }
}

export function toFailure(e: unknown): ActionState {
  unstable_rethrow(e);
  if (e instanceof AppError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
  if (e instanceof DatabaseBusyError) return { ok: false, message: e.message };
  console.error(e);
  return { ok: false, message: "Có lỗi xảy ra, dữ liệu chưa được lưu. Hãy thử lại." };
}

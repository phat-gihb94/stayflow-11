"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formatKey, ensureKey, parseKey } from "@/lib/backup/key";
import { createBackup, restoreBackup } from "@/lib/backup/service";
import { AppError } from "@/lib/errors";
import { BOOKING_SOURCE } from "@/lib/labels";
import { assertCan } from "@/lib/permissions";
import * as auth from "@/server/auth";
import {
  clearSessionCookie,
  runAction,
  sessionToken,
  setSessionCookie,
  toFailure,
  type ActionState,
} from "@/server/session";
import { saveBackupRemoteDir, saveSettings } from "@/server/settings";
import * as users from "@/server/users";

const text = (data: FormData, name: string) => String(data.get(name) ?? "");
const refresh = () => revalidatePath("/", "layout");

export async function loginAction(_: ActionState, data: FormData): Promise<ActionState> {
  try {
    const { token, expiresAt } = await auth.login(text(data, "username"), text(data, "password"));
    await setSessionCookie(token, expiresAt);
  } catch (e) {
    return toFailure(e);
  }
  redirect("/");
}

export async function logoutAction() {
  await auth.logout(await sessionToken());
  await clearSessionCookie();
  redirect("/dang-nhap");
}

export async function changePasswordAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    if (text(data, "newPassword") !== text(data, "repeatPassword"))
      throw new AppError("Hai lần nhập không giống nhau.", { repeatPassword: "Chưa khớp với mật khẩu mới." });
    await auth.changeOwnPassword(
      actor,
      { currentPassword: text(data, "currentPassword"), newPassword: text(data, "newPassword") },
      await sessionToken(),
    );
    redirect("/");
  });
}

export async function createUserAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    const { username, password } = await users.createUser(actor, Object.fromEntries(data));
    refresh();
    return { message: `Đã tạo ${username}.`, secret: { label: "Mật khẩu tạm, chỉ hiện một lần:", value: password } };
  });
}

export async function updateUserAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    await users.updateUser(actor, { ...Object.fromEntries(data), isActive: data.get("isActive") === "1" });
    refresh();
    return { message: "Đã lưu tài khoản." };
  });
}

export async function resetPasswordAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    const { username, password } = await users.resetPassword(actor, Number(data.get("id")));
    refresh();
    return { message: `Đã đặt lại mật khẩu cho ${username}.`, secret: { label: "Mật khẩu tạm, chỉ hiện một lần:", value: password } };
  });
}

export async function grantAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    await users.grantAccess(actor, Object.fromEntries(data));
    refresh();
    return { message: "Đã ủy quyền." };
  });
}

export async function revokeGrantAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    await users.revokeGrant(actor, Number(data.get("id")));
    refresh();
    return { message: "Đã thu lại ủy quyền." };
  });
}

export async function saveSettingsAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    await saveSettings(actor, {
      ...Object.fromEntries(data),
      weekendDays: data.getAll("weekendDays"),
      oddMonthTiers: [0, 1, 2].map((i) => ({
        maxNights: data.get(`oddMonthTiers.${i}.maxNights`),
        percent: data.get(`oddMonthTiers.${i}.percent`),
      })),
      codePrefixes: Object.fromEntries(Object.keys(BOOKING_SOURCE).map((k) => [k, text(data, `codePrefixes.${k}`)])),
      permitRemindDays: [0, 1, 2].map((i) => data.get(`permitRemindDays.${i}`)),
    });
    refresh();
    return { message: "Đã lưu cấu hình." };
  });
}

export async function saveBackupDirAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    await saveBackupRemoteDir(actor, text(data, "backupRemoteDir"));
    refresh();
    return { message: "Đã lưu thư mục." };
  });
}

export async function backupNowAction() {
  return runAction(async (actor) => {
    assertCan(actor, "backup");
    const { driveError } = await createBackup();
    refresh();
    if (driveError) throw new AppError(`Đã sao lưu trên máy, nhưng chưa chép được lên Google Drive: ${driveError}`);
    return { message: "Đã sao lưu và kiểm tra bản sao lưu mở được." };
  });
}

export async function showKeyAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    assertCan(actor, "backup");
    await auth.assertPassword(actor, text(data, "password"));
    return { secret: { label: "Khóa mã hóa. In ra giấy, cất ở 2 nơi, không lưu trên Google Drive:", value: formatKey(ensureKey()) } };
  });
}

export async function restoreAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    assertCan(actor, "backup");
    await auth.assertPassword(actor, text(data, "password"));
    if (text(data, "confirm").trim().toUpperCase() !== "KHOI PHUC")
      throw new AppError("Chưa xác nhận.", { confirm: "Hãy gõ đúng: KHOI PHUC" });
    const place = text(data, "place");
    if (place !== "local" && place !== "drive") throw new AppError("Nơi lưu không hợp lệ.");
    const key = text(data, "key").trim();
    await restoreBackup(place, text(data, "name"), key ? parseKey(key) : undefined, actor.fullName);
    await clearSessionCookie();
    redirect("/dang-nhap?khoi-phuc=1");
  });
}

"use server";

import { revalidatePath } from "next/cache";
import type { Actor } from "@/lib/permissions";
import { upload } from "@/lib/upload";
import * as mail from "@/server/mail";
import { runAction, type ActionState } from "@/server/session";
import * as slips from "@/server/slips";

const run = (message: string, job: (actor: Actor) => Promise<unknown>) =>
  runAction(async (actor) => {
    await job(actor);
    revalidatePath("/", "layout");
    return { message };
  });
const all = (data: FormData) => Object.fromEntries(data);
const kindOf = (data: FormData) => (data.get("kind") === "logo" ? "logo" : "cover");

export async function saveSlipAction(_: ActionState, data: FormData) {
  return run("Đã lưu mẫu phiếu.", (a) => slips.saveSlipSettings(a, all(data)));
}
export async function saveBrandImageAction(_: ActionState, data: FormData) {
  return run("Đã lưu ảnh.", async (a) => slips.saveBrandImage(a, kindOf(data), await upload(data, "image")));
}
export async function removeBrandImageAction(_: ActionState, data: FormData) {
  return run("Đã xóa ảnh.", (a) => slips.removeBrandImage(a, kindOf(data)));
}

export async function saveMailAction(_: ActionState, data: FormData) {
  return run("Đã lưu. Bấm Gửi thư thử để kiểm tra.", (a) => mail.saveMail(a, all(data)));
}
export async function testMailAction() {
  return run("Đã gửi thư thử. Mở hộp thư của địa chỉ trên để xem.", mail.testMail);
}
export async function removeMailAction() {
  return run("Đã gỡ email.", mail.removeMail);
}

export async function sendConfirmationAction(_: ActionState, data: FormData) {
  return run("Đã gửi thư cho khách.", (a) => slips.sendConfirmation(a, all(data)));
}
export async function markConfirmationAction(_: ActionState, data: FormData) {
  return run("Đã đánh dấu.", (a) => slips.markConfirmationSent(a, all(data)));
}

"use server";

import { revalidatePath } from "next/cache";
import { AppError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import { uploadPapers } from "@/lib/upload";
import * as assets from "@/server/assets";
import * as requests from "@/server/data-requests";
import * as expenses from "@/server/expenses";
import * as maintenance from "@/server/maintenance";
import * as notes from "@/server/notes";
import { getActor, runAction, toFailure, type ActionState } from "@/server/session";
import * as tax from "@/server/tax";
import * as visitors from "@/server/visitors";

const run = (message: string, job: (actor: Actor) => Promise<unknown>) =>
  runAction(async (actor) => {
    await job(actor);
    revalidatePath("/", "layout");
    return { message };
  });
const all = (data: FormData) => Object.fromEntries(data);
const id = (data: FormData) => Number(data.get("id"));

/** Như `run`, nhưng câu báo do phần xử lý trả về. */
const tell = (job: (actor: Actor) => Promise<string>) =>
  runAction(async (actor) => {
    const message = await job(actor);
    revalidatePath("/", "layout");
    return { message };
  });
/** Bảng nhiều dòng gửi lên trong một ô dạng JSON. */
function rowsOf(data: FormData, name: string): unknown {
  try {
    return JSON.parse(String(data.get(name)));
  } catch {
    return undefined;
  }
}

export async function addDataRequestAction(_: ActionState, data: FormData) {
  return run("Đã ghi vào sổ.", (a) => requests.addDataRequest(a, all(data)));
}
export async function acknowledgeRequestAction(_: ActionState, data: FormData) {
  return run("Đã ghi là đã báo khách.", (a) => requests.acknowledgeRequest(a, all(data)));
}
export async function extendRequestAction(_: ActionState, data: FormData) {
  return run("Đã gia hạn.", (a) => requests.extendRequest(a, all(data)));
}
export async function finishRequestAction(_: ActionState, data: FormData) {
  return run("Đã xong yêu cầu này.", (a) => requests.finishRequest(a, all(data)));
}

export async function saveRoomAssetsAction(_: ActionState, data: FormData) {
  return run("Đã lưu danh sách.", (a) => assets.saveRoomAssets(a, { roomId: data.get("roomId"), version: data.get("version"), rows: rowsOf(data, "rows") }));
}
export async function copyRoomAssetsAction(_: ActionState, data: FormData) {
  return tell((a) => assets.copyRoomAssets(a, { fromId: data.get("fromId"), toIds: data.getAll("toIds"), update: data.get("update") }));
}
export async function refreshHandoverAction(_: ActionState, data: FormData) {
  return run("Đã lấy danh sách theo phòng.", (a) => assets.refreshHandover(a, all(data)));
}
export async function checkAssetsAction(_: ActionState, data: FormData) {
  return tell((a) => assets.checkAssets(a, { bookingId: data.get("bookingId"), version: data.get("version"), issues: rowsOf(data, "issues") }));
}
export async function removeAssetIssueAction(_: ActionState, data: FormData) {
  return run("Đã bỏ.", (a) => assets.removeAssetIssue(a, id(data)));
}
export async function saveExpenseAction(_: ActionState, data: FormData) {
  return run("Đã lưu khoản chi.", (a) => expenses.saveExpense(a, all(data)));
}
export async function deleteExpenseAction(_: ActionState, data: FormData) {
  return run("Đã xóa khoản chi.", (a) => expenses.deleteExpense(a, id(data)));
}
export async function addMaintenanceAction(_: ActionState, data: FormData) {
  return run("Đã thêm việc.", (a) => maintenance.addMaintenance(a, all(data)));
}
export async function completeMaintenanceAction(_: ActionState, data: FormData) {
  return run("Đã ghi hoàn thành.", (a) => maintenance.completeMaintenance(a, all(data)));
}
export async function cancelMaintenanceAction(_: ActionState, data: FormData) {
  return run("Đã bỏ việc này.", (a) => maintenance.cancelMaintenance(a, id(data)));
}
export async function addLostItemAction(_: ActionState, data: FormData) {
  return run("Đã ghi món đồ.", (a) => maintenance.addLostItem(a, all(data)));
}
export async function returnLostItemAction(_: ActionState, data: FormData) {
  return run("Đã trả đồ.", (a) => maintenance.returnLostItem(a, id(data)));
}
export async function saveTaxProfileAction(_: ActionState, data: FormData) {
  return run("Đã lưu thông tin khai thuế.", (a) => tax.saveTaxProfile(a, all(data)));
}
export async function saveTaxFormAction(_: ActionState, data: FormData) {
  return run("Đã lưu số liệu.", (a) => tax.saveTaxForm(a, all(data)));
}
export async function addVisitorAction(_: ActionState, data: FormData) {
  return run("Đã ghi người đến thăm.", async (a) => visitors.addVisitor(a, all(data), await uploadPapers(data)));
}
export async function saveVisitorPhotosAction(_: ActionState, data: FormData) {
  return run("Đã lưu ảnh.", async (a) => visitors.saveVisitorPhotos(a, id(data), await uploadPapers(data)));
}
export async function deleteVisitorPhotosAction(_: ActionState, data: FormData) {
  return run("Đã xóa ảnh.", (a) => visitors.deleteVisitorPhotos(a, id(data)));
}
export type VisitorPapers = { ok: true; data: Awaited<ReturnType<typeof visitors.readVisitorPapers>> } | { ok: false; message: string };

/** Đọc ảnh vừa chọn để điền sẵn. Chưa lưu ảnh cho tới khi bấm Ghi giờ vào. */
export async function readVisitorPapersAction(data: FormData): Promise<VisitorPapers> {
  try {
    const actor = await getActor();
    if (!actor) throw new AppError("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
    return { ok: true, data: await visitors.readVisitorPapers(actor, await uploadPapers(data)) };
  } catch (e) {
    return { ok: false, message: toFailure(e)?.message ?? "" };
  }
}
export async function visitorLeftAction(_: ActionState, data: FormData) {
  return run("Đã ghi giờ ra.", (a) => visitors.visitorLeft(a, id(data)));
}

export async function addNoteAction(_: ActionState, data: FormData) {
  return run("Đã thêm ghi chú.", (a) => notes.addNote(a, all(data)));
}
export async function editNoteAction(_: ActionState, data: FormData) {
  return run("Đã lưu ghi chú.", (a) => notes.editNote(a, all(data)));
}
export async function toggleNoteAction(_: ActionState, data: FormData) {
  return run("Đã cập nhật.", (a) => notes.toggleNote(a, id(data), data.get("done") === "1"));
}
export async function deleteNoteAction(_: ActionState, data: FormData) {
  return run("Đã xóa ghi chú.", (a) => notes.deleteNote(a, id(data)));
}

"use server";

import { revalidatePath } from "next/cache";
import type { Actor } from "@/lib/permissions";
import * as expenses from "@/server/expenses";
import * as maintenance from "@/server/maintenance";
import { runAction, type ActionState } from "@/server/session";
import * as visitors from "@/server/visitors";

const run = (message: string, job: (actor: Actor) => Promise<unknown>) =>
  runAction(async (actor) => {
    await job(actor);
    revalidatePath("/", "layout");
    return { message };
  });
const all = (data: FormData) => Object.fromEntries(data);
const id = (data: FormData) => Number(data.get("id"));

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
export async function addVisitorAction(_: ActionState, data: FormData) {
  return run("Đã ghi người đến thăm.", (a) => visitors.addVisitor(a, all(data)));
}
export async function visitorLeftAction(_: ActionState, data: FormData) {
  return run("Đã ghi giờ ra.", (a) => visitors.visitorLeft(a, id(data)));
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { formatVnd } from "@/lib/money";
import type { Actor } from "@/lib/permissions";
import { applySuggestedPrice } from "@/server/electricity";
import * as invoices from "@/server/invoices";
import * as money from "@/server/money";
import { replaceMeter } from "@/server/readings";
import * as services from "@/server/services";
import { runAction, type ActionState } from "@/server/session";

const refresh = () => revalidatePath("/", "layout");
const run = (message: string, job: (actor: Actor) => Promise<unknown>) =>
  runAction(async (actor) => {
    const result = await job(actor);
    refresh();
    return { message: typeof result === "string" ? result : message };
  });
const all = (data: FormData) => Object.fromEntries(data);
const id = (data: FormData) => Number(data.get("id"));

export async function recordPaymentAction(_: ActionState, data: FormData) {
  return run(data.get("direction") === "REFUND" ? "Đã ghi hoàn tiền." : "Đã ghi thu tiền.", (a) => money.recordPayment(a, all(data)));
}
export async function voidPaymentAction(_: ActionState, data: FormData) {
  return run("Đã hủy khoản này.", (a) => money.voidPayment(a, all(data)));
}
export async function addExtraAction(_: ActionState, data: FormData) {
  return run("Đã thêm.", (a) => money.addExtra(a, all(data)));
}
export async function removeExtraAction(_: ActionState, data: FormData) {
  return run("Đã bỏ.", (a) => money.removeExtra(a, id(data)));
}
export async function chargeServiceAction(_: ActionState, data: FormData) {
  return run("Đã thêm dịch vụ.", (a) => services.chargeService(a, all(data)));
}
export async function addServiceAction(_: ActionState, data: FormData) {
  return run("Đã thêm vào bảng giá.", (a) => services.addService(a, all(data)));
}
export async function updateServiceAction(_: ActionState, data: FormData) {
  return run("Đã lưu dịch vụ.", (a) => services.updateService(a, all(data)));
}
export async function addFeeAction(_: ActionState, data: FormData) {
  return run("Đã thêm phí.", (a) => money.addFee(a, all(data)));
}
export async function removeFeeAction(_: ActionState, data: FormData) {
  return run("Đã bỏ phí.", (a) => money.removeFee(a, id(data)));
}
export async function receiveDepositAction(_: ActionState, data: FormData) {
  return run("Đã ghi nhận cọc.", (a) => money.receiveDeposit(a, all(data)));
}
export async function voidDepositAction(_: ActionState, data: FormData) {
  return run("Đã hủy dòng cọc.", (a) => money.voidDeposit(a, all(data)));
}
export async function settleAction(_: ActionState, data: FormData) {
  return run("", async (a) => {
    const { refund, debt } = await money.settle(a, all(data));
    return debt ? `Đã quyết toán. Khách còn nợ ${formatVnd(debt)}.` : refund ? `Đã quyết toán. Trả lại khách ${formatVnd(refund)}.` : "Đã quyết toán.";
  });
}
export async function undoSettlementAction(_: ActionState, data: FormData) {
  return run("Đã hủy quyết toán.", (a) => money.undoSettlement(a, all(data)));
}

export async function firstInvoiceAction(_: ActionState, data: FormData) {
  return run("Đã lập phiếu.", (a) => invoices.createFirstInvoiceNow(a, id(data)));
}
export async function finalInvoiceAction(_: ActionState, data: FormData) {
  return run("Đã lập phiếu cuối.", (a) => invoices.createFinalInvoice(a, id(data)));
}
export async function changeItemAction(_: ActionState, data: FormData) {
  return run("Đã sửa số tiền.", (a) => invoices.changeItemAmount(a, all(data)));
}
export async function voidInvoiceAction(_: ActionState, data: FormData) {
  return run("Đã hủy phiếu.", (a) => invoices.voidInvoice(a, all(data)));
}
export async function applyElectricPriceAction(_: ActionState, data: FormData) {
  return run("Đã đổi giá điện.", (a) => applySuggestedPrice(a, all(data)));
}
export async function utilityBillAction(_: ActionState, data: FormData) {
  return run("Đã lưu hóa đơn.", (a) => invoices.saveUtilityBill(a, all(data)));
}
export async function replaceMeterAction(_: ActionState, data: FormData) {
  return run("Đã ghi thay đồng hồ.", (a) => replaceMeter(a, all(data)));
}

/** Gộp các ô "rows.12.electric" thành { rows: { "12": { electric: ... } } }. */
export async function closeMonthAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    const rows: Record<string, Record<string, unknown>> = {};
    const rest: Record<string, unknown> = {};
    for (const [k, v] of data) {
      const m = /^rows\.(\d+)\.(\w+)$/.exec(k);
      if (m) (rows[m[1]] ??= {})[m[2]] = v;
      else rest[k] = v;
    }
    await invoices.createMonthlyInvoices(actor, { ...rest, rows });
    refresh();
    redirect(`/thu-tien?xem=phieu&thang=${rest.month}`);
  });
}

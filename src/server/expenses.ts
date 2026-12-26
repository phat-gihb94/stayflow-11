import { z } from "zod";
import { formatDay, today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import { assertCan, type Actor } from "@/lib/permissions";
import { monthEnd, monthStart } from "@/lib/rent";
import { parse, zDay, zId, zMoney, zText } from "@/lib/validate";
import { audit } from "./audit";

const optionalId = z.preprocess((v) => (v === "" || v == null ? null : v), zId.nullable());
const schema = z.object({
  date: zDay.refine((v) => v <= today(), "Không chọn ngày trong tương lai.").refine((v) => v >= "2020-01-01", "Hãy kiểm tra lại năm."),
  category: z.enum(Object.keys(EXPENSE_CATEGORY) as (keyof typeof EXPENSE_CATEGORY)[], "Hãy chọn loại chi."),
  amount: zMoney.refine((v) => v > 0, "Số tiền phải lớn hơn 0."),
  roomId: optionalId,
  description: zText(300),
});

/** Thêm mới, hoặc sửa khi có id. */
export async function saveExpense(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { id } = parse(z.object({ id: optionalId }), { id: (raw as { id?: unknown }).id });
  const data = parse(schema, raw);
  await db.$transaction(async (tx) => {
    const before = id ? await tx.expense.findUnique({ where: { id } }) : null;
    if (id && !before) throw new AppError("Khoản chi này đã bị xóa.");
    const e = id ? await tx.expense.update({ where: { id }, data }) : await tx.expense.create({ data });
    await audit(tx, actor, { action: id ? "UPDATE" : "CREATE", entity: "Expense", entityId: e.id, summary: `${id ? "Sửa" : "Ghi"} chi ${formatVnd(e.amount)}, ${EXPENSE_CATEGORY[e.category]}, ngày ${formatDay(e.date)}`, before, after: data });
  });
}

export async function deleteExpense(actor: Actor, id: number) {
  assertCan(actor, "void");
  await db.$transaction(async (tx) => {
    const e = await tx.expense.findUnique({ where: { id } });
    if (!e) throw new AppError("Khoản chi này đã bị xóa.");
    await tx.expense.delete({ where: { id } });
    await audit(tx, actor, { action: "DELETE", entity: "Expense", entityId: id, summary: `Xóa chi ${formatVnd(e.amount)}, ${EXPENSE_CATEGORY[e.category]}, ngày ${formatDay(e.date)}`, before: e });
  });
}

export async function listExpenses(actor: Actor, month: string) {
  assertCan(actor, "operate");
  return db.expense.findMany({ where: { date: { gte: monthStart(month), lt: monthEnd(month) } }, orderBy: [{ date: "desc" }, { id: "desc" }], include: { room: { select: { roomNumber: true } } } });
}

/** Chi phí sửa chữa ghi cùng lúc với việc bảo trì. */
export const addRepairCost = (tx: Tx, input: { maintenanceId: number; roomId: number | null; amount: number; date: string; description: string }) =>
  tx.expense.create({ data: { ...input, category: "REPAIR" } });

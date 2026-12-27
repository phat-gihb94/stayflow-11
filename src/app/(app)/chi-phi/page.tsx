import type { Metadata } from "next";
import { deleteExpenseAction, saveExpenseAction } from "@/app/ops-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { MoneyTabs } from "@/components/section-tabs";
import { Section } from "@/components/section";
import { formatDay, today } from "@/lib/dates";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { isMonth, monthOf } from "@/lib/rent";
import { roomOptions } from "@/server/bookings";
import { listExpenses } from "@/server/expenses";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Chi phí" };

type Expense = Awaited<ReturnType<typeof listExpenses>>[number];
type Rooms = Awaited<ReturnType<typeof roomOptions>>;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<{ thang?: string }> }) {
  const actor = await requirePage("operate");
  const { thang } = await searchParams;
  const month = isMonth(thang) ? thang : monthOf(today());
  const [rows, rooms] = await Promise.all([listExpenses(actor, month), roomOptions(actor)]);
  return (
    <>
      <PageHeader title="Thu chi" />
      <MoneyTabs active="chi-phi" />
      <Section title="Ghi khoản chi">
        <ExpenseForm rooms={rooms} />
      </Section>
      <div className="mt-6">
        <MonthNav month={month} href="/chi-phi?thang=" />
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Tháng này chưa ghi khoản chi nào.</p>
        ) : (
          <>
            <p className="mb-3 text-sm">
              Tổng chi <strong className="text-lg tabular-nums">{formatVnd(rows.reduce((s, e) => s + e.amount, 0))}</strong>
            </p>
            <ul className="divide-y rounded-xl border bg-card">
              {rows.map((e) => (
                <li key={e.id} className="p-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium">{EXPENSE_CATEGORY[e.category]}</span>
                      <span className="block text-xs text-muted-foreground">{[formatDay(e.date), e.room?.roomNumber, e.description].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatVnd(e.amount)}</span>
                  </div>
                  <details>
                    <summary className="cursor-pointer py-1 text-xs text-muted-foreground underline underline-offset-4">Sửa</summary>
                    <div className="space-y-3 pt-2">
                      <ExpenseForm key={e.updatedAt.getTime()} rooms={rooms} expense={e} />
                      {can(actor, "void") && (
                        <ActionForm action={deleteExpenseAction} confirmText={`Xóa khoản chi ${formatVnd(e.amount)}?`}>
                          <input type="hidden" name="id" value={e.id} />
                          <SubmitButton variant="destructive" size="sm">
                            Xóa
                          </SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

function ExpenseForm({ rooms, expense }: { rooms: Rooms; expense?: Expense }) {
  return (
    <ActionForm action={saveExpenseAction} resetOnSuccess={!expense} className="space-y-2">
      {expense && <input type="hidden" name="id" value={expense.id} />}
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <SelectField name="category" label="Loại chi" defaultValue={expense?.category ?? ""} required>
          <option value="">Chọn loại</option>
          {Object.entries(EXPENSE_CATEGORY).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectField>
        <MoneyField name="amount" label="Số tiền (₫)" defaultValue={expense ? formatAmount(expense.amount) : ""} required />
        <TextField name="date" label="Ngày chi" type="date" max={today()} defaultValue={expense?.date ?? today()} required />
        <SelectField name="roomId" label="Phòng" defaultValue={expense?.roomId ?? ""}>
          <option value="">Chung cả tòa</option>
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.roomNumber}
            </option>
          ))}
        </SelectField>
        <TextField name="description" label="Nội dung" maxLength={300} defaultValue={expense?.description ?? ""} autoComplete="off" className="sm:col-span-2" />
      </div>
      <SubmitButton variant={expense ? "outline" : "default"}>{expense ? "Lưu" : "Ghi chi"}</SubmitButton>
    </ActionForm>
  );
}

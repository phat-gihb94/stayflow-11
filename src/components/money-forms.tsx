import { recordPaymentAction } from "@/app/money-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { today } from "@/lib/dates";
import { MANUAL_METHODS, PAYMENT_METHOD } from "@/lib/labels";
import { formatAmount } from "@/lib/money";
import type { ActionState } from "@/server/session";

export const summaryClass = "cursor-pointer py-3 text-sm font-medium text-primary underline-offset-4 hover:underline";

export function MethodField({ label = "Hình thức", ...select }: { label?: string } & Pick<React.ComponentProps<"select">, "value" | "onChange">) {
  return (
    <SelectField name="method" label={label} {...(select.value === undefined ? { defaultValue: "TRANSFER" } : select)}>
      {MANUAL_METHODS.map((m) => (
        <option key={m} value={m}>
          {PAYMENT_METHOD[m]}
        </option>
      ))}
    </SelectField>
  );
}

/** Còn nợ thì mở sẵn ô thu, thừa thì mở sẵn ô hoàn. */
export function PaymentForm({ bookingId, invoiceId, due, paid }: { bookingId: number; invoiceId?: number; due: number; paid: number }) {
  const form = (direction: "IN" | "REFUND", amount: number) => (
    <ActionForm key={`${direction}${due}/${paid}`} action={recordPaymentAction} className="space-y-2">
      <input type="hidden" name="bookingId" value={bookingId} />
      {invoiceId && <input type="hidden" name="invoiceId" value={invoiceId} />}
      <input type="hidden" name="direction" value={direction} />
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <MoneyField name="amount" label={direction === "IN" ? "Số tiền thu (₫)" : "Số tiền hoàn (₫)"} defaultValue={amount > 0 ? formatAmount(amount) : ""} required />
        <MethodField />
        <TextField name="paidDate" label="Ngày" type="date" max={today()} defaultValue={today()} required />
        <TextField name="notes" label="Ghi chú" maxLength={300} autoComplete="off" />
      </div>
      <SubmitButton variant={direction === "IN" ? "default" : "outline"}>{direction === "IN" ? "Ghi thu tiền" : "Ghi hoàn tiền"}</SubmitButton>
    </ActionForm>
  );
  return (
    <>
      {due > 0 && form("IN", due)}
      {due < 0 && form("REFUND", -due)}
      {due >= 0 && paid > 0 && (
        <details className="mt-3 border-t">
          <summary className={summaryClass}>Hoàn tiền cho khách</summary>
          {form("REFUND", 0)}
        </details>
      )}
    </>
  );
}

/** Nút hủy có ô lý do, ẩn cho tới khi cần. */
export function VoidForm({ action, fields, label = "Hủy", confirmText }: { action: (s: ActionState, d: FormData) => Promise<ActionState>; fields: Record<string, number>; label?: string; confirmText: string }) {
  return (
    <details>
      <summary className="cursor-pointer py-1 text-xs text-muted-foreground underline underline-offset-4">{label}</summary>
      <ActionForm action={action} confirmText={confirmText} className="flex flex-wrap items-end gap-2 pt-2">
        {Object.entries(fields).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <TextField name="reason" label="Lý do" maxLength={200} autoComplete="off" className="w-full max-w-60" required />
        <SubmitButton variant="destructive" size="sm" className="mb-6">
          {label}
        </SubmitButton>
      </ActionForm>
    </details>
  );
}

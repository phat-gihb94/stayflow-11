import { voidPaymentAction } from "@/app/money-actions";
import { VoidForm } from "@/components/money-forms";
import { formatDay } from "@/lib/dates";
import { PAYMENT_METHOD } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import { cn } from "@/lib/utils";

type Payment = {
  id: number;
  direction: "IN" | "REFUND";
  method: keyof typeof PAYMENT_METHOD;
  amount: number;
  paidDate: string;
  notes: string;
  settlementId: string | null;
  voidedAt: Date | null;
  voidReason: string | null;
  receivedBy: { fullName: string } | null;
};

export function PaymentList({ payments, canVoid }: { payments: Payment[]; canVoid: boolean }) {
  if (payments.length === 0) return <p className="text-sm text-muted-foreground">Chưa có khoản thu nào.</p>;
  return (
    <ul className="divide-y text-sm">
      {payments.map((p) => (
        <li key={p.id} className="py-2 first:pt-0">
          <div className={cn("flex items-baseline justify-between gap-3", p.voidedAt && "text-muted-foreground line-through")}>
            <span>
              {p.direction === "IN" ? "Thu" : "Hoàn"} · {PAYMENT_METHOD[p.method]} · {formatDay(p.paidDate)}
            </span>
            <span className="font-medium tabular-nums">
              {p.direction === "IN" ? "" : "-"}
              {formatVnd(p.amount)}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">{[p.receivedBy?.fullName, p.notes, p.voidedAt && `Đã hủy: ${p.voidReason}`].filter(Boolean).join(" · ")}</p>
          {canVoid && !p.voidedAt && !p.settlementId && <VoidForm action={voidPaymentAction} fields={{ id: p.id }} confirmText={`Hủy khoản ${formatVnd(p.amount)} ngày ${formatDay(p.paidDate)}?`} />}
        </li>
      ))}
    </ul>
  );
}

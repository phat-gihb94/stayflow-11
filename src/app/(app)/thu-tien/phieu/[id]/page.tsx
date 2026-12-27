import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { changeItemAction, voidInvoiceAction } from "@/app/money-actions";
import { ActionForm, MoneyField, SubmitButton, TextField } from "@/components/action-form";
import { Bill } from "@/components/bill";
import { MessageBox } from "@/components/message-box";
import { PaymentForm, summaryClass, VoidForm } from "@/components/money-forms";
import { PaymentList } from "@/components/payment-list";
import { Section } from "@/components/section";
import { formatAmount, formatReading, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getInvoice } from "@/server/invoices";
import { guestMessages } from "@/server/messages";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Phiếu báo tiền" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const inv = await getInvoice(actor, Number((await params).id));
  if (!inv) notFound();
  const live = inv.status !== "VOID";
  const canVoid = can(actor, "void");
  const outbox = await guestMessages(actor, inv.booking.id);
  const reminder = outbox?.messages.find((m) => m.key === `tien-${inv.id}`);
  return (
    <>
      <p className="mb-4 text-sm print:hidden">
        <Link href={`/dat-phong/${inv.booking.id}`} className="text-primary underline-offset-4 hover:underline">
          Về booking {inv.booking.code}
        </Link>
      </p>
      <Bill
        title={inv.title}
        titleEn={inv.month ? "Monthly bill" : "Final bill"}
        number={inv.number}
        guestName={inv.booking.primaryGuest.fullName}
        roomNumber={inv.booking.room.roomNumber}
        period={inv.period}
        dueDate={inv.dueDate}
        lines={inv.items.map((i) => ({
          key: i.id,
          type: i.type,
          description: i.description,
          descriptionEn: i.descriptionEn,
          amount: i.amount,
          note: i.oldReading !== null ? `${formatReading(i.oldReading)} → ${formatReading(i.newReading!)} = ${formatReading(i.quantity)} x ${formatAmount(i.unitPrice)}` : undefined,
        }))}
        total={inv.total}
        paid={inv.paid}
        due={inv.due}
        isVoid={!live}
      />
      <div className="mt-5 space-y-5 print:hidden">
        {!live && <p className="text-sm text-muted-foreground">Phiếu đã hủy. Lý do: {inv.voidReason}</p>}
        {live && (inv.due !== 0 || inv.paid > 0) && (
          <Section title={inv.due > 0 ? `Còn phải thu ${formatVnd(inv.due)}` : inv.due < 0 ? `Cần hoàn khách ${formatVnd(-inv.due)}` : "Đã thu đủ"}>
            {inv.booking.status === "CHECKED_OUT" && inv.due !== 0 && <p className="mb-3 text-sm text-muted-foreground">Khách đã trả phòng. Nếu còn giữ cọc, hãy quyết toán ở trang booking để trừ vào cọc.</p>}
            <PaymentForm bookingId={inv.booking.id} invoiceId={inv.id} due={inv.due} paid={inv.paid} />
          </Section>
        )}
        {outbox && reminder && (
          <Section title="Nhắn khách trả tiền" description="Gửi kèm ảnh phiếu ở trên để khách quét mã. App không tự gửi.">
            <MessageBox key={reminder.text} label="Nội dung, sửa được" message={reminder.text} email={outbox.email} subject={reminder.subject} />
          </Section>
        )}
        <Section title="Các khoản đã ghi">
          <PaymentList payments={inv.payments} canVoid={canVoid} />
        </Section>
        {canVoid && live && (
          <Section title="Sửa hoặc hủy phiếu" description="Chỉ quản lý làm được. Mọi thay đổi đều ghi vào nhật ký.">
            <div className="divide-y">
              {inv.items.map((i) => (
                <details key={i.id}>
                  <summary className={summaryClass}>
                    Sửa: {i.description}, {formatVnd(i.amount)}
                  </summary>
                  {i.note && <p className="mb-2 text-xs text-muted-foreground">Lần sửa trước: {i.note}</p>}
                  <ActionForm key={inv.version} action={changeItemAction} className="space-y-2 pb-4">
                    <input type="hidden" name="itemId" value={i.id} />
                    <input type="hidden" name="version" value={inv.version} />
                    <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                      <MoneyField name="amount" label={i.amount < 0 ? "Số tiền giảm mới (₫)" : "Số tiền mới (₫)"} defaultValue={formatAmount(Math.abs(i.amount))} required />
                      <TextField name="reason" label="Lý do" maxLength={200} autoComplete="off" required />
                    </div>
                    <SubmitButton variant="outline">Lưu</SubmitButton>
                  </ActionForm>
                </details>
              ))}
              <div className="pt-2">
                <VoidForm action={voidInvoiceAction} fields={{ id: inv.id, version: inv.version }} label="Hủy phiếu này" confirmText={`Hủy phiếu ${inv.number}? Sau đó có thể lập lại phiếu khác cho cùng kỳ.`} />
              </div>
            </div>
          </Section>
        )}
      </div>
    </>
  );
}

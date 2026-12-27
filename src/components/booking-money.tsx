import Link from "next/link";
import {
  addExtraAction,
  addFeeAction,
  finalInvoiceAction,
  firstInvoiceAction,
  removeExtraAction,
  removeFeeAction,
  replaceMeterAction,
  settleAction,
  undoSettlementAction,
  voidDepositAction,
} from "@/app/money-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { DepositForm } from "@/components/deposit-form";
import { MethodField, PaymentForm, summaryClass, VoidForm } from "@/components/money-forms";
import { PaymentList } from "@/components/payment-list";
import { Section } from "@/components/section";
import { ServiceForm } from "@/components/service-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDay, today } from "@/lib/dates";
import { DEPOSIT_ENTRY, EXTRA_TYPES, INVOICE_STATUS, ITEM_TYPE } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { cn } from "@/lib/utils";
import { signedExtra } from "@/server/invoices";
import type { getMoney } from "@/server/money";
import { bankOf, getSettingRow } from "@/server/settings";

export type Money = NonNullable<Awaited<ReturnType<typeof getMoney>>>;
type BookingRef = { id: number; code: string; type: "SHORT_TERM" | "LONG_TERM"; status: string; checkInDate: string; checkOutDate: string; room: { roomNumber: string }; primaryGuest: { fullName: string } };
type Props = { booking: BookingRef; money: Money };

export function BookingMoney({ booking, money }: Props) {
  return booking.type === "SHORT_TERM" ? (
    <ShortMoney booking={booking} money={money} />
  ) : (
    <>
      {booking.status === "CHECKED_OUT" && <Settlement booking={booking} money={money} />}
      <Deposit booking={booking} money={money} />
      <LongMoney booking={booking} money={money} />
    </>
  );
}

const isClosed = (b: BookingRef) => b.status === "CANCELLED" || b.status === "NO_SHOW";
const isOpen = (b: BookingRef) => b.status === "CONFIRMED" || b.status === "CHECKED_IN";

function Row({ label, value, strong }: { label: React.ReactNode; value: number; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", strong && "text-base font-semibold")}>
      <dt>{label}</dt>
      <dd className="shrink-0 tabular-nums">{formatVnd(value)}</dd>
    </div>
  );
}

function ShortMoney({ booking, money }: Props) {
  const closed = isClosed(booking);
  return (
    <Section title="Tiền phòng">
      <dl className="mb-4 space-y-1 text-sm">
        {closed ? (
          <Row label="Giữ lại sau khi hủy" value={money.paid} strong />
        ) : (
          <>
            <Row label="Tiền phòng" value={money.rooms} />
            {money.extras !== 0 && <Row label="Dịch vụ, phụ thu, giảm giá" value={money.extras} />}
            <Row label="Đã thu" value={money.paid} />
            <Row label={money.due < 0 ? "Cần hoàn khách" : "Còn phải thu"} value={Math.abs(money.due)} strong />
          </>
        )}
      </dl>
      {!closed && (
        <>
          <Link href={`/dat-phong/${booking.id}/phieu`} className={cn(buttonVariants({ variant: "outline" }), "mb-4")}>
            Phiếu báo tiền và mã QR
          </Link>
          <PaymentForm bookingId={booking.id} due={money.due} paid={money.paid} />
          <Extras booking={booking} money={money} />
        </>
      )}
      <details className="border-t" open={money.payments.length > 0}>
        <summary className={summaryClass}>Các khoản đã ghi ({money.payments.length})</summary>
        <PaymentList payments={money.payments} canVoid={money.canVoid} />
      </details>
    </Section>
  );
}

function Extras({ booking, money }: Props) {
  return (
    <details className="mt-3 border-t" open={money.extraList.some((e) => e.invoiceId === null)}>
      <summary className={summaryClass}>Dịch vụ, phụ thu, giảm giá, bồi thường</summary>
      {money.extraList.length > 0 && (
        <ul className="mb-3 divide-y text-sm">
          {money.extraList.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="min-w-0">
                {e.description}
                <span className="block text-xs text-muted-foreground">
                  {ITEM_TYPE[e.type]}, {formatDay(e.date)}
                  {e.invoiceId && ", đã vào phiếu"}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                {formatVnd(signedExtra(e))}
                {e.invoiceId === null && (
                  <ActionForm action={removeExtraAction} confirmText={`Bỏ khoản ${e.description}?`}>
                    <input type="hidden" name="id" value={e.id} />
                    <SubmitButton variant="outline" size="sm">
                      Bỏ
                    </SubmitButton>
                  </ActionForm>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {money.services.length > 0 ? (
        <>
          <h3 className="mb-2 text-sm font-semibold">Dịch vụ theo bảng giá</h3>
          <ServiceForm bookingId={booking.id} services={money.services} long={booking.type === "LONG_TERM"} />
          <h3 className="mt-2 mb-2 border-t pt-3 text-sm font-semibold">Khoản khác</h3>
        </>
      ) : (
        <p className="mb-3 text-sm text-muted-foreground">
          Hay bán kèm dịch vụ?{" "}
          <Link href="/phong/dich-vu" className="font-medium text-primary underline underline-offset-4">
            Lập bảng giá
          </Link>{" "}
          để chỉ cần chọn và nhập số lượng.
        </p>
      )}
      <ActionForm action={addExtraAction} resetOnSuccess className="space-y-2 pb-3">
        <input type="hidden" name="bookingId" value={booking.id} />
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
          <SelectField name="type" label="Loại" defaultValue="EXTRA">
            {EXTRA_TYPES.map((t) => (
              <option key={t} value={t}>
                {ITEM_TYPE[t]}
              </option>
            ))}
          </SelectField>
          <TextField name="description" label="Nội dung" maxLength={200} autoComplete="off" />
          <MoneyField name="amount" label="Số tiền (₫)" required />
        </div>
        {booking.type === "LONG_TERM" && <p className="text-xs text-muted-foreground">Khoản này sẽ vào phiếu kế tiếp.</p>}
        <SubmitButton variant="outline">Thêm</SubmitButton>
      </ActionForm>
    </details>
  );
}

async function Deposit({ booking, money }: Props) {
  const s = await getSettingRow();
  const missing = money.depositRequired - money.held;
  const settled = [...money.depositEntries, ...money.payments].some((x) => x.settlementId && !x.voidedAt);
  return (
    <Section title="Tiền cọc" description="Tiền giữ hộ khách, chưa tính vào doanh thu.">
      <p className="mb-3 text-sm">
        Đang giữ <strong className="text-lg tabular-nums">{formatVnd(money.held)}</strong>
        {isOpen(booking) && (missing > 0 ? <span className="font-semibold text-red-800"> · Còn thiếu {formatVnd(missing)}</span> : " · Đã đủ")}
      </p>
      {money.depositEntries.length > 0 && (
        <ul className="mb-3 divide-y text-sm">
          {money.depositEntries.map((e) => (
            <li key={e.id} className="py-1.5">
              <div className={cn("flex justify-between gap-3", e.voidedAt && "text-muted-foreground line-through")}>
                <span>
                  {DEPOSIT_ENTRY[e.type]} · {formatDay(e.date)}
                </span>
                <span className="tabular-nums">
                  {e.type === "RECEIVED" ? "" : "-"}
                  {formatVnd(e.amount)}
                </span>
              </div>
              {(e.notes || e.voidedAt) && <p className="text-xs text-muted-foreground">{e.voidedAt ? `Đã hủy: ${e.voidReason}` : e.notes}</p>}
              {money.canVoid && isOpen(booking) && !e.voidedAt && e.type === "RECEIVED" && (
                <VoidForm action={voidDepositAction} fields={{ id: e.id }} confirmText={`Hủy dòng nhận cọc ${formatVnd(e.amount)}?`} />
              )}
            </li>
          ))}
        </ul>
      )}
      {isOpen(booking) && missing > 0 && (
        <DepositForm
          key={missing}
          bookingId={booking.id}
          required={money.depositRequired}
          held={money.held}
          day={today()}
          slip={{
            code: booking.code,
            guestName: booking.primaryGuest.fullName,
            roomNumber: booking.room.roomNumber,
            period: `${formatDay(booking.checkInDate)} đến ${formatDay(booking.checkOutDate)}`,
            propertyName: s.propertyName,
            propertyAddress: s.propertyAddress,
            bank: bankOf(s),
          }}
        />
      )}
      {money.canVoid && settled && <VoidForm action={undoSettlementAction} fields={{ bookingId: booking.id }} label="Hủy quyết toán" confirmText="Hủy toàn bộ lần quyết toán? Các khoản trừ cọc, giữ cọc và hoàn cọc sẽ bị hủy cùng lúc." />}
    </Section>
  );
}

function LongMoney({ booking, money }: Props) {
  const live = money.invoices.filter((i) => i.status !== "VOID");
  // Khoản thu không gắn phiếu chỉ có ở booking đã hủy (tiền hoàn).
  const loose = money.payments.filter((p) => !p.invoiceId);
  return (
    <Section title="Phiếu và phí hằng tháng">
      {live.length === 0 && <p className="mb-3 text-sm text-muted-foreground">Chưa có phiếu nào. Phiếu tháng đầu được lập khi khách nhận phòng.</p>}
      {money.invoices.length > 0 && (
        <ul className="mb-3 divide-y text-sm">
          {money.invoices.map((i) => (
            <li key={i.id}>
              <Link href={`/thu-tien/phieu/${i.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:underline">
                <span className={cn("min-w-0", i.status === "VOID" && "text-muted-foreground line-through")}>
                  <span className="block font-medium">{i.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {i.number} · Hạn {formatDay(i.dueDate)}
                    {i.status === "PARTIAL" && ` · Còn ${formatVnd(i.due)}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-medium tabular-nums">{formatVnd(i.total)}</span>
                  <Badge variant={i.status === "PAID" ? "secondary" : i.status === "VOID" ? "destructive" : "outline"}>{INVOICE_STATUS[i.status]}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {booking.status === "CONFIRMED" && live.length === 0 && (
        <ActionForm action={firstInvoiceAction} className="mb-3">
          <input type="hidden" name="id" value={booking.id} />
          <SubmitButton variant="outline">Lập phiếu tháng đầu để thu trước</SubmitButton>
        </ActionForm>
      )}
      {booking.status === "CHECKED_IN" && (
        <Link href="/thu-tien/chot" className={cn(buttonVariants({ variant: "outline" }), "mb-3")}>
          Chốt tháng
        </Link>
      )}
      {loose.length > 0 && <PaymentList payments={loose} canVoid={money.canVoid} />}
      {!isClosed(booking) && <Extras booking={booking} money={money} />}
      {isOpen(booking) && (
        <details className="border-t" open={money.fees.length > 0}>
          <summary className={summaryClass}>Phí hằng tháng (Wi-Fi, gửi xe, rác)</summary>
          {money.fees.length > 0 && (
            <ul className="mb-3 divide-y text-sm">
              {money.fees.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span>{f.name}</span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {formatVnd(f.amount)}
                    <ActionForm action={removeFeeAction} confirmText={`Bỏ phí ${f.name} từ phiếu sau?`}>
                      <input type="hidden" name="id" value={f.id} />
                      <SubmitButton variant="outline" size="sm">
                        Bỏ
                      </SubmitButton>
                    </ActionForm>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ActionForm action={addFeeAction} resetOnSuccess className="space-y-2 pb-3">
            <input type="hidden" name="bookingId" value={booking.id} />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <TextField name="name" label="Tên phí" maxLength={60} autoComplete="off" required />
              <MoneyField name="amount" label="Số tiền mỗi tháng (₫)" required />
            </div>
            <p className="text-xs text-muted-foreground">Tính từ phiếu kế tiếp. Tháng lẻ tính theo cùng tỷ lệ với tiền phòng.</p>
            <SubmitButton variant="outline">Thêm phí</SubmitButton>
          </ActionForm>
        </details>
      )}
      {booking.status === "CHECKED_IN" && (
        <details className="border-t">
          <summary className={summaryClass}>Thay đồng hồ điện, nước</summary>
          <ActionForm action={replaceMeterAction} resetOnSuccess confirmText="Ghi thay đồng hồ? Kiểm tra kỹ số vì không sửa lại được." className="space-y-2 pb-3">
            <input type="hidden" name="bookingId" value={booking.id} />
            <p className="text-xs text-muted-foreground">Chỉ điền cho đồng hồ được thay, để trống loại còn lại.</p>
            <div className="grid max-w-md grid-cols-2 gap-x-4 gap-y-2">
              {(
                [
                  ["electricOld", "Điện: số cuối đồng hồ cũ"],
                  ["electricNew", "Điện: số đầu đồng hồ mới"],
                  ["waterOld", "Nước: số cuối đồng hồ cũ"],
                  ["waterNew", "Nước: số đầu đồng hồ mới"],
                ] as const
              ).map(([name, label]) => (
                <TextField key={name} name={name} label={label} inputMode="decimal" autoComplete="off" />
              ))}
            </div>
            <SubmitButton variant="outline">Ghi thay đồng hồ</SubmitButton>
          </ActionForm>
        </details>
      )}
    </Section>
  );
}

/** Hai bước: đưa mọi khoản còn lại vào phiếu cuối, rồi trừ cọc và hoàn khách. */
function Settlement({ booking, money }: Props) {
  if (money.unbilledError)
    return (
      <Section title="Quyết toán trả phòng">
        <p className="text-sm text-red-800">{money.unbilledError}</p>
      </Section>
    );
  if (money.unbilled.length > 0)
    return (
      <Section title="Quyết toán trả phòng: bước 1 trong 2" description="Kiểm tra các khoản chưa tính. Nếu khách làm hỏng đồ, hãy ghi trước ở mục Kiểm tra tài sản, hoặc thêm khoản bồi thường ở mục phụ thu.">
        <dl className="mb-4 space-y-1 text-sm">
          {money.unbilled.map((l, i) => (
            <Row key={i} label={l.description} value={l.amount} />
          ))}
          <Row label="Tổng" value={money.unbilled.reduce((s, l) => s + l.amount, 0)} strong />
        </dl>
        <ActionForm action={finalInvoiceAction}>
          <input type="hidden" name="id" value={booking.id} />
          <SubmitButton>Lập phiếu cuối</SubmitButton>
        </ActionForm>
      </Section>
    );
  const hasCredit = money.invoices.some((i) => i.due < 0);
  if (money.held === 0 && !hasCredit)
    return money.due > 0 ? (
      <Section title={`Khách còn nợ ${formatVnd(money.due)}`}>
        <p className="text-sm text-muted-foreground">Đã dùng hết tiền cọc. Hãy thu tiếp theo từng phiếu bên dưới.</p>
      </Section>
    ) : null;
  const left = money.held - money.due;
  return (
    <Section title="Quyết toán trả phòng: bước 2 trong 2">
      <dl className="mb-4 space-y-1 text-sm">
        <Row label="Tiền cọc đang giữ" value={money.held} />
        <Row label={money.due < 0 ? "Khách trả thừa" : "Khách còn nợ"} value={Math.abs(money.due)} />
        <Row label={left < 0 ? "Khách còn phải trả thêm" : "Trả lại khách"} value={Math.abs(left)} strong />
      </dl>
      <ActionForm action={settleAction} confirmText="Quyết toán và ghi hoàn tiền cho khách?" className="space-y-2">
        <input type="hidden" name="bookingId" value={booking.id} />
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          {left > 0 && money.held > 0 && (
            <>
              <MoneyField name="forfeit" label="Giữ lại thêm từ cọc (₫)" hint="Ví dụ khách phá hợp đồng. Để trống nếu trả hết." />
              <TextField name="notes" label="Lý do giữ lại" maxLength={300} autoComplete="off" />
            </>
          )}
          <MethodField label="Hoàn tiền bằng" />
          <TextField name="date" label="Ngày" type="date" max={today()} defaultValue={today()} required />
        </div>
        <SubmitButton>Quyết toán</SubmitButton>
      </ActionForm>
    </Section>
  );
}

/** Ô nhập khi hủy booking đã nhận tiền. */
export function CancelMoneyFields({ money }: { money: Money }) {
  if (money.paid <= 0 && money.held <= 0) return null;
  return (
    <>
      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">Khách đã đưa tiền. Nhập số tiền trả lại, nhập 0 nếu giữ hết. Phần giữ lại tính vào doanh thu.</p>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        {money.paid > 0 && <MoneyField name="refund" label={`Hoàn tiền phòng, tối đa ${formatVnd(money.paid)}`} required />}
        {money.held > 0 && <MoneyField name="refundDeposit" label={`Hoàn tiền cọc, tối đa ${formatVnd(money.held)}`} required />}
        <MethodField label="Hoàn bằng" />
      </div>
    </>
  );
}

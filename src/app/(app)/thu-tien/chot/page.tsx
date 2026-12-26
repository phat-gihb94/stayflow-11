import type { Metadata } from "next";
import Link from "next/link";
import { closeMonthAction, utilityBillAction } from "@/app/money-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { CloseRow } from "@/components/close-row";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { today } from "@/lib/dates";
import { formatVnd } from "@/lib/money";
import { formatMonth, isMonth, monthOf, shiftMonth } from "@/lib/rent";
import { defaultCloseMonth, getCloseSheet, listUtilityBills } from "@/server/invoices";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Chốt tháng" };

export default async function CloseMonthPage({ searchParams }: { searchParams: Promise<{ thang?: string }> }) {
  const actor = await requirePage("operate");
  const { thang } = await searchParams;
  const now = monthOf(today());
  const month = isMonth(thang) && thang <= shiftMonth(now, 1) && thang >= shiftMonth(now, -12) ? thang : defaultCloseMonth();
  const [sheet, bills] = await Promise.all([getCloseSheet(actor, month), listUtilityBills(actor)]);
  const open = sheet.rows.flatMap((r) => (r.invoice ? [] : [r]));
  const done = sheet.rows.flatMap((r) => (r.invoice ? [{ ...r, invoice: r.invoice }] : []));
  const { average, prices } = sheet;
  return (
    <>
      <PageHeader title="Chốt điện nước và lập phiếu">Phiếu gồm tiền phòng của tháng đang chọn và điện nước đã dùng từ lần ghi trước. Chỉ khách dài hạn đang ở mới có trong danh sách.</PageHeader>
      <MonthNav month={month} href="/thu-tien/chot?thang=" />
      {sheet.missingPrice && <p className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">Chưa có giá điện hoặc giá nước nên chưa lập phiếu được. Quản lý nhập ở trang Cấu hình.</p>}
      {average && prices.electric !== null && prices.electric > average.price && (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Giá điện đang thu ({formatVnd(prices.electric)}) cao hơn giá bình quân trên hóa đơn điện tháng {formatMonth(average.month)} ({formatVnd(average.price)}). Hãy xem lại quy định về giá điện cho người thuê nhà.
        </p>
      )}
      {open.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{done.length ? "Tất cả phòng dài hạn đã có phiếu tháng này." : "Không có khách dài hạn nào đang ở trong tháng này."}</p>}
      {open.length > 0 && (
        <ActionForm key={month} action={closeMonthAction} confirmText={`Lập phiếu tháng ${formatMonth(month)} cho các phòng đã chọn?`} className="space-y-4">
          <input type="hidden" name="month" value={month} />
          <div className="grid max-w-md grid-cols-2 gap-x-4">
            <TextField name="readDate" label="Ngày ghi chỉ số" type="date" max={today()} defaultValue={sheet.defaults.readDate} required />
            <TextField name="dueDate" label="Hạn trả tiền" type="date" defaultValue={sheet.defaults.dueDate} required />
          </div>
          {open.map((r) => (
            <CloseRow key={r.bookingId} row={r} prices={prices} />
          ))}
          <SubmitButton disabled={sheet.missingPrice}>Lập phiếu</SubmitButton>
        </ActionForm>
      )}
      {done.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 font-semibold">Đã có phiếu</h2>
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {done.map((r) => (
              <li key={r.bookingId}>
                <Link href={`/thu-tien/phieu/${r.invoice.id}`} className="flex justify-between gap-3 p-3 hover:bg-muted/50">
                  <span className="min-w-0 truncate">
                    <strong>{r.roomNumber}</strong> · {r.guestName} · {r.invoice.number}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{formatVnd(r.invoice.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-6">
        <Section title="Hóa đơn điện nước của cả tòa" description="Nhập từ hóa đơn điện lực và cấp nước để app so với giá đang thu của khách. Số này không tự ghi vào chi phí.">
          <ActionForm action={utilityBillAction} resetOnSuccess className="space-y-2">
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-4">
              <TextField name="month" label="Tháng" type="month" defaultValue={shiftMonth(now, -1)} required />
              <SelectField name="type" label="Loại" defaultValue="ELECTRIC">
                <option value="ELECTRIC">Điện</option>
                <option value="WATER">Nước</option>
              </SelectField>
              <TextField name="totalUsage" label="Tổng kWh hoặc m³" inputMode="decimal" autoComplete="off" required />
              <MoneyField name="totalAmount" label="Tổng tiền (₫)" required />
            </div>
            <SubmitButton variant="outline">Lưu hóa đơn</SubmitButton>
          </ActionForm>
          {bills.length > 0 && (
            <ul className="mt-4 divide-y border-t text-sm">
              {bills.map((b) => (
                <li key={b.id} className="flex flex-wrap justify-between gap-x-4 py-2">
                  <span>
                    {b.type === "ELECTRIC" ? "Điện" : "Nước"} {String(b.month).padStart(2, "0")}/{b.year}: {formatVnd(b.totalAmount)}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    Bình quân {formatVnd(b.average)}/{b.type === "ELECTRIC" ? "kWh" : "m³"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { applyElectricPriceAction, closeMonthAction, utilityBillAction } from "@/app/money-actions";
import { ActionForm, CheckField, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { CloseRow } from "@/components/close-row";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { Warn } from "@/components/warn";
import { today } from "@/lib/dates";
import { isOverPrice } from "@/lib/electric";
import { formatReading, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { formatMonth, isMonth, monthOf, shiftMonth } from "@/lib/rent";
import { billsWithCheck } from "@/server/electricity";
import { defaultCloseMonth, getCloseSheet } from "@/server/invoices";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Chốt tháng" };

export default async function CloseMonthPage({ searchParams }: { searchParams: Promise<{ thang?: string }> }) {
  const actor = await requirePage("operate");
  const { thang } = await searchParams;
  const now = monthOf(today());
  const month = isMonth(thang) && thang <= shiftMonth(now, 1) && thang >= shiftMonth(now, -12) ? thang : defaultCloseMonth();
  const [sheet, bills] = await Promise.all([getCloseSheet(actor, month), billsWithCheck(actor)]);
  const open = sheet.rows.flatMap((r) => (r.invoice ? [] : [r]));
  const done = sheet.rows.flatMap((r) => (r.invoice ? [{ ...r, invoice: r.invoice }] : []));
  const { average, prices } = sheet;
  const over = isOverPrice(prices.electric, average);
  return (
    <>
      <PageHeader title="Chốt điện nước và lập phiếu">Phiếu gồm tiền phòng của tháng đang chọn và điện nước đã dùng từ lần ghi trước. Chỉ khách dài hạn đang ở mới có trong danh sách.</PageHeader>
      <MonthNav month={month} href="/thu-tien/chot?thang=" />
      {sheet.missingPrice && <p className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">Chưa có giá điện hoặc giá nước nên chưa lập phiếu được. Quản lý nhập ở trang Cấu hình.</p>}
      <ElectricPrice price={prices.electric} average={average} now={now} canSet={can(actor, "settings")} />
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
          {over && <CheckField name="acceptOverPrice" label="Vẫn lập phiếu dù giá điện cao hơn hóa đơn điện lực" />}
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
        <Section title="Hóa đơn điện nước của cả tòa" description="Nhập từ hóa đơn điện lực và cấp nước để app so với tiền đã tính cho khách thuê tháng. Nhập tổng tiền đã gồm thuế. Số này không tự ghi vào chi phí.">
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
                <li key={b.id} className="py-2">
                  <div className="flex flex-wrap justify-between gap-x-4">
                    <span>
                      {b.type === "ELECTRIC" ? "Điện" : "Nước"} {String(b.month).padStart(2, "0")}/{b.year}: {formatVnd(b.totalAmount)}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      Bình quân {formatVnd(b.average)}/{b.type === "ELECTRIC" ? "kWh" : "m³"}
                    </span>
                  </div>
                  {b.check && <BillCheck check={b.check} />}
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

type Average = Awaited<ReturnType<typeof getCloseSheet>>["average"];

/** So giá điện đang thu với hóa đơn điện lực gần nhất và gợi ý giá đúng. */
function ElectricPrice({ price, average, now, canSet }: { price: number | null; average: Average; now: string; canSet: boolean }) {
  if (!average) return <p className="mb-4 text-sm text-muted-foreground">Chưa nhập hóa đơn điện của tòa nhà nên app chưa so được giá điện. Nhập ở cuối trang này.</p>;
  const over = isOverPrice(price, average);
  // Hóa đơn tháng này và tháng trước có thể chưa về, cũ hơn nữa thì là quên nhập.
  const stale = average.month < shiftMonth(now, -2);
  const source = `hóa đơn điện tháng ${formatMonth(average.month)}`;
  const apply = canSet && (over || price === null) && (
    <ActionForm action={applyElectricPriceAction} confirmText={`Đổi giá điện thành ${formatVnd(average.price)}/kWh cho các phiếu lập từ bây giờ?`} className="mt-2">
      <input type="hidden" name="price" value={average.price} />
      <SubmitButton variant="outline" size="sm">
        Dùng giá {formatVnd(average.price)}/kWh
      </SubmitButton>
    </ActionForm>
  );
  return (
    <>
      {over ? (
        <Warn>
          <p>
            Giá điện đang thu <strong>{formatVnd(price!)}/kWh</strong>, cao hơn giá bình quân trên {source} là <strong>{formatVnd(average.price)}/kWh</strong>. Thu cao hơn hóa đơn điện có thể bị phạt và phải trả lại phần thu dư.
          </p>
          {apply || <p className="mt-1">Nhờ quản lý hạ giá trước khi lập phiếu.</p>}
        </Warn>
      ) : (
        <div className="mb-4 text-sm text-muted-foreground">
          {price === null ? (
            <>
              Theo {source}, giá điện nên thu tối đa {formatVnd(average.price)}/kWh.
              {apply}
            </>
          ) : (
            <>
              Giá điện đang thu {formatVnd(price)}/kWh, không cao hơn {source} ({formatVnd(average.price)}/kWh).
            </>
          )}
        </div>
      )}
      {stale && <Warn>Hóa đơn điện gần nhất là tháng {formatMonth(average.month)}. Hãy nhập hóa đơn mới để so cho đúng giá hiện nay.</Warn>}
    </>
  );
}

function BillCheck({ check }: { check: NonNullable<Awaited<ReturnType<typeof billsWithCheck>>[number]["check"]> }) {
  const facts = `Đã tính cho khách thuê tháng ${formatVnd(check.amount)} (${formatReading(check.usage)} kWh), được thu tối đa ${formatVnd(check.allowed)}`;
  if (!check.over && !check.tooMuchUsage) return <p className="text-xs text-muted-foreground">{facts}.</p>;
  return (
    <p className="mt-0.5 text-sm font-medium text-red-700">
      {facts}.{check.over > 0 && ` Đang thu dư ${formatVnd(check.over)}: mở phiếu của khách để sửa giảm tiền điện, rồi hoàn lại nếu khách đã trả.`}
      {check.tooMuchUsage && " Số kWh của khách nhiều hơn cả hóa đơn: kiểm tra lại chỉ số đồng hồ."}
    </p>
  );
}

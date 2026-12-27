import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelRenewalAction, createRenewalAction, saveSignedAddendumAction } from "@/app/stay-actions";
import { ActionForm, CheckField, FileField, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { Badge } from "@/components/ui/badge";
import { Warn } from "@/components/warn";
import { addDays, daysBetween, formatDateTime, formatDay, today } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { formatAmount, formatVnd } from "@/lib/money";
import { formatMonth } from "@/lib/rent";
import { getRenewals } from "@/server/renewals";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Gia hạn hợp đồng" };

type Data = NonNullable<Awaited<ReturnType<typeof getRenewals>>>;
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

export default async function RenewPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const id = Number((await params).id);
  const b = await getRenewals(actor, id).catch((e: unknown) => {
    if (e instanceof AppError) return e.message;
    throw e;
  });
  if (!b) notFound();
  const back = (
    <p className="mb-3 text-sm">
      <Link href={`/dat-phong/${id}`} className="text-primary underline-offset-4 hover:underline">
        Về trang booking
      </Link>
    </p>
  );
  if (typeof b === "string")
    return (
      <>
        {back}
        <PageHeader title="Gia hạn hợp đồng">{b}</PageHeader>
      </>
    );
  const left = daysBetween(today(), b.checkOutDate);
  return (
    <>
      {back}
      <PageHeader title="Gia hạn hợp đồng">
        {b.guest.fullName}, phòng {b.roomNumber}. Thuê từ {formatDay(b.checkInDate)} đến {formatDay(b.checkOutDate)}
        {b.open && (left > 0 ? `, còn ${left} ngày` : left === 0 ? ", hết hạn hôm nay" : `, đã quá ${-left} ngày`)}.
      </PageHeader>
      <div className="space-y-5">
        {b.open && <RenewForm b={b} />}
        <Section title={`Phụ lục đã lập (${b.renewals.length})`}>
          {b.renewals.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có phụ lục nào.</p>
          ) : (
            <ul className="divide-y">
              {b.renewals.map((r) => (
                <Renewal key={r.id} b={b} r={r} />
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

function RenewForm({ b }: { b: Data }) {
  const permit = b.guest.residencePermitExpiry;
  const foreign = b.guest.nationality !== "VN";
  return (
    <Section title="Lập phụ lục mới" description="App đổi luôn ngày trả của booking, giữ phòng cho khách, rồi mở phụ lục Việt – Anh để in ký. Khách đổi ý thì hủy phụ lục, booking trở về như cũ.">
      {foreign && (
        <p className="mb-3 text-sm">
          {permit ? `Hạn tạm trú của khách: ${formatDay(permit)}.` : "Chưa ghi hạn tạm trú của khách."} Hãy kiểm tra khách được ở đến hết ngày trả mới.
        </p>
      )}
      <ActionForm key={b.version} action={createRenewalAction} className="space-y-2">
        <input type="hidden" name="id" value={b.id} />
        <input type="hidden" name="version" value={b.version} />
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <TextField name="checkOutDate" label="Ngày trả mới" type="date" min={addDays(b.checkOutDate, 1)} defaultValue={b.defaults.checkOutDate} required />
          <TextField name="signDate" label="Ngày ký phụ lục" type="date" defaultValue={today()} required />
          <MoneyField name="monthlyPrice" label="Tiền phòng mỗi tháng (₫)" hint={`Đang là ${formatVnd(b.monthlyPrice)}. Giữ nguyên nếu không đổi giá.`} defaultValue={formatAmount(b.monthlyPrice)} required />
          <SelectField name="priceFrom" label="Nếu đổi giá, tính từ" hint="Tháng đã lập phiếu thì giữ giá cũ." defaultValue={b.defaults.priceFrom}>
            {b.priceMonths.map((m) => (
              <option key={m} value={m}>
                Tháng {formatMonth(m)}
              </option>
            ))}
          </SelectField>
          <MoneyField name="depositRequired" label="Tiền cọc (₫)" hint="Tăng cọc thì thu phần thêm ở mục Thu tiền của booking." defaultValue={formatAmount(b.depositRequired)} required />
        </div>
        <CheckField name="acceptLowDeposit" label="Đồng ý nếu mức cọc mới vẫn thấp hơn 1 tháng" />
        <SubmitButton>Lập phụ lục và gia hạn</SubmitButton>
      </ActionForm>
    </Section>
  );
}

function Renewal({ b, r }: { b: Data; r: Data["renewals"][number] }) {
  const href = `/dat-phong/${b.id}/gia-han/${r.number}`;
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={href} className={linkClass}>
          Phụ lục số {r.number}
        </Link>
        {r.cancelledAt ? <Badge variant="outline">Đã hủy</Badge> : r.hasSigned ? <Badge variant="secondary">Có bản đã ký</Badge> : <Badge variant="outline">Chưa có bản đã ký</Badge>}
      </div>
      <p className="text-sm">
        Ký ngày {formatDay(r.signDate)}. Ngày trả {formatDay(r.oldCheckOut)} → {formatDay(r.newCheckOut)}.
        {r.newPrice !== r.oldPrice && ` Tiền phòng ${formatVnd(r.oldPrice)} → ${formatVnd(r.newPrice)} từ tháng ${formatMonth(r.priceFrom)}.`}
        {r.newDeposit !== r.oldDeposit && ` Tiền cọc ${formatVnd(r.oldDeposit)} → ${formatVnd(r.newDeposit)}.`}
      </p>
      <p className="text-xs text-muted-foreground">
        Lập lúc {formatDateTime(r.createdAt)}, bởi {r.createdBy}
        {r.cancelledAt && `. Hủy lúc ${formatDateTime(r.cancelledAt)}`}
      </p>
      {!r.cancelledAt && (
        <details>
          <summary className="cursor-pointer py-1 text-sm font-medium text-primary underline-offset-4 hover:underline">Bản đã ký{r.canCancel && " và hủy phụ lục"}</summary>
          <div className="space-y-4 pt-2">
            {r.hasSigned && (
              <a href={`/api/hop-dong/${b.id}/phu-luc/${r.number}?ban=da-ky`} className={`text-sm ${linkClass}`}>
                Tải bản đã ký
              </a>
            )}
            <ActionForm action={saveSignedAddendumAction} resetOnSuccess className="space-y-2">
              <input type="hidden" name="renewalId" value={r.id} />
              <FileField name="signed" label={r.hasSigned ? "Thay bằng file khác (PDF)" : "Phụ lục đã ký (PDF)"} accept="application/pdf" required />
              <SubmitButton variant="outline">Tải lên</SubmitButton>
            </ActionForm>
            {r.canCancel && (
              <>
                {r.hasSigned && <Warn>Phụ lục này đã có bản ký. Chỉ hủy khi hai bên cùng đồng ý.</Warn>}
                <ActionForm action={cancelRenewalAction} confirmText={`Hủy phụ lục số ${r.number}? Ngày trả về lại ${formatDay(r.oldCheckOut)}, giá và cọc về như cũ.`}>
                  <input type="hidden" name="id" value={b.id} />
                  <input type="hidden" name="version" value={b.version} />
                  <input type="hidden" name="renewalId" value={r.id} />
                  <SubmitButton variant="outline">Hủy phụ lục</SubmitButton>
                </ActionForm>
              </>
            )}
          </div>
        </details>
      )}
    </li>
  );
}

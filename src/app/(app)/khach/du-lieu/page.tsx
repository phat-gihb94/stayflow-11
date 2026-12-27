import type { Metadata } from "next";
import Link from "next/link";
import { acknowledgeRequestAction, addDataRequestAction, extendRequestAction, finishRequestAction } from "@/app/ops-actions";
import { ActionForm, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/print-button";
import { Section } from "@/components/section";
import { GuestTabs } from "@/components/section-tabs";
import { Badge } from "@/components/ui/badge";
import { DATA_REQUEST_KIND, REQUEST_DAYS } from "@/lib/data-request";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { getPrivacyNotice, listDataRequests } from "@/server/data-requests";
import { getGuest } from "@/server/guests";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Yêu cầu dữ liệu" };

type Row = Awaited<ReturnType<typeof listDataRequests>>["open"][number];
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

export default async function DataRequestsPage({ searchParams }: { searchParams: Promise<{ khach?: string }> }) {
  const actor = await requirePage("operate");
  const { khach } = await searchParams;
  const [{ open, done }, notice, guest] = await Promise.all([listDataRequests(actor), getPrivacyNotice(actor), khach ? getGuest(actor, Number(khach)) : null]);
  return (
    <>
      <div className="space-y-5 print:hidden">
        <div>
          <PageHeader title="Khách">Ghi lại khi khách muốn xem, sửa hoặc xóa dữ liệu cá nhân. App nhắc hạn trả lời ở trang Tổng quan.</PageHeader>
          <GuestTabs active="du-lieu" />
        </div>
        <Section title={`Đang chờ (${open.length})`}>
          {open.length === 0 ? <p className="text-sm text-muted-foreground">Không có yêu cầu nào đang chờ.</p> : <ul className="divide-y">{open.map((r) => <OpenRequest key={r.id} r={r} />)}</ul>}
        </Section>
        <Section title="Ghi yêu cầu mới">
          <ActionForm key={guest?.id ?? 0} action={addDataRequestAction} resetOnSuccess className="space-y-2">
            {guest ? (
              <>
                <input type="hidden" name="guestId" value={guest.id} />
                <p className="text-sm">
                  Khách:{" "}
                  <Link href={`/khach/${guest.id}`} className={linkClass}>
                    {guest.fullName}
                  </Link>{" "}
                  <Link href="/khach/du-lieu" className="ml-2 text-muted-foreground underline underline-offset-4">
                    Người khác
                  </Link>
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Khách đã có hồ sơ thì nên mở hồ sơ rồi bấm vào dòng yêu cầu ở đó, để hai bên nối với nhau.</p>
            )}
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              {!guest && <TextField name="personName" label="Tên người yêu cầu" maxLength={100} autoComplete="off" required />}
              <TextField name="contact" label="Cách liên hệ" hint={guest ? "Để trống thì lấy từ hồ sơ khách." : "Điện thoại, email hoặc Zalo."} maxLength={100} autoComplete="off" />
              <SelectField name="kind" label="Khách muốn" defaultValue="" required>
                <option value="">Chọn yêu cầu</option>
                {Object.entries(DATA_REQUEST_KIND).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <TextField name="receivedDate" label="Ngày nhận yêu cầu" type="date" max={today()} defaultValue={today()} required />
            </div>
            <TextareaField name="note" label="Khách nói gì" rows={2} maxLength={1000} />
            <SubmitButton>Ghi vào sổ</SubmitButton>
          </ActionForm>
        </Section>
        {done.length > 0 && (
          <Section title="Đã xong">
            <ul className="divide-y text-sm">
              {done.map((r) => (
                <li key={r.id} className="py-2.5 first:pt-0">
                  <p>
                    <span className="font-medium">{r.personName}</span> · {DATA_REQUEST_KIND[r.kind]} · nhận {formatDay(r.receivedDate)}
                  </p>
                  <p className="whitespace-pre-line">{r.result}</p>
                  <p className="text-xs text-muted-foreground">
                    Xong lúc {formatDateTime(r.doneAt!)}, bởi {r.doneBy}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <Section title="Bản in để ở quầy" description="Khách thuê đã có thông báo này trên phiếu nhận phòng. Người đến thăm không có phiếu, nên hãy in một bản để chỗ ghi sổ. Sửa nội dung ở Cài đặt, mục Phiếu và email.">
          <PrintButton />
        </Section>
      </div>
      <Notice {...notice} />
    </>
  );
}

function OpenRequest({ r }: { r: Row }) {
  const ids = (
    <>
      <input type="hidden" name="id" value={r.id} />
      <input type="hidden" name="version" value={r.version} />
    </>
  );
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-medium">{r.personName}</p>
        <Badge variant={r.step.urgent ? "destructive" : "secondary"}>
          {r.ackedAt ? "Làm xong" : "Báo đã nhận"} {r.step.late ? `trễ ${-r.step.left} ngày` : r.step.left === 0 ? "hôm nay" : `trước ${formatDay(r.step.due)}`}
        </Badge>
      </div>
      <p className="mt-1 text-sm">
        {DATA_REQUEST_KIND[r.kind]} · nhận {formatDay(r.receivedDate)} · hạn làm xong {formatDay(r.finalDue)}
        {r.extended && " (đã gia hạn)"}
        {r.contact && ` · ${r.contact}`}
      </p>
      {r.note && <p className="mt-1 text-sm whitespace-pre-line text-muted-foreground">{r.note}</p>}
      {r.kind === "DELETE" && (
        <p className="mt-2 text-sm text-muted-foreground">
          Xóa được: ảnh giấy tờ, điện thoại, email, biển số xe, ghi chú. Nên giữ: tên, số giấy tờ, ngày ở, phiếu thu và hợp đồng, vì còn cần cho công an và thuế. Hãy nói rõ với khách phần nào được giữ lại.
        </p>
      )}
      {r.guestId && (
        <p className="mt-2 text-sm">
          <Link href={`/khach/${r.guestId}`} className={linkClass}>
            Mở hồ sơ để làm
          </Link>
          {r.kind === "DELETE" && (r.hasPhoto ? " · còn ảnh giấy tờ" : " · không còn ảnh giấy tờ")}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-start gap-2">
        {!r.ackedAt && (
          <ActionForm action={acknowledgeRequestAction}>
            {ids}
            <SubmitButton variant="outline" size="sm">
              Đã báo khách là đã nhận
            </SubmitButton>
          </ActionForm>
        )}
        {!r.extended && (
          <ActionForm action={extendRequestAction} confirmText={`Thêm ${REQUEST_DAYS[r.kind]} ngày? Chỉ gia hạn được một lần, và phải báo lý do cho khách.`}>
            {ids}
            <SubmitButton variant="outline" size="sm">
              Gia hạn
            </SubmitButton>
          </ActionForm>
        )}
      </div>
      <ActionForm action={finishRequestAction} className="mt-3 space-y-2">
        {ids}
        <TextField name="result" label="Đã làm gì cho khách" maxLength={1000} autoComplete="off" required />
        <SubmitButton size="sm">Đánh dấu xong</SubmitButton>
      </ActionForm>
    </li>
  );
}

function Notice({ property, block }: Awaited<ReturnType<typeof getPrivacyNotice>>) {
  return (
    <article className="mt-3 max-w-2xl rounded-xl border bg-white p-5 text-sm leading-relaxed text-neutral-900 sm:p-7 print:mt-0 print:max-w-none print:border-0 print:p-0 print:text-base">
      <p className="text-base font-semibold">{property.name}</p>
      <p className="text-xs text-neutral-600">{[property.address, property.phone].filter(Boolean).join(" · ")}</p>
      {(["vi", "en"] as const).map((l) => (
        <section key={l} lang={l} className="mt-5">
          <h2 className="text-lg font-semibold">{block.title[l]}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {block.items.map((x, i) => x[l] && <li key={i}>{x[l]}</li>)}
          </ul>
        </section>
      ))}
    </article>
  );
}

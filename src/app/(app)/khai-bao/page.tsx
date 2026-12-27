import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { markDeclaredAction, unmarkDeclaredAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton, TextField } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { PageHeader } from "@/components/page-header";
import { EXPORT_FORM, PortalExport } from "@/components/portal-export";
import { DeclareTabs } from "@/components/section-tabs";
import { Chips } from "@/components/tabs";
import { buttonVariants } from "@/components/ui/button";
import { formatDateTime } from "@/lib/dates";
import { REASON_CHOICES } from "@/lib/portal";
import { cn } from "@/lib/utils";
import { declarationFields, listDeclarations, pendingCounts } from "@/server/declarations";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Khai báo lưu trú" };

const RULE = {
  "nuoc-ngoai": "Khách nước ngoài phải được khai báo ngay khi đến.",
  "viet-nam": "Khách Việt Nam: thông báo trước 23 giờ ngày đến. Đến sau 23 giờ thì trước 8 giờ sáng hôm sau.",
};

export default async function DeclarationsPage({ searchParams }: { searchParams: Promise<{ loai?: string; xong?: string }> }) {
  const actor = await requirePage("operate");
  const { loai, xong } = await searchParams;
  const counts = await pendingCounts(actor);
  const kind = loai === "viet-nam" || (!loai && counts.foreign === 0 && counts.vietnamese > 0) ? "viet-nam" : "nuoc-ngoai";
  const done = xong === "1";
  const rows = await listDeclarations(actor, kind, done);
  const query = `loai=${kind}${done ? "&xong=1" : ""}`;
  return (
    <>
      <PageHeader title="Khai báo & tạm trú">{RULE[kind]} App không tự gửi lên cổng của công an: hãy tải file ở đây rồi đưa lên cổng, hoặc chép từng ô.</PageHeader>
      <DeclareTabs actor={actor} active="khai-bao" />
      <Chips
        items={[
          { href: "/khai-bao?loai=nuoc-ngoai", label: "Khách nước ngoài", active: kind === "nuoc-ngoai", count: counts.foreign },
          { href: "/khai-bao?loai=viet-nam", label: "Khách Việt Nam", active: kind === "viet-nam", count: counts.vietnamese },
        ]}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/khai-bao?loai=${kind}${done ? "" : "&xong=1"}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {done ? "Xem khách chưa khai báo" : "Xem khách đã khai báo"}
        </Link>
        {rows.length > 0 && (
          <>
            <a href={`/api/khai-bao?${query}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Excel đối chiếu
            </a>
            <a href={`/api/khai-bao?${query}&dang=csv`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              CSV đối chiếu
            </a>
          </>
        )}
      </div>
      {!done && rows.length > 0 && <PortalExport kind={kind} />}
      {rows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{done ? "Chưa có khách nào được khai báo." : "Không còn khách nào cần khai báo."}</p>}
      <div className="space-y-4">
        {rows.map((d) => (
          <article key={d.id} className={cn("rounded-xl border bg-card p-4", d.late && "border-red-300")}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="font-semibold">
                {done ? (
                  d.guest.fullName
                ) : (
                  <label className={cn("flex min-h-8 items-center gap-2.5", d.missing.length > 0 && "text-muted-foreground")}>
                    <input type="checkbox" name="id" value={d.id} form={EXPORT_FORM} defaultChecked={d.missing.length === 0} disabled={d.missing.length > 0} aria-label={`Chọn ${d.guest.fullName}`} className="size-5 shrink-0 accent-primary" />
                    {d.guest.fullName}
                  </label>
                )}
              </h2>
              <Link href={`/dat-phong/${d.booking.id}`} className="text-sm text-primary underline-offset-4 hover:underline">
                {d.booking.room.roomNumber} · {d.booking.code}
              </Link>
            </div>
            {d.declaredAt ? (
              <p className="mt-1 text-sm text-muted-foreground">
                Đã khai báo {formatDateTime(d.declaredAt)}
                {d.declaredBy && ` bởi ${d.declaredBy}`}
                {d.declarationRef && ` · Mã ${d.declarationRef}`}
              </p>
            ) : (
              <p className={cn("mt-1 flex items-center gap-1.5 text-sm", d.late ? "font-semibold text-red-800" : "text-muted-foreground")}>
                {d.late && <TriangleAlert className="size-4 shrink-0" aria-hidden />}
                {kind === "nuoc-ngoai" ? `Cần khai báo ngay, khách đến lúc ${formatDateTime(d.arrivedAt)}` : `${d.late ? "Đã quá hạn" : "Hạn"} ${formatDateTime(d.deadline)}`}
              </p>
            )}
            {d.missing.length > 0 && !d.declaredAt && (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
                Chưa đưa vào file được. Cần bổ sung {d.missing.join(", ")}.{" "}
                <Link href={`/khach/${d.guestId}`} className="font-semibold underline underline-offset-4">
                  Bổ sung
                </Link>
              </p>
            )}
            {!done && kind === "viet-nam" && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <label className="flex items-center gap-2">
                  Lý do cư trú
                  <select name={`ly-do-${d.id}`} form={EXPORT_FORM} defaultValue={d.booking.type === "SHORT_TERM" ? REASON_CHOICES[0] : ""} className="h-10 rounded-lg border bg-background px-2 text-base focus:border-primary focus:ring-3 focus:ring-primary/40 focus:outline-none sm:text-sm">
                    <option value="">Chọn lý do</option>
                    {REASON_CHOICES.map((r) => (
                      <option key={r} value={r}>
                        {r.slice(r.indexOf("- ") + 2)}
                      </option>
                    ))}
                  </select>
                </label>
                {d.nights > 30 && <span className="text-amber-900">Khách ở trên 30 ngày. Hãy hỏi công an phường, vì mỗi lần thông báo lưu trú có thể chỉ được tối đa 30 ngày.</span>}
              </div>
            )}
            <dl className="mt-3 grid gap-x-6 sm:grid-cols-2">
              {declarationFields(d).map(([label, value]) => (
                <div key={label} className="flex min-h-10 items-center gap-2 border-b">
                  <dt className="w-28 shrink-0 text-xs text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 flex-1 text-sm break-words select-all">{value || <span className="text-muted-foreground select-none">Chưa có</span>}</dd>
                  {value && <CopyButton label={label} value={value} />}
                </div>
              ))}
            </dl>
            {d.declaredAt ? (
              <ActionForm action={unmarkDeclaredAction} confirmText={`Bỏ đánh dấu đã khai báo của ${d.guest.fullName}?`} className="mt-3">
                <input type="hidden" name="id" value={d.id} />
                <SubmitButton variant="outline" size="sm">
                  Bỏ đánh dấu
                </SubmitButton>
              </ActionForm>
            ) : (
              <ActionForm action={markDeclaredAction} className="mt-3 flex flex-wrap items-end gap-3">
                <input type="hidden" name="id" value={d.id} />
                <TextField name="declarationRef" label="Mã xác nhận, nếu có" maxLength={100} autoComplete="off" className="w-full max-w-60" />
                <SubmitButton className="mb-5.5">Đã khai báo xong</SubmitButton>
              </ActionForm>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

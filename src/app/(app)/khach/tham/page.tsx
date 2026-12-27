import type { Metadata } from "next";
import Link from "next/link";
import { deleteVisitorPhotosAction } from "@/app/ops-actions";
import { SelectField } from "@/components/action-form";
import { ExpiredPhotos } from "@/components/expired-photos";
import { PageHeader } from "@/components/page-header";
import { SearchBox } from "@/components/search-box";
import { Section } from "@/components/section";
import { GuestTabs } from "@/components/section-tabs";
import { buttonVariants } from "@/components/ui/button";
import { VisitorForm } from "@/components/visitor-form";
import { VisitorRow } from "@/components/visitors";
import { formatDateTime } from "@/lib/dates";
import { getOverview } from "@/server/overview";
import { requirePage } from "@/server/session";
import { KEEP_MONTHS, knownVisitors, listVisitors, visitorsWithExpiredPhotos } from "@/server/visitors";

export const metadata: Metadata = { title: "Người đến thăm" };

export default async function VisitorsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const actor = await requirePage("operate");
  const { q = "" } = await searchParams;
  const [visitors, { rooms }, known, expired] = await Promise.all([listVisitors(actor, q), getOverview(actor), knownVisitors(actor), visitorsWithExpiredPhotos(actor)]);
  const stays = rooms.flatMap((r) => (r.stay ? [{ ...r.stay, roomNumber: r.roomNumber }] : []));
  return (
    <>
      <PageHeader title="Khách">Ghi người vào phòng của khách. App giữ sổ này, không tự xóa; quy định yêu cầu giữ ít nhất {KEEP_MONTHS} tháng.</PageHeader>
      <GuestTabs active="tham" />
      {!q && <ExpiredPhotos action={deleteVisitorPhotosAction} people={expired.map((v) => ({ id: v.id, plainName: v.fullName, name: `${v.fullName}, đến ${formatDateTime(v.arrivedAt)}` }))} />}
      <Section title="Ghi người mới đến">
        {stays.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có khách nào đang ở.</p>
        ) : (
          <VisitorForm known={known}>
            <SelectField name="bookingId" label="Thăm phòng" defaultValue="" required className="sm:col-span-2">
              <option value="">Chọn phòng</option>
              {stays.map((s) => (
                <option key={s.bookingId} value={s.bookingId}>
                  {s.roomNumber} · {s.guestName}
                </option>
              ))}
            </SelectField>
          </VisitorForm>
        )}
      </Section>
      <div className="mt-6">
        <SearchBox action="/khach/tham" q={q} placeholder="Tên, số giấy tờ hoặc phòng" />
        {visitors.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Chưa có ai trong sổ.</p>
        ) : (
          <>
            <a href="/api/khach-tham" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Xuất Excel
            </a>
            <ul className="mt-3 divide-y rounded-xl border bg-card">
              {visitors.map((v) => (
                <VisitorRow
                  key={v.id}
                  v={v}
                  place={
                    <Link href={`/dat-phong/${v.bookingId}`} className="underline-offset-4 hover:underline">
                      {v.roomNumber}, thăm {v.booking.primaryGuest.fullName}
                    </Link>
                  }
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

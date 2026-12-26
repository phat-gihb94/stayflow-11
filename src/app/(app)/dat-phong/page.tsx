import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SearchBox } from "@/components/search-box";
import { StatusBadge } from "@/components/status-badge";
import { Tabs } from "@/components/tabs";
import { buttonVariants } from "@/components/ui/button";
import { countryName } from "@/lib/countries";
import { formatDay } from "@/lib/dates";
import { BOOKING_TYPE } from "@/lib/labels";
import { can } from "@/lib/permissions";
import { listBookings, type BookingFilter } from "@/server/bookings";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Đặt phòng" };

const FILTERS: [BookingFilter, string][] = [
  ["dang-o", "Đang ở"],
  ["sap-den", "Sắp đến"],
  ["da-xong", "Đã xong"],
  ["tat-ca", "Tất cả"],
];

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ loc?: string; q?: string }> }) {
  const actor = await requirePage("view");
  const { loc, q = "" } = await searchParams;
  const filter = FILTERS.find(([k]) => k === loc)?.[0] ?? (q ? "tat-ca" : "dang-o");
  const rows = await listBookings(actor, filter, q);
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <PageHeader title="Đặt phòng" />
        {can(actor, "operate") && (
          <Link href="/dat-phong/moi" className={buttonVariants()}>
            Tạo booking
          </Link>
        )}
      </div>
      <SearchBox action="/dat-phong" q={q} placeholder="Tên khách, mã booking, số phòng" hidden={{ loc: "tat-ca" }} />
      <Tabs items={FILTERS.map(([k, label]) => ({ href: `/dat-phong?loc=${k}${q && `&q=${encodeURIComponent(q)}`}`, label, active: k === filter }))} />
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Không có booking nào.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((b) => (
            <li key={b.id}>
              <Link href={`/dat-phong/${b.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                <span className="w-14 shrink-0 font-semibold">{b.room.roomNumber}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b.primaryGuest.fullName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDay(b.checkInDate)} đến {formatDay(b.checkOutDate)}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {BOOKING_TYPE[b.type]} · {countryName(b.primaryGuest.nationality)} · {b.code}
                  </span>
                </span>
                <StatusBadge status={b.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

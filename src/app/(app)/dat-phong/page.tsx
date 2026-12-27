import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SearchBox } from "@/components/search-box";
import { StatusBadge } from "@/components/status-badge";
import { Chips, Tabs } from "@/components/tabs";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { countryName } from "@/lib/countries";
import { daysBetween, formatDay, today } from "@/lib/dates";
import { BOOKING_SOURCE, BOOKING_STATUS, BOOKING_TYPE } from "@/lib/labels";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { countWaiting, listBookings, type BookingFilter } from "@/server/bookings";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Đặt phòng" };

type Row = Awaited<ReturnType<typeof listBookings>>[number];
const FILTERS: [BookingFilter, string][] = [
  ["nhan-phong", "Nhận phòng"],
  ["sap-den", "Sắp đến"],
  ["dang-o", "Đang ở"],
  ["lich-su", "Lịch sử"],
];
const RESULTS = [
  ["da-tra", "CHECKED_OUT"],
  ["da-huy", "CANCELLED"],
  ["khong-den", "NO_SHOW"],
] as const;
const EMPTY: Record<BookingFilter, string> = {
  "nhan-phong": "Hôm nay không có khách nào chờ nhận phòng.",
  "sap-den": "Chưa có khách nào đặt từ ngày mai.",
  "dang-o": "Chưa có khách nào đang ở.",
  "lich-su": "Chưa có lượt đặt phòng nào.",
  "tat-ca": "Không tìm thấy booking nào.",
};

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ loc?: string; q?: string; kq?: string }> }) {
  const actor = await requirePage("view");
  const { loc, q = "", kq } = await searchParams;
  const operate = can(actor, "operate");
  const waiting = await countWaiting(actor);
  // "da-xong" là tên cũ của tab Lịch sử.
  const asked = FILTERS.find(([k]) => k === (loc === "da-xong" ? "lich-su" : loc))?.[0];
  const filter: BookingFilter = q ? "tat-ca" : (asked ?? (waiting > 0 ? "nhan-phong" : "dang-o"));
  const result = RESULTS.find(([k]) => k === kq);
  const rows = await listBookings(actor, filter, q, result?.[1]);
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <PageHeader title="Đặt phòng" />
        {operate && (
          <Link href="/dat-phong/moi" className={buttonVariants()}>
            Tạo booking
          </Link>
        )}
      </div>
      <SearchBox action="/dat-phong" q={q} placeholder={operate ? "Tên khách, mã booking, mã OTA, số phòng" : "Tên khách, mã booking, số phòng"} />
      <Tabs
        items={[
          ...FILTERS.map(([k, label]) => ({ href: `/dat-phong?loc=${k}`, label, active: k === filter, count: k === "nhan-phong" ? waiting : undefined })),
          ...(q ? [{ href: `/dat-phong?q=${encodeURIComponent(q)}`, label: `Kết quả tìm (${rows.length})`, active: true }] : []),
        ]}
      />
      {filter === "lich-su" && (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            Các lượt đặt phòng đã kết thúc, gồm cả đã hủy và không đến.
            {operate && (
              <>
                {" "}
                Muốn xem ai từng ở phòng nào, bao nhiêu đêm, hãy mở{" "}
                <Link href="/khach/lich-su" className="font-medium text-primary underline underline-offset-4">
                  Lịch sử khách
                </Link>
                .
              </>
            )}
          </p>
          <Chips
            label="Lọc lịch sử"
            items={[{ href: "/dat-phong?loc=lich-su", label: "Tất cả", active: !result }, ...RESULTS.map(([k, status]) => ({ href: `/dat-phong?loc=lich-su&kq=${k}`, label: BOOKING_STATUS[status], active: k === kq }))]}
          />
        </>
      )}
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{EMPTY[filter]}</p>
      ) : filter === "nhan-phong" ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((b) => (
            <Waiting key={b.id} b={b} operate={operate} />
          ))}
        </ul>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.map((b) => (
            <li key={b.id} className="flex items-center gap-3 pr-3 hover:bg-muted/50">
              <Link href={`/dat-phong/${b.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-3 pr-0">
                <span className="w-14 shrink-0 font-semibold">{b.room.roomNumber}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b.primaryGuest.fullName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDay(b.checkInDate)} đến {formatDay(b.checkOutDate)}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {BOOKING_SOURCE[b.source]} · {BOOKING_TYPE[b.type]} · {countryName(b.primaryGuest.nationality)} · {b.code}
                  </span>
                </span>
              </Link>
              {filter === "sap-den" && operate ? (
                <Link href={`/dat-phong/${b.id}/nhan-phong`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Khách đến sớm
                </Link>
              ) : (
                <StatusBadge status={b.status} />
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Waiting({ b, operate }: { b: Row; operate: boolean }) {
  const late = daysBetween(b.checkInDate, today());
  return (
    <li className={cn("rounded-xl border bg-card p-4", late > 0 && "border-red-300")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xl font-semibold">{b.room.roomNumber}</p>
          <Link href={`/dat-phong/${b.id}`} className="block truncate font-medium text-primary underline-offset-4 hover:underline">
            {b.primaryGuest.fullName}
          </Link>
        </div>
        <Badge variant={b.room.cleanStatus === "DIRTY" ? "destructive" : "secondary"}>{b.room.cleanStatus === "DIRTY" ? "Phòng chưa dọn" : "Phòng đã dọn"}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {daysBetween(b.checkInDate, b.checkOutDate)} đêm, trả {formatDay(b.checkOutDate)} · {BOOKING_TYPE[b.type]} · {b.people} người
      </p>
      <p className="text-sm text-muted-foreground">
        {countryName(b.primaryGuest.nationality)} · {BOOKING_SOURCE[b.source]} · {b.code}
      </p>
      {late > 0 && (
        <p className="mt-1 text-sm font-semibold text-red-800">
          Khách trễ {late} ngày, hẹn {formatDay(b.checkInDate)}
        </p>
      )}
      {operate && (
        <Link href={`/dat-phong/${b.id}/nhan-phong`} className={buttonVariants({ className: "mt-3 h-11 w-full text-base" })}>
          Bắt đầu nhận phòng
        </Link>
      )}
    </li>
  );
}

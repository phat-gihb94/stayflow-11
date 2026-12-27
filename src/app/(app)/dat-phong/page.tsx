import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SearchBox } from "@/components/search-box";
import { StatusBadge } from "@/components/status-badge";
import { Chips, Tabs } from "@/components/tabs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { bookingQuery, RESULTS, type BookingFilter } from "@/lib/booking-query";
import { countryName } from "@/lib/countries";
import { daysBetween, formatDay, today } from "@/lib/dates";
import { BOOKING_SOURCE, BOOKING_STATUS, BOOKING_TYPE } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { stayLength, stayProgress } from "@/lib/stays";
import { cn } from "@/lib/utils";
import { countWaiting, listBookings } from "@/server/bookings";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Đặt phòng" };

type Row = Awaited<ReturnType<typeof listBookings>>["rows"][number];
const FILTERS: [BookingFilter, string][] = [
  ["nhan-phong", "Nhận phòng"],
  ["sap-den", "Sắp đến"],
  ["dang-o", "Đang ở"],
  ["lich-su", "Lịch sử"],
];
const EMPTY: Record<BookingFilter, string> = {
  "nhan-phong": "Hôm nay không có khách nào chờ nhận phòng.",
  "sap-den": "Chưa có khách nào đặt từ ngày mai.",
  "dang-o": "Chưa có khách nào đang ở.",
  "lich-su": "Chưa có lượt đặt phòng nào.",
  "tat-ca": "Không tìm thấy booking nào.",
};

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ loc?: string; q?: string; kq?: string; tu?: string; den?: string }> }) {
  const actor = await requirePage("view");
  const query = bookingQuery(await searchParams);
  const { q, from, to } = query;
  const operate = can(actor, "operate");
  const waiting = await countWaiting(actor);
  const filter: BookingFilter = query.filter ?? (waiting > 0 ? "nhan-phong" : "dang-o");
  const kq = RESULTS.find(([, status]) => status === query.result)?.[0];
  const { rows, found } = await listBookings(actor, { ...query, filter });
  // Đổi tab hoặc bộ lọc thì vẫn giữ khoảng ngày đang chọn.
  const href = (p: { loc?: string; q?: string; kq?: string }, path = "/dat-phong") => `${path}?${new URLSearchParams(Object.entries({ ...p, tu: from, den: to }).filter((e): e is [string, string] => !!e[1]))}`;
  return (
    <div data-wide>
      <div className="flex items-start justify-between gap-3">
        <PageHeader title="Đặt phòng" />
        {operate && (
          <Link href="/dat-phong/moi" className={buttonVariants()}>
            Tạo booking
          </Link>
        )}
      </div>
      <SearchBox action="/dat-phong" q={q} placeholder={operate ? "Tên khách, mã booking, mã OTA, số phòng" : "Tên khách, mã booking, số phòng"} hidden={{ ...(from && { tu: from }), ...(to && { den: to }) }} />
      <Tabs
        items={[
          ...FILTERS.map(([k, label]) => ({ href: href({ loc: k }), label, active: k === filter, count: k === "nhan-phong" ? waiting : undefined })),
          ...(q ? [{ href: href({ q }), label: `Kết quả tìm (${found})`, active: true }] : []),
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
            items={[{ href: href({ loc: "lich-su" }), label: "Tất cả", active: !kq }, ...RESULTS.map(([k, status]) => ({ href: href({ loc: "lich-su", kq: k }), label: BOOKING_STATUS[status], active: k === kq }))]}
          />
        </>
      )}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <form action="/dat-phong" className="flex flex-wrap items-end gap-2">
          {Object.entries({ loc: q ? "" : filter, q, kq: kq ?? "" }).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          <DayInput name="tu" label="Ở từ ngày" value={from} />
          <DayInput name="den" label="đến ngày" value={to} />
          <Button type="submit" variant="outline">
            Lọc
          </Button>
          {(from || to) && (
            <Link href={`/dat-phong?${new URLSearchParams(q ? { q } : { loc: filter, ...(kq && { kq }) })}`} className={buttonVariants({ variant: "ghost" })}>
              Bỏ lọc ngày
            </Link>
          )}
        </form>
        {operate && rows.length > 0 && (
          <a href={href(q ? { q } : { loc: filter, kq }, "/api/dat-phong")} className={buttonVariants({ variant: "outline" })}>
            <Download className="size-4" aria-hidden />
            Tải Excel
          </a>
        )}
      </div>
      {rows.length > 0 && <Table rows={rows} money={operate} />}
      {found > rows.length && <p className="mb-3 text-sm text-muted-foreground lg:mt-3">Đang hiện {rows.length} trong {found} booking. Chọn khoảng ngày hoặc tìm theo tên để thu hẹp{operate && "; file Excel có đủ"}.</p>}
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{from || to ? "Không có booking nào trong khoảng ngày này." : EMPTY[filter]}</p>
      ) : filter === "nhan-phong" ? (
        <ul className="grid gap-3 md:grid-cols-2 lg:hidden">
          {rows.map((b) => (
            <Waiting key={b.id} b={b} operate={operate} />
          ))}
        </ul>
      ) : (
        <ul className="divide-y rounded-xl border bg-card lg:hidden">
          {rows.map((b) => (
            <li key={b.id} className="flex items-center gap-3 pr-3 hover:bg-muted/50">
              <Link href={`/dat-phong/${b.id}`} className="flex min-w-0 flex-1 items-center gap-3 p-3 pr-0">
                <span className="w-14 shrink-0 font-semibold">{b.room.roomNumber}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{b.primaryGuest.fullName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatDay(b.checkInDate)} đến {formatDay(b.checkOutDate)}
                  </span>
                  {b.money && b.money.due !== 0 && <span className={cn("block text-xs font-semibold", b.money.due > 0 && "text-red-800")}>{b.money.due > 0 ? `Còn phải trả ${formatVnd(b.money.due)}` : `Cần hoàn ${formatVnd(-b.money.due)}`}</span>}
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
    </div>
  );
}

const DayInput = ({ name, label, value }: { name: string; label: string; value: string }) => (
  <label className="space-y-1 text-xs text-muted-foreground">
    <span className="block">{label}</span>
    <Input key={value} type="date" name={name} defaultValue={value} className="w-40 bg-card text-foreground" />
  </label>
);

/** Việc tiếp theo của booking: nhận phòng, trả phòng hoặc thu tiền. */
function nextStep(b: Row): { href: string; label: string; quiet?: boolean } | null {
  const t = today();
  if (b.status === "CONFIRMED") return { href: `/dat-phong/${b.id}/nhan-phong`, label: b.checkInDate <= t ? "Nhận phòng" : "Khách đến sớm", quiet: b.checkInDate > t };
  if (b.status === "CHECKED_IN" && b.checkOutDate <= t) return { href: `/dat-phong/${b.id}#tra-phong`, label: "Trả phòng" };
  if (b.money && b.money.due > 0) return { href: `/dat-phong/${b.id}#thu-tien`, label: "Thu tiền", quiet: b.status === "CHECKED_IN" };
  return b.status === "CHECKED_IN" ? { href: `/dat-phong/${b.id}#tra-phong`, label: "Trả phòng", quiet: true } : null;
}

/** Bảng cho máy tính. Người chỉ xem không có các cột tiền và cột nút. */
function Table({ rows, money }: { rows: Row[]; money: boolean }) {
  const t = today();
  const th = "px-2.5 py-2 text-left text-xs font-medium text-muted-foreground whitespace-nowrap";
  const td = "px-2.5 py-2 align-top whitespace-nowrap";
  const num = "text-right tabular-nums";
  return (
    <div className="hidden overflow-x-auto rounded-xl border bg-card lg:block" tabIndex={0} role="region" aria-label="Bảng đặt phòng">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/50">
          <tr>
            {["Mã", "Khách", "Phòng", "Ngày nhận", "Ngày trả", "Thời gian ở"].map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
            {money &&
              ["Giá", "Tổng tiền", "Đã trả", "Còn phải trả"].map((h) => (
                <th key={h} scope="col" className={cn(th, "text-right")}>
                  {h}
                </th>
              ))}
            <th scope="col" className={th}>
              {money ? <span className="sr-only">Việc tiếp theo</span> : "Trạng thái"}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((b) => {
            const step = money ? nextStep(b) : null;
            const m = b.money;
            const late = b.status === "CONFIRMED" && b.checkInDate < t;
            const overdue = b.status === "CHECKED_IN" && b.checkOutDate < t;
            return (
              <tr key={b.id} className="hover:bg-muted/50">
                <td className={td}>
                  <Link href={`/dat-phong/${b.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
                    {b.code}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{BOOKING_SOURCE[b.source]}</span>
                </td>
                <td className={cn(td, "max-w-52")}>
                  <span className="block truncate font-medium" title={b.primaryGuest.fullName}>
                    {b.primaryGuest.fullName}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {countryName(b.primaryGuest.nationality)}, {b.people} người
                  </span>
                </td>
                <td className={td}>
                  <span className="font-semibold">{b.room.roomNumber}</span>
                  {b.status === "CONFIRMED" && b.checkInDate <= t && b.room.cleanStatus === "DIRTY" && <span className="block text-xs font-medium text-amber-900">Chưa dọn</span>}
                </td>
                <td className={cn(td, "tabular-nums")}>
                  {formatDay(b.checkInDate)}
                  {late && <span className="block text-xs font-semibold text-red-800">Trễ {daysBetween(b.checkInDate, t)} ngày</span>}
                </td>
                <td className={cn(td, "tabular-nums")}>
                  {formatDay(b.checkOutDate)}
                  {overdue && <span className="block text-xs font-semibold text-red-800">Quá {daysBetween(b.checkOutDate, t)} ngày</span>}
                </td>
                <td className={cn(td, "first-letter:uppercase")}>
                  {b.status === "CHECKED_IN" ? stayProgress(b, t) : stayLength(b)}
                  <span className="block text-xs text-muted-foreground">{BOOKING_TYPE[b.type]}</span>
                </td>
                {m && (
                  <>
                    <td className={cn(td, num)}>
                      {formatAmount(m.low)}
                      {m.high > m.low && ` – ${formatAmount(m.high)}`}
                      <span className="block text-xs text-muted-foreground">{b.type === "LONG_TERM" ? "mỗi tháng" : "mỗi đêm"}</span>
                    </td>
                    <td className={cn(td, num)}>
                      {formatAmount(m.total)}
                      {b.type === "LONG_TERM" && <span className="block text-xs text-muted-foreground">phiếu đã lập</span>}
                    </td>
                    <td className={cn(td, num)}>{formatAmount(m.paid)}</td>
                    <td className={cn(td, num, m.due > 0 && "font-semibold text-red-800")}>
                      {formatAmount(Math.abs(m.due))}
                      {m.due < 0 && <span className="block text-xs">cần hoàn</span>}
                    </td>
                  </>
                )}
                <td className={cn(td, money && "text-right")}>
                  {step ? (
                    <Link href={step.href} className={buttonVariants({ variant: step.quiet ? "outline" : "default", size: "sm" })}>
                      {step.label}
                    </Link>
                  ) : (
                    <StatusBadge status={b.status} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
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

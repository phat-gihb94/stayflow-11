import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { GuestTabs } from "@/components/section-tabs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { countryName } from "@/lib/countries";
import { formatDateTime, formatDay } from "@/lib/dates";
import { BOOKING_SOURCE } from "@/lib/labels";
import { isMonth } from "@/lib/rent";
import { roomOptions } from "@/server/bookings";
import { listHistory } from "@/server/history";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Lịch sử khách" };
type Row = Awaited<ReturnType<typeof listHistory>>[number];
const SHOWN = 200;
const FEW = 3;
const field = "h-10 w-full rounded-lg border border-input bg-card px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm";

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ phong?: string; thang?: string; q?: string }> }) {
  const actor = await requirePage("operate");
  const { phong = "", thang = "", q = "" } = await searchParams;
  const month = isMonth(thang) ? thang : "";
  const [rooms, rows] = await Promise.all([roomOptions(actor), listHistory(actor, { room: phong, month, q })]);
  const query = new URLSearchParams({ ...(phong && { phong }), ...(month && { thang: month }), ...(q && { q }) }).toString();
  const nights = rows.reduce((n, r) => n + r.nights, 0);
  return (
    <>
      <PageHeader title="Khách">Ai từng ở phòng nào, bao nhiêu đêm, và ai đã đến thăm. Không gồm booking đã hủy hoặc khách không đến.</PageHeader>
      <GuestTabs active="lich-su" />
      <form action="/khach/lich-su" className="mb-4 grid grid-cols-2 items-end gap-3 sm:grid-cols-[8rem_11rem_minmax(0,1fr)_auto]">
        <label className="space-y-1.5 text-sm font-medium">
          <span className="block">Phòng</span>
          <select name="phong" defaultValue={phong} className={field}>
            <option value="">Tất cả</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.roomNumber}>
                {r.roomNumber}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">
          <span className="block">Tháng</span>
          <input type="month" name="thang" defaultValue={month} placeholder="2027-01" className={field} />
        </label>
        <label className="space-y-1.5 text-sm font-medium max-sm:col-span-2">
          <span className="block">Tên hoặc số giấy tờ</span>
          <input type="search" name="q" defaultValue={q} placeholder="Khách thuê hoặc người đến thăm" className={field} />
        </label>
        <div className="flex gap-2 max-sm:col-span-2">
          <Button type="submit" variant="outline">
            Lọc
          </Button>
          {query && (
            <Link href="/khach/lich-su" className={buttonVariants({ variant: "ghost" })}>
              Bỏ lọc
            </Link>
          )}
        </div>
      </form>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <strong>{rows.length}</strong> lượt ở, tổng <strong>{nights}</strong> đêm
        </p>
        {rows.length > 0 && (
          <a href={`/api/lich-su?${query}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Xuất Excel
          </a>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Không có lượt ở nào.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {rows.slice(0, SHOWN).map((r) => (
            <Stay key={r.key} r={r} />
          ))}
        </ul>
      )}
      {rows.length > SHOWN && <p className="mt-3 text-sm text-muted-foreground">Chỉ hiện {SHOWN} lượt gần nhất. Hãy lọc theo tháng hoặc phòng, file Excel thì có đủ.</p>}
    </>
  );
}

function Stay({ r }: { r: Row }) {
  return (
    <li className="flex gap-3 p-3 text-sm">
      <Link href={`/dat-phong/${r.booking.id}`} title={`Xem booking ${r.booking.code}`} className="w-14 shrink-0 font-semibold text-primary underline-offset-4 hover:underline">
        {r.roomNumber}
      </Link>
      <div className="min-w-0 flex-1">
        {r.guests.length === 0 && <p className="text-muted-foreground">Không ghi người ở</p>}
        <ul>
          {r.guests.map((g) => (
            <li key={g.id} className="break-words">
              <Link href={`/khach/${g.id}`} className="font-medium underline-offset-4 hover:underline">
                {g.fullName}
              </Link>
              <span className="text-muted-foreground"> · {countryName(g.nationality)}</span>
              {g.nights !== r.nights && (
                <span className="text-xs text-muted-foreground">
                  {" "}
                  · {g.nights} đêm, từ {formatDay(g.from)}
                  {!g.current && ` đến ${formatDay(g.to)}`}
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          {formatDay(r.from)} đến {r.current ? "nay" : formatDay(r.to)} · {BOOKING_SOURCE[r.booking.source]}
        </p>
        <Visitors list={r.visitors} />
      </div>
      <div className="shrink-0 text-right">
        <p className="font-semibold tabular-nums">{r.nights} đêm</p>
        {r.current && <Badge className="mt-1">Đang ở</Badge>}
      </div>
    </li>
  );
}

/** Người đến thăm nằm dưới lượt ở, chữ nhỏ hơn. */
function Visitors({ list }: { list: Row["visitors"] }) {
  if (list.length === 0) return null;
  const line = (v: Row["visitors"][number]) => (
    <li key={v.id}>
      {v.fullName}, vào {formatDateTime(v.arrivedAt)}
      {v.leftAt ? `, ra ${formatDateTime(v.leftAt)}` : ", chưa ghi giờ ra"}
    </li>
  );
  return (
    <div className="mt-1.5 border-l-2 pl-2.5 text-xs text-muted-foreground">
      <p>Người đến thăm ({list.length})</p>
      <ul>{list.slice(0, FEW).map(line)}</ul>
      {list.length > FEW && (
        <details>
          <summary className="cursor-pointer py-1 text-primary underline-offset-4 hover:underline">Xem thêm {list.length - FEW} người</summary>
          <ul>{list.slice(FEW).map(line)}</ul>
        </details>
      )}
    </div>
  );
}

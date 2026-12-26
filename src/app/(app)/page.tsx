import { TriangleAlert } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { formatDay, today } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { getOverview, type RoomState } from "@/server/overview";
import { requirePage } from "@/server/session";

const STATE: Record<RoomState, { label: string; card: string; dot: string }> = {
  READY: { label: "Trống, sạch", card: "border-emerald-300 bg-emerald-50", dot: "bg-emerald-600" },
  OCCUPIED: { label: "Đang ở", card: "border-sky-300 bg-sky-50", dot: "bg-sky-600" },
  DIRTY: { label: "Chờ dọn", card: "border-amber-300 bg-amber-50", dot: "bg-amber-500" },
  MAINTENANCE: { label: "Bảo trì", card: "border-red-300 bg-red-50", dot: "bg-red-600" },
};

const countryName = new Intl.DisplayNames(["vi"], { type: "region" });

export default async function OverviewPage() {
  const actor = await requirePage("view");
  const { rooms, stats } = await getOverview(actor);
  const cards = [
    ["Khách ngắn hạn", stats.shortTerm],
    ["Khách dài hạn", stats.longTerm],
    ["Trống, sạch", stats.ready],
    ["Chờ dọn", stats.dirty],
    ["Bảo trì", stats.maintenance],
  ] as const;
  return (
    <>
      <PageHeader title="Tổng quan">Hôm nay, {formatDay(today())}</PageHeader>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-5">
        {cards.map(([label, value]) => (
          <div key={label} className="bg-card p-3 last:max-sm:col-span-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {stats.undeclaredGuests > 0 && (
        <p className="mt-4 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {stats.undeclaredGuests} khách đang ở chưa được khai báo lưu trú.
        </p>
      )}
      <h2 className="mt-7 mb-3 font-semibold">Các phòng</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {rooms.map((r) => (
          <li key={r.id} className={cn("flex min-h-36 min-w-0 flex-col rounded-xl border p-3", STATE[r.state].card)}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-lg font-semibold">{r.roomNumber}</span>
              <span className="truncate text-xs text-muted-foreground">{r.roomType}</span>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium">
              <span className={cn("size-2 rounded-full", STATE[r.state].dot)} aria-hidden />
              {STATE[r.state].label}
            </p>
            {r.state === "MAINTENANCE" && r.blockReason && <p className="mt-2 text-xs">{r.blockReason}</p>}
            {r.stay && (
              <div className="mt-2 space-y-0.5 text-xs">
                <p className="truncate text-sm font-medium" title={r.stay.guestName}>
                  {r.stay.guestName}
                </p>
                <p className="truncate">{countryName.of(r.stay.nationality)}</p>
                <p>{r.stay.type === "LONG_TERM" ? "Dài hạn" : "Ngắn hạn"}</p>
                <p className={cn(r.stay.overdue && "font-semibold text-red-800")}>
                  {r.stay.overdue ? "Quá ngày trả" : "Trả"} {formatDay(r.stay.checkOutDate)}
                </p>
                {r.stay.undeclared > 0 && (
                  <p className="flex items-center gap-1 font-semibold text-red-800">
                    <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
                    Chưa khai báo
                  </p>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

import { Check, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Chips } from "@/components/tabs";
import { addDays, daysBetween, formatDay, isDay, startOfDay, today, weekdayOf } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { getTimeline } from "@/server/bookings";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Lịch phòng" };

/** Bề rộng tối thiểu của một ngày; màn hình rộng hơn thì giãn ra. */
const VIEWS = { 7: { cell: 120, step: 7 }, 31: { cell: 44, step: 14 } } as const;
const ROOM_COL = 80;
const SHORT_WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ tu?: string; xem?: string }> }) {
  const actor = await requirePage("view");
  const { tu, xem } = await searchParams;
  const t = today();
  const count = xem === "7" ? 7 : 31;
  const { cell: minCell, step } = VIEWS[count];
  const from = tu && isDay(tu) ? tu : addDays(t, count === 7 ? 0 : -2);
  const { days, rooms } = await getTimeline(actor, from, count);
  const canBook = can(actor, "operate");
  const floors = [...Map.groupBy(rooms, (r) => r.floor)].sort(([a], [b]) => a - b);
  const link = (start: string | null, view: 7 | 31 = count) => `/lich?${new URLSearchParams({ ...(start && { tu: start }), ...(view === 7 && { xem: "7" }) })}`;
  const at = (x: number) => `${(x / count) * 100}%`;
  // Nửa ô là 12 giờ trưa, nên vạch giờ hiện tại nằm đúng giữa lúc trả phòng và lúc nhận phòng.
  const now = daysBetween(from, t) + (new Date().getTime() - startOfDay(t).getTime()) / 86_400_000;
  // Mỗi khoảng bắt đầu và kết thúc giữa ô: ngày đổi khách, hai thanh nằm cạnh nhau trong cùng một ô.
  const bar = (start: string, end: string) => {
    const left = start < from ? 0 : daysBetween(from, start) + 0.5;
    const right = Math.min(count, daysBetween(from, end) + 0.5);
    return { left: `calc(${at(left)} + 1px)`, width: `calc(${at(right - left)} - 2px)` };
  };
  const cellClass = (d: string) => cn("min-w-0 flex-1 border-r", [0, 6].includes(weekdayOf(d)) && "bg-muted/60", d === t && "bg-primary/10");
  return (
    <div data-wide>
      <PageHeader title="Lịch phòng">
        {formatDay(from)} đến {formatDay(days.at(-1)!.day)}.{canBook && " Bấm vào ô trống để đặt phòng."}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href={link(addDays(from, -step))} className={buttonVariants({ variant: "outline", size: "sm" })}>
          ← {step / 7} tuần trước
        </Link>
        <Link href={link(null)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Hôm nay
        </Link>
        <Link href={link(addDays(from, step))} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {step / 7} tuần sau →
        </Link>
        <div className="sm:ml-auto [&>nav]:mb-0">
          <Chips
            label="Số ngày hiện trên lịch"
            items={([7, 31] as const).map((n) => ({ href: link(tu && isDay(tu) ? from : null, n), label: `${n} ngày`, active: n === count }))}
          />
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card" tabIndex={0} role="region" aria-label="Lịch các phòng, cuộn ngang để xem thêm ngày">
        <div style={{ minWidth: ROOM_COL + count * minCell }}>
          <div className="flex border-b">
            <div style={{ width: ROOM_COL }} className="sticky left-0 z-20 flex shrink-0 items-end border-r bg-card px-2 pb-1 text-xs text-muted-foreground">
              Còn trống
            </div>
            {days.map(({ day: d, free }) => (
              <div key={d} className={cn("min-w-0 flex-1 border-r pt-1 text-center text-xs", [0, 6].includes(weekdayOf(d)) && "bg-muted")}>
                <div className={cn("mx-0.5 rounded", d === t && "bg-primary font-semibold text-primary-foreground")}>
                  <div>{SHORT_WEEKDAY[weekdayOf(d)]}</div>
                  <div className="tabular-nums">
                    {d.slice(8)}/{d.slice(5, 7)}
                  </div>
                </div>
                <div className={cn("py-1 text-sm font-semibold tabular-nums", free === 0 ? "text-red-800" : "text-emerald-800")} title={free === null ? undefined : `Đêm ${formatDay(d)} còn ${free} phòng trống`}>
                  {free ?? "\u00a0"}
                </div>
              </div>
            ))}
          </div>
          <div className="relative">
            {now >= 0 && now <= count && (
              <div className="pointer-events-none absolute inset-y-0 right-0" style={{ left: ROOM_COL }} aria-hidden>
                <div className="absolute inset-y-0 w-0.5 bg-red-600" style={{ left: at(now) }} />
              </div>
            )}
            {floors.map(([floor, list]) => (
              <div key={floor}>
                <div className="border-b bg-muted text-xs font-medium text-muted-foreground">
                  <span className="sticky left-0 inline-block px-2 py-0.5">Tầng {floor}</span>
                </div>
                {list.map((r) => (
                  <div key={r.id} className="flex border-b">
                    <div style={{ width: ROOM_COL }} className="sticky left-0 z-20 flex shrink-0 flex-col justify-center border-r bg-card px-2 text-sm leading-tight font-semibold">
                      <span className="flex items-center gap-1">
                        {r.roomNumber}
                        {r.cleanStatus === "CLEAN" && (
                          <span title="Phòng đã dọn">
                            <Check className="size-3.5 text-emerald-700" aria-hidden />
                            <span className="sr-only">Đã dọn</span>
                          </span>
                        )}
                      </span>
                      {r.cleanStatus === "DIRTY" && <span className="text-xs font-medium text-amber-900">Chưa dọn</span>}
                    </div>
                    <div className="relative flex h-12 min-w-0 flex-1">
                      {days.map(({ day: d }) =>
                        canBook && d >= t ? (
                          <Link key={d} href={`/dat-phong/moi?phong=${r.id}&ngay=${d}`} prefetch={false} tabIndex={-1} aria-label={`Đặt ${r.roomNumber} từ ${formatDay(d)}`} className={cn(cellClass(d), "hover:bg-primary/20")} />
                        ) : (
                          <div key={d} className={cellClass(d)} />
                        ),
                      )}
                      {r.blocks.map((b) => (
                        <div
                          key={`b${b.id}`}
                          style={bar(b.startDate, b.endDate)}
                          title={`Bảo trì: ${b.reason}`}
                          className="absolute inset-y-1.5 z-10 flex items-center overflow-hidden rounded-md border border-red-300 bg-red-100 px-2 text-xs text-red-950"
                        >
                          <span className="truncate">{b.reason || "Bảo trì"}</span>
                        </div>
                      ))}
                      {r.stays.map((s) => {
                        const notes = [s.overdue && "quá ngày trả", s.owing && "còn nợ tiền", s.undeclared && "chưa khai báo lưu trú"].filter(Boolean).join(", ");
                        return (
                          <Link
                            key={s.id}
                            href={`/dat-phong/${s.bookingId}`}
                            prefetch={false}
                            style={bar(s.fromDate, s.toDate)}
                            title={`${s.guestName}, ${formatDay(s.fromDate)} đến ${formatDay(s.toDate)}${notes && ` (${notes})`}`}
                            className={cn(
                              "absolute inset-y-1.5 z-10 flex items-center gap-1 overflow-hidden rounded-md border px-1.5 text-xs font-medium",
                              s.overdue
                                ? "border-red-700 bg-red-700 text-white"
                                : s.status === "CHECKED_IN"
                                  ? "border-sky-700 bg-sky-700 text-white"
                                  : s.status === "CHECKED_OUT"
                                    ? "border-neutral-300 bg-neutral-200 text-neutral-800"
                                    : "border-sky-400 bg-sky-100 text-sky-950",
                            )}
                          >
                            {s.owing && <OwingMark />}
                            {s.undeclared && <UndeclaredMark />}
                            <span className="truncate">{s.guestName}</span>
                            {notes && <span className="sr-only">({notes})</span>}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {[
          ["border-sky-400 bg-sky-100", "Đã đặt"],
          ["border-sky-700 bg-sky-700", "Đang ở"],
          ["border-red-700 bg-red-700", "Quá ngày trả"],
          ["border-neutral-300 bg-neutral-200", "Đã trả phòng"],
          ["border-red-300 bg-red-100", "Bảo trì"],
        ].map(([cls, label]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={cn("size-3 rounded border", cls)} aria-hidden />
            {label}
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <OwingMark />
          Khách còn nợ tiền
        </li>
        <li className="flex items-center gap-1.5">
          <UndeclaredMark />
          Chưa khai báo lưu trú
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-3 w-0.5 bg-red-600" aria-hidden />
          Bây giờ
        </li>
      </ul>
    </div>
  );
}

const mark = "flex size-4 shrink-0 items-center justify-center rounded-full bg-amber-300 text-[10px] leading-none font-bold text-amber-950";
const OwingMark = () => (
  <span className={mark} aria-hidden>
    ₫
  </span>
);
const UndeclaredMark = () => (
  <span className={mark} aria-hidden>
    <TriangleAlert className="size-2.5" />
  </span>
);

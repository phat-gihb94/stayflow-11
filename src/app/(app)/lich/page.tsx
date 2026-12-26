import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { addDays, daysBetween, formatDay, isDay, today, weekdayOf } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { getTimeline } from "@/server/bookings";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Lịch phòng" };

const DAYS = 31;
const CELL = 44;
const SHORT_WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

export default async function TimelinePage({ searchParams }: { searchParams: Promise<{ tu?: string }> }) {
  const actor = await requirePage("view");
  const { tu } = await searchParams;
  const t = today();
  const from = tu && isDay(tu) ? tu : addDays(t, -2);
  const { days, rooms } = await getTimeline(actor, from, DAYS);
  const canBook = can(actor, "operate");
  // Mỗi khoảng bắt đầu và kết thúc giữa ô: ngày đổi khách, hai thanh nằm cạnh nhau trong cùng một ô.
  const bar = (start: string, end: string) => {
    const left = start < from ? 0 : (daysBetween(from, start) + 0.5) * CELL;
    const right = Math.min(DAYS, daysBetween(from, end) + 0.5) * CELL;
    return { left: left + 1, width: right - left - 2 };
  };
  return (
    <>
      <PageHeader title="Lịch phòng">
        {formatDay(from)} đến {formatDay(days.at(-1)!)}.{canBook && " Bấm vào ô trống để đặt phòng."}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href={`/lich?tu=${addDays(from, -14)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          ← 2 tuần trước
        </Link>
        <Link href="/lich" className={buttonVariants({ variant: "outline", size: "sm" })}>
          Hôm nay
        </Link>
        <Link href={`/lich?tu=${addDays(from, 14)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          2 tuần sau →
        </Link>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card" tabIndex={0} role="region" aria-label="Lịch các phòng, cuộn ngang để xem thêm ngày">
        <div style={{ width: 72 + DAYS * CELL }}>
          <div className="flex border-b">
            <div className="sticky left-0 z-20 w-18 shrink-0 border-r bg-card" />
            {days.map((d) => (
              <div
                key={d}
                style={{ width: CELL }}
                className={cn("shrink-0 border-r py-1 text-center text-xs", [0, 6].includes(weekdayOf(d)) && "bg-muted", d === t && "bg-primary font-semibold text-primary-foreground")}
              >
                <div>{SHORT_WEEKDAY[weekdayOf(d)]}</div>
                <div className="tabular-nums">
                  {d.slice(8)}/{d.slice(5, 7)}
                </div>
              </div>
            ))}
          </div>
          {rooms.map((r) => (
            <div key={r.id} className="flex border-b last:border-b-0">
              <div className="sticky left-0 z-20 flex w-18 shrink-0 items-center border-r bg-card px-3 text-sm font-semibold">{r.roomNumber}</div>
              <div className="relative flex h-12">
                {days.map((d) => {
                  const cell = cn("h-full shrink-0 border-r", [0, 6].includes(weekdayOf(d)) && "bg-muted/60", d === t && "bg-primary/10");
                  return canBook && d >= t ? (
                    <Link
                      key={d}
                      href={`/dat-phong/moi?phong=${r.id}&ngay=${d}`}
                      prefetch={false}
                      tabIndex={-1}
                      aria-label={`Đặt ${r.roomNumber} từ ${formatDay(d)}`}
                      style={{ width: CELL }}
                      className={cn(cell, "hover:bg-primary/20")}
                    />
                  ) : (
                    <div key={d} style={{ width: CELL }} className={cell} />
                  );
                })}
                {r.blocks.map((b) => (
                  <div
                    key={`b${b.id}`}
                    style={bar(b.startDate, b.endDate)}
                    title={`Bảo trì: ${b.reason}`}
                    className="absolute inset-y-1.5 flex items-center overflow-hidden rounded-md border border-red-300 bg-red-100 px-2 text-xs text-red-950"
                  >
                    <span className="truncate">{b.reason || "Bảo trì"}</span>
                  </div>
                ))}
                {r.stays.map((s) => (
                  <Link
                    key={s.id}
                    href={`/dat-phong/${s.bookingId}`}
                    prefetch={false}
                    style={bar(s.fromDate, s.toDate)}
                    title={`${s.guestName}, ${formatDay(s.fromDate)} đến ${formatDay(s.toDate)}${s.overdue ? " (quá ngày trả)" : ""}`}
                    className={cn(
                      "absolute inset-y-1.5 flex items-center overflow-hidden rounded-md border px-2 text-xs font-medium",
                      s.overdue
                        ? "border-red-700 bg-red-700 text-white"
                        : s.status === "CHECKED_IN"
                          ? "border-sky-700 bg-sky-700 text-white"
                          : s.status === "CHECKED_OUT"
                            ? "border-neutral-300 bg-neutral-200 text-neutral-800"
                            : "border-sky-400 bg-sky-100 text-sky-950",
                    )}
                  >
                    <span className="truncate">{s.guestName}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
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
      </ul>
    </>
  );
}

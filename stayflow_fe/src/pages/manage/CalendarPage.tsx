import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { addDays, date, money, nightsBetween, today, weekday, weekdayName } from "@/lib/format";
import { bookingStatus, bookingType } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { Calendar } from "@/types";

const DAYS = 21;

export default function CalendarPage() {
  const now = today();
  const [from, setFrom] = useState(addDays(now, -3));
  const to = addDays(from, DAYS);
  const query = useApi<Calendar>("/calendar", { from, to });
  const { can } = useAuth();
  const navigate = useNavigate();
  const { roomTag, states } = useCatalog();
  const days = Array.from({ length: DAYS }, (_, i) => addDays(from, i));
  // Khách nhận phòng buổi chiều và trả buổi trưa, nên thanh bắt đầu và kết thúc ở giữa ô.
  const place = (a: string, b: string) => {
    const s = Math.max(nightsBetween(from, a) + 0.5, 0);
    const e = Math.min(nightsBetween(from, b) + 0.5, DAYS);
    return { left: `calc(${(s / DAYS) * 100}% + 1px)`, width: `calc(${((e - s) / DAYS) * 100}% - 2px)` };
  };
  return (
    <Page title="Lịch phòng" guide="calendar" actions={can("bookings:create") && <Button asChild><Link to="/manage/bookings/new">Đặt phòng</Link></Button>}>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Lùi 1 tuần" onClick={() => setFrom(addDays(from, -7))}><IconChevronLeft /></Button>
        <Button variant="outline" onClick={() => setFrom(addDays(now, -3))}>Hôm nay</Button>
        <Button variant="outline" size="icon" aria-label="Tới 1 tuần" onClick={() => setFrom(addDays(from, 7))}><IconChevronRight /></Button>
        <span className="ml-1 font-medium tabular-nums">{date(from)} – {date(addDays(to, -1))}</span>
        <ul className="ml-auto flex flex-wrap gap-4 text-sm text-muted-foreground">{(["CHECKED_IN", "CONFIRMED", "CHECKED_OUT"] as const).map((k) => <li key={k} className="flex items-center gap-1.5"><span className={cn("h-3 w-5 rounded", bar[k])} />{bookingStatus[k].label}</li>)}<li className="flex items-center gap-1.5"><span className="h-3 w-5 rounded" style={blockStyle} />{states.MAINTENANCE?.label}</li></ul>
      </div>
      <Panel flush className="overflow-hidden">
        <Loaded query={query}>{(c) => (
          <div className="overflow-x-auto pb-1">
            <div className="min-w-[1050px]">
              <div className="flex border-b text-center text-xs">
                <div className="sticky left-0 z-20 w-20 shrink-0 bg-card" />
                {days.map((d) => <div key={d} className={cn("flex-1 py-1.5", d === now ? "font-semibold text-primary" : weekday(d) % 6 === 0 ? "text-foreground" : "text-muted-foreground")}>{weekdayName(d)}<span className={cn("mx-auto mt-0.5 block w-7 rounded-full tabular-nums", d === now && "bg-primary text-primary-foreground")}>{Number(d.slice(8))}</span></div>)}
              </div>
              {c.rooms.map((r) => { const tag = roomTag(r); return (
                <div key={r.id} className="flex border-b last:border-0">
                  <div className="sticky left-0 z-20 flex w-20 shrink-0 items-center gap-2 border-r bg-card pl-4 text-sm font-semibold"><span className="size-2 rounded-full" style={{ background: `var(--st-${tag.tone})` }} title={tag.label} />{r.room_number}</div>
                  <div className="relative flex h-12 flex-1">
                    {days.map((d) => {
                      const rate = c.rates.find((x) => x.room_id === r.id && x.date === d);
                      const free = can("bookings:create") && d >= now;
                      return <button key={d} tabIndex={-1} disabled={!free} aria-label={`Đặt ${r.room_number} từ ${date(d)}`} title={rate ? `${rate.label || "Giá riêng"}: ${money(rate.price)}` : undefined} onClick={() => navigate(`/manage/bookings/new?room=${r.id}&from=${d}`)} className={cn("relative flex-1 border-r border-border/60 last:border-0", weekday(d) % 6 === 0 && "bg-muted/60", free && "hover:bg-accent", d === now && "bg-primary/5")}>{rate && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-chart-2" />}</button>;
                    })}
                    {c.bookings.filter((b) => b.room_id === r.id && b.check_in < to && b.check_out > from).map((b) => <Link key={b.id} to={`/manage/bookings/${b.id}`} title={`${b.guest_name}, ${bookingType[b.type]}, ${date(b.check_in)} – ${date(b.check_out)}, ${bookingStatus[b.status]?.label}`} style={place(b.check_in, b.check_out)} className={cn("absolute top-2 z-10 flex h-8 items-center overflow-hidden rounded-md px-2 text-xs font-medium whitespace-nowrap outline-none hover:brightness-110 focus-visible:ring-[3px] focus-visible:ring-ring", bar[b.status])}><span className="truncate">{b.guest_name}</span></Link>)}
                    {c.blocks.filter((b) => b.room_id === r.id && b.start_date < to && b.end_date > from).map((b) => <div key={b.id} title={b.reason} style={{ ...place(b.start_date, b.end_date), ...blockStyle }} className="absolute top-2 z-10 flex h-8 items-center overflow-hidden rounded-md px-2 text-xs font-medium whitespace-nowrap text-[var(--st-maintenance)]"><span className="truncate">{b.reason}</span></div>)}
                  </div>
                </div>); })}
            </div>
          </div>
        )}</Loaded>
      </Panel>
    </Page>
  );
}
const bar: Record<string, string> = { CHECKED_IN: "bg-[#3563ad] text-white", CONFIRMED: "bg-[#e0a63a] text-[#2b2208]", CHECKED_OUT: "bg-muted-foreground/25 text-foreground" };
const blockStyle = { background: "repeating-linear-gradient(135deg, var(--st-maintenance-bg) 0 6px, color-mix(in oklab, var(--st-maintenance) 22%, var(--st-maintenance-bg)) 6px 12px)" };

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { TaxNotice } from "@/components/tax-notice";
import { countryName } from "@/lib/countries";
import { formatDay, today } from "@/lib/dates";
import { formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { formatMonth } from "@/lib/rent";
import { permitLeft } from "@/lib/stay-permit";
import { cn } from "@/lib/utils";
import { getMoneyTasks, getOverview, getTodayTasks, type RoomState } from "@/server/overview";
import { pendingCounts } from "@/server/declarations";
import { requirePage } from "@/server/session";

const STATE: Record<RoomState, { label: string; card: string; dot: string }> = {
  READY: { label: "Trống, sạch", card: "border-emerald-300 bg-emerald-50", dot: "bg-emerald-600" },
  OCCUPIED: { label: "Đang ở", card: "border-sky-300 bg-sky-50", dot: "bg-sky-600" },
  DIRTY: { label: "Chờ dọn", card: "border-amber-300 bg-amber-50", dot: "bg-amber-500" },
  MAINTENANCE: { label: "Bảo trì", card: "border-red-300 bg-red-50", dot: "bg-red-600" },
};

export default async function OverviewPage() {
  const actor = await requirePage("view");
  const [{ rooms, stats }, tasks, pending, money] = await Promise.all([getOverview(actor), getTodayTasks(actor), pendingCounts(actor), getMoneyTasks(actor)]);
  const operate = can(actor, "operate");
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
      <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border">
        {[
          ["Khách còn nợ", money.debt],
          ["Tiền cọc đang giữ", money.deposits],
        ].map(([label, value]) => (
          <div key={label} className="bg-card p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-base font-semibold tabular-nums sm:text-lg">{formatVnd(Number(value))}</dd>
          </div>
        ))}
      </dl>
      <Undeclared {...pending} linked={operate} />
      <TaxNotice tax={money.tax} />
      <Tasks tasks={tasks} money={money} operate={operate} />
      <h2 className="mt-7 mb-3 font-semibold">Các phòng</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {rooms.map((r) => (
          <li key={r.id} className={cn("relative flex min-h-36 min-w-0 flex-col rounded-xl border p-3", STATE[r.state].card)}>
            <div className="flex items-baseline justify-between gap-2">
              {r.stay || operate ? (
                <Link
                  href={r.stay ? `/dat-phong/${r.stay.bookingId}` : `/dat-phong/moi?phong=${r.id}`}
                  title={r.stay ? "Xem booking" : "Đặt phòng này"}
                  className="text-lg font-semibold after:absolute after:inset-0 after:rounded-xl hover:underline"
                >
                  {r.roomNumber}
                </Link>
              ) : (
                <span className="text-lg font-semibold">{r.roomNumber}</span>
              )}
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
                <p className="truncate">{countryName(r.stay.nationality)}</p>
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

function Undeclared({ foreign, vietnamese, linked }: { foreign: number; vietnamese: number; linked: boolean }) {
  if (foreign + vietnamese === 0) return null;
  const parts = [foreign && `${foreign} khách nước ngoài`, vietnamese && `${vietnamese} khách Việt Nam`].filter(Boolean);
  return (
    <p className={cn("mt-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", foreign ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-950")}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {parts.join(" và ")} chưa được khai báo lưu trú.{" "}
        {linked && (
          <Link href="/khai-bao" className="font-semibold underline underline-offset-4">
            Khai báo
          </Link>
        )}
      </span>
    </p>
  );
}

type Task = { key: string; id: number | null; href?: string; room: string; label: string; name: string; urgent: boolean };

function Tasks({ tasks, money, operate }: { tasks: Awaited<ReturnType<typeof getTodayTasks>>; money: Awaited<ReturnType<typeof getMoneyTasks>>; operate: boolean }) {
  const t = today();
  const items: Task[] = [
    ...tasks.arrivals.map((b) => ({
      key: `a${b.id}`,
      id: b.id,
      room: b.room.roomNumber,
      label: b.checkInDate < t ? `Khách trễ, hẹn đến ${formatDay(b.checkInDate)}` : b.room.cleanStatus === "DIRTY" ? "Khách đến, phòng chưa dọn" : "Khách đến",
      name: b.primaryGuest.fullName,
      urgent: b.checkInDate < t || b.room.cleanStatus === "DIRTY",
    })),
    ...tasks.departures.map((b) => ({
      key: `d${b.id}`,
      id: b.id,
      room: b.room.roomNumber,
      label: b.checkOutDate < t ? `Quá ngày trả ${formatDay(b.checkOutDate)}` : "Khách trả phòng",
      name: b.primaryGuest.fullName,
      urgent: b.checkOutDate < t,
    })),
    ...tasks.permits.map((p) => ({
      key: `p${p.id}`,
      id: p.bookingId,
      room: p.booking.room.roomNumber,
      label: `Tạm trú ${permitLeft(p.guest.residencePermitExpiry!, t).label} (${formatDay(p.guest.residencePermitExpiry!)})`,
      name: p.guest.fullName,
      urgent: p.guest.residencePermitExpiry! <= t,
    })),
    ...tasks.ending.map((b) => ({
      key: `e${b.id}`,
      id: b.id,
      room: b.room.roomNumber,
      label: `Hợp đồng hết hạn ${formatDay(b.checkOutDate)}`,
      name: b.primaryGuest.fullName,
      urgent: false,
    })),
    ...money.overdue.map((d) => ({
      key: `o${d.key}`,
      id: d.bookingId,
      href: operate && d.invoiceId ? `/thu-tien/phieu/${d.invoiceId}` : undefined,
      room: d.roomNumber,
      label: `Nợ quá hạn ${formatVnd(d.due)}, hạn ${formatDay(d.dueDate)}`,
      name: d.guestName,
      urgent: true,
    })),
    ...money.unsettled.map((b) => ({ key: `s${b.id}`, id: b.id, room: b.room.roomNumber, label: b.held > 0 ? `Đã trả phòng, chưa quyết toán cọc ${formatVnd(b.held)}` : "Đã trả phòng, chưa lập phiếu cuối", name: b.primaryGuest.fullName, urgent: true })),
    ...money.unbilled.map((b) => ({
      key: `u${b.id}`,
      id: b.id,
      href: operate ? `/thu-tien/chot?thang=${money.month}` : undefined,
      room: b.room.roomNumber,
      label: `Chưa có phiếu tháng ${formatMonth(money.month)}`,
      name: b.primaryGuest.fullName,
      urgent: false,
    })),
    ...money.maintenance.map((m) => ({
      key: `m${m.id}`,
      id: null,
      href: operate ? "/bao-tri" : undefined,
      room: m.room?.roomNumber ?? "Chung",
      label: m.nextDueDate ? `${m.nextDueDate < t ? "Quá hạn bảo trì" : "Bảo trì ngày"} ${formatDay(m.nextDueDate)}` : "Đang hỏng, cần sửa",
      name: m.equipment,
      urgent: !m.nextDueDate || m.nextDueDate <= t,
    })),
  ];
  return (
    <section className="mt-7">
      <h2 className="mb-3 font-semibold">Việc cần làm</h2>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Hôm nay không có việc nào.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {items.map((i) => (
            <li key={i.key}>
              <TaskLink href={i.href ?? (i.id ? `/dat-phong/${i.id}` : null)}>
                <span className="w-14 shrink-0 font-semibold">{i.room}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.name}</span>
                  <span className={cn("block text-xs", i.urgent ? "font-semibold text-red-800" : "text-muted-foreground")}>{i.label}</span>
                </span>
              </TaskLink>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TaskLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  const className = "flex items-center gap-3 p-3 text-sm";
  return href ? (
    <Link href={href} className={cn(className, "hover:bg-muted/50")}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { House } from "@/components/house";
import { HouseLegend } from "@/components/house-legend";
import { NotesBoard } from "@/components/notes-board";
import { PageHeader } from "@/components/page-header";
import { RESERVED, ROOM_STATE } from "@/components/room-state";
import { TaxNotice } from "@/components/tax-notice";
import { Warn } from "@/components/warn";
import { jobState } from "@/lib/assets";
import { countryName } from "@/lib/countries";
import { DATA_REQUEST_KIND } from "@/lib/data-request";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { formatAmount, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { formatMonth } from "@/lib/rent";
import { cn } from "@/lib/utils";
import { pendingCounts } from "@/server/declarations";
import { openDataRequests } from "@/server/data-requests";
import { electricAlert } from "@/server/electricity";
import { listNotes } from "@/server/notes";
import { getMoneyTasks, getOverview, getStayingVisitors, getTodayTasks } from "@/server/overview";
import { requirePage } from "@/server/session";

export default async function OverviewPage() {
  const actor = await requirePage("view");
  const [{ rooms, stats }, tasks, pending, money, visitors, notes, requests, electric] = await Promise.all([
    getOverview(actor),
    getTodayTasks(actor),
    pendingCounts(actor),
    getMoneyTasks(actor),
    getStayingVisitors(actor),
    listNotes(actor),
    openDataRequests(actor),
    can(actor, "operate") ? electricAlert(actor) : null,
  ]);
  const operate = can(actor, "operate");
  const cards = [
    ["Khách ngắn hạn", stats.shortTerm],
    ["Khách dài hạn", stats.longTerm],
    ["Trống, sạch", stats.ready],
    ["Đã đặt trước", stats.reserved],
    ["Chờ dọn", stats.dirty],
    ["Đang khóa", stats.maintenance],
  ] as const;
  const legend = [
    ...(["READY", "RESERVED", "OCCUPIED", "DIRTY", "MAINTENANCE"] as const).map((key) => {
      const { label, dot } = key === "RESERVED" ? RESERVED : ROOM_STATE[key];
      return { key, label, dot, count: rooms.filter((r) => tagsOf(r).includes(key)).length };
    }),
    { key: "UNDECLARED", label: "Chưa khai báo", count: rooms.filter((r) => tagsOf(r).includes("UNDECLARED")).length },
  ];
  return (
    <div data-wide className="lg:-mt-4">
      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,9fr)_minmax(0,11fr)]">
        <div className="min-w-0">
          <PageHeader title="Tổng quan">Hôm nay, {formatDay(today())}</PageHeader>
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border bg-border">
            {cards.map(([label, value]) => (
              <div key={label} className="bg-card p-3">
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
          {electric && (
            <div className="mt-4">
              <Warn>
                Giá điện đang thu {formatVnd(electric.price)}/kWh, cao hơn hóa đơn điện tháng {formatMonth(electric.average.month)} ({formatVnd(electric.average.price)}/kWh).{" "}
                <Link href="/thu-tien/chot" className="font-semibold underline underline-offset-4">
                  Xem lại
                </Link>
              </Warn>
            </div>
          )}
          <Tasks tasks={tasks} money={money} visitors={visitors} requests={requests} operate={operate} />
          <NotesBoard notes={notes} editable={operate} />
        </div>
        <div className="min-w-0">
          <h2 className="sr-only">Các phòng</h2>
          {/* Máy tính: cao vừa một màn hình, trừ thanh trên cùng, lề và dòng chú thích. Màn hình lớn thì không kéo dài thêm. */}
          <HouseLegend items={legend}>
            <House rooms={rooms} className="lg:min-h-[min(calc(100dvh-7rem),52rem)]">{(r) => <RoomCell room={r} operate={operate} />}</House>
          </HouseLegend>
        </div>
      </div>
    </div>
  );
}

type Room = Awaited<ReturnType<typeof getOverview>>["rooms"][number];
const numberClass = "text-base font-semibold @[17rem]:text-[17px]";
const coverClass = "after:absolute after:inset-0 after:rounded-lg hover:underline";

const TYPE = { SHORT_TERM: "Ngắn hạn", LONG_TERM: "Dài hạn" };

/** Các mục chú thích mà phòng thuộc về. Phòng đặt trước mà chưa dọn thì có cả hai. */
const tagsOf = (r: Room) => [r.reserved && "RESERVED", !(r.reserved && r.state === "READY") && r.state, !!r.stay?.undeclared && "UNDECLARED"].filter((x) => typeof x === "string");

/** Bấm vào phòng: đang có khách hoặc đã đặt trước thì mở booking đó, khách tới hôm nay thì vào bước nhận phòng, trống thì đặt phòng. */
function RoomCell({ room: r, operate }: { room: Room; operate: boolean }) {
  const next = r.next && { ...r.next, href: `/dat-phong/${r.next.bookingId}${operate && r.next.due ? "/nhan-phong" : ""}` };
  const [href, title] = r.stay
    ? [`/dat-phong/${r.stay.bookingId}`, "Xem booking"]
    : next
      ? [next.href, next.due ? "Nhận phòng" : "Xem booking đặt trước"]
      : operate && r.state !== "MAINTENANCE"
        ? [`/dat-phong/moi?phong=${r.id}`, "Đặt phòng này"]
        : [null, ""];
  const state = r.reserved ? RESERVED : ROOM_STATE[r.state];
  const type = r.stay?.type ?? (r.reserved ? next?.type : undefined);
  // Góc phải: ngày trả, ngày khách tới, hoặc ngày mở lại phòng.
  const corner = r.stay
    ? { text: `${r.stay.overdue ? "Quá ngày trả" : "Trả"} ${formatDay(r.stay.checkOutDate)}`, alert: r.stay.overdue }
    : r.reserved && next
      ? { text: next.late ? `Trễ hẹn ${formatDay(next.checkInDate)}` : next.due ? "Đến hôm nay" : `Đến ${formatDay(next.checkInDate)}`, alert: next.late }
      : r.reopens
        ? { text: `Mở lại ${formatDay(r.reopens)}`, alert: false }
        : null;
  return (
    <div data-tags={tagsOf(r).join(" ")} className={cn("@container relative flex min-h-18 transition-opacity min-w-0 flex-1 rounded-lg border px-2 py-1 has-[a:hover]:border-primary", state.card)}>
      {/* Cỡ chữ theo bề rộng của ô: nhỏ trên điện thoại, to dần trên máy tính. */}
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-y-0.5 text-xs @[11.5rem]:text-[13px]/5 @[17rem]:gap-y-1 @[17rem]:text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span>
            {href ? (
              <Link href={href} title={title} className={cn(numberClass, coverClass)}>
                {r.roomNumber}
              </Link>
            ) : (
              <span className={numberClass}>{r.roomNumber}</span>
            )}
            <span className="ml-1.5 text-muted-foreground">
              {r.stay ? (
                <>
                  <span className="hidden @[17rem]:inline">{TYPE[r.stay.type]}, </span>
                  {r.stay.progress}
                </>
              ) : type ? (
                TYPE[type]
              ) : (
                r.roomType
              )}
            </span>
          </span>
          {corner && <span className={corner.alert ? "font-medium text-red-800" : "text-muted-foreground"}>{corner.text}</span>}
        </div>
        <div className="items-center justify-between gap-2 @[11.5rem]:flex">
          {r.stay ? (
            <p className="truncate text-sm font-semibold @[17rem]:text-[15px]" title={r.stay.guestName}>
              {r.stay.guestName}
            </p>
          ) : (
            <p className="flex min-w-0 items-center gap-1.5">
              <span className={cn("size-2 shrink-0 rounded-full", state.dot)} aria-hidden />
              {r.reserved && next ? (
                <span className="truncate text-violet-950" title={`Đã có khách đặt trước: ${next.guestName}`}>
                  Đặt trước: <strong className="font-semibold">{next.guestName}</strong>
                </span>
              ) : (
                <span className="truncate" title={r.blockReason ?? undefined}>
                  <span className="font-medium">{state.label}</span>
                  {r.blockReason && `: ${r.blockReason}`}
                </span>
              )}
            </p>
          )}
          {!!r.stay?.undeclared && (
            <p title="Chưa khai báo lưu trú" className="relative flex shrink-0 items-center gap-1 font-medium text-red-800">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden />
              {/* Ô hẹp vừa thì chỉ còn dấu tam giác, có giải nghĩa ở chú thích dưới ngôi nhà. */}
              <span className="@[11.5rem]:sr-only @[17rem]:not-sr-only">Chưa khai báo</span>
            </p>
          )}
          {r.reserved && r.state === "DIRTY" && <p className="shrink-0 font-medium text-amber-900">Chờ dọn</p>}
        </div>
        {r.stay ? (
          <div className="items-baseline justify-between gap-2 @[11.5rem]:flex">
            <p className="truncate text-muted-foreground">
              {countryName(r.stay.nationality)}, {r.stay.people} người
            </p>
            {r.stay.paying && (
              <p className="shrink-0 font-medium tabular-nums">
                {formatAmount(r.stay.paying.price)}/{r.stay.paying.unit}
              </p>
            )}
          </div>
        ) : (
          <p className="tabular-nums" title={r.tonight.label ? `Giá đêm nay: ${r.tonight.label}` : "Giá đêm nay và giá tháng"}>
            <span className="inline-block font-medium">{formatAmount(r.tonight.price)}/đêm</span>
            <span className="inline-block text-muted-foreground">
              <span className="mx-1 @max-[11.5rem]:hidden">·</span>
              {formatAmount(r.monthlyPrice)}/tháng
            </span>
          </p>
        )}
        {/* Đang có khách hoặc đang khóa: giữ màu cũ, chỉ ghi thêm ai đặt tiếp. */}
        {next && !r.reserved && (
          <Link
            href={next.href}
            title={`Đặt trước: ${next.guestName}, ${TYPE[next.type]}, đến ${formatDay(next.checkInDate)}`}
            className="relative items-baseline justify-between gap-2 text-violet-900 underline-offset-2 hover:underline @[11.5rem]:flex"
          >
            <span className="block truncate font-medium">Đặt trước: {next.guestName}</span>
            <span className={cn("block shrink-0", next.late && "font-semibold text-red-800")}>{next.late ? "trễ hẹn" : next.due ? "hôm nay" : formatDay(next.checkInDate).slice(0, 5)}</span>
          </Link>
        )}
      </div>
    </div>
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

type Task = { key: string; id: number | null; href?: string; room: string; label: string; name: string; urgent: boolean; warn?: boolean; top?: number };

type TasksProps = {
  tasks: Awaited<ReturnType<typeof getTodayTasks>>;
  money: Awaited<ReturnType<typeof getMoneyTasks>>;
  visitors: Awaited<ReturnType<typeof getStayingVisitors>>;
  requests: Awaited<ReturnType<typeof openDataRequests>>;
  operate: boolean;
};

function Tasks({ tasks, money, visitors, requests, operate }: TasksProps) {
  const t = today();
  const items: Task[] = [
    ...tasks.arrivals.map((b) => ({
      key: `a${b.id}`,
      id: b.id,
      href: operate ? `/dat-phong/${b.id}/nhan-phong` : undefined,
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
      href: operate ? "/khach/tam-tru" : undefined,
      room: p.booking.room.roomNumber,
      label: [`Tạm trú ${p.left.label} (${formatDay(p.guest.residencePermitExpiry!)})`, p.leaving && "rời đi trước hạn", p.remindedDay && `đã nhắc ${formatDay(p.remindedDay).slice(0, 5)}`].filter(Boolean).join(", "),
      name: p.guest.fullName,
      urgent: !p.leaving && (p.left.level === "late" || p.left.level === "urgent"),
      warn: !p.leaving && p.left.level === "high",
      // Sát hạn thì lên đầu danh sách.
      top: p.leaving ? 0 : { late: 3, urgent: 2, high: 1, soon: 0, ok: 0 }[p.left.level],
    })),
    ...visitors.map((v) => ({
      key: `v${v.id}`,
      id: null,
      href: "/khach/tham",
      room: v.roomNumber,
      label: `Đến thăm từ ${formatDateTime(v.arrivedAt)}, chưa ghi giờ ra. Ở lại qua đêm thì phải khai báo.`,
      name: v.fullName,
      urgent: true,
    })),
    ...requests.map((r) => ({
      key: `q${r.id}`,
      id: null,
      href: "/khach/du-lieu",
      room: "Chung",
      label: `Yêu cầu "${DATA_REQUEST_KIND[r.kind]}", ${r.ackedAt ? "làm xong" : "báo đã nhận"} ${r.step.late ? `trễ từ ${formatDay(r.step.due)}` : `trước ${formatDay(r.step.due)}`}`,
      name: r.personName,
      urgent: r.step.urgent,
    })),
    ...tasks.ending.map((b) => ({
      key: `e${b.id}`,
      id: b.id,
      href: operate ? `/dat-phong/${b.id}/gia-han` : undefined,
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
      label: m.nextDueDate ? `${m.nextDueDate < t ? "Quá hạn bảo trì" : "Bảo trì ngày"} ${formatDay(m.nextDueDate)}` : jobState(m.assetIssue).full,
      name: m.equipment,
      urgent: !m.nextDueDate || m.nextDueDate <= t,
    })),
  ].sort((a: Task, b: Task) => (b.top ?? 0) - (a.top ?? 0));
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
                  <span className={cn("block text-xs", i.urgent ? "font-semibold text-red-800" : i.warn ? "font-semibold text-orange-800" : "text-muted-foreground")}>{i.label}</span>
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

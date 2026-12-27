import type { Metadata } from "next";
import Link from "next/link";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { MoneyTabs } from "@/components/section-tabs";
import { Chips } from "@/components/tabs";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDay, today } from "@/lib/dates";
import { DEPOSIT_ENTRY, INVOICE_STATUS, PAYMENT_METHOD } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import type { Actor } from "@/lib/permissions";
import { isMonth, monthEnd, monthOf, monthStart } from "@/lib/rent";
import { cn } from "@/lib/utils";
import { listInvoices } from "@/server/invoices";
import { getDebts, listPayments } from "@/server/money";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Thu tiền" };

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ xem?: string; thang?: string }> }) {
  const actor = await requirePage("operate");
  const q = await searchParams;
  const view = q.xem === "phieu" || q.xem === "khoan-thu" ? q.xem : "can-thu";
  const month = isMonth(q.thang) ? q.thang : monthOf(today());
  const debts = await getDebts(actor);
  return (
    <>
      <PageHeader title="Thu chi" />
      <MoneyTabs active="thu-tien" />
      <div className="mb-4">
        <Link href="/thu-tien/chot" className={buttonVariants()}>
          Chốt điện nước và lập phiếu tháng
        </Link>
      </div>
      <Chips
        items={[
          { href: "/thu-tien", label: "Cần thu", active: view === "can-thu", count: debts.filter((d) => d.overdue).length },
          { href: `/thu-tien?xem=phieu&thang=${month}`, label: "Phiếu dài hạn", active: view === "phieu" },
          { href: `/thu-tien?xem=khoan-thu&thang=${month}`, label: "Đã thu", active: view === "khoan-thu" },
        ]}
      />
      {view === "can-thu" ? (
        <Debts debts={debts} />
      ) : (
        <>
          <MonthNav month={month} href={`/thu-tien?xem=${view}&thang=`} />
          {view === "phieu" ? <Invoices actor={actor} month={month} /> : <Payments actor={actor} month={month} />}
        </>
      )}
    </>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
const listClass = "divide-y rounded-xl border bg-card";
const rowClass = "flex items-center gap-3 p-3 text-sm hover:bg-muted/50";

function Line({ href, room, name, detail, amount, urgent, end }: { href: string; room: string; name: string; detail: React.ReactNode; amount: string; urgent?: boolean; end?: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className={rowClass}>
        <span className="w-12 shrink-0 font-semibold">{room}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{name}</span>
          <span className={cn("block text-xs", urgent ? "font-semibold text-red-800" : "text-muted-foreground")}>{detail}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-semibold tabular-nums">{amount}</span>
          {end}
        </span>
      </Link>
    </li>
  );
}

function Debts({ debts }: { debts: Awaited<ReturnType<typeof getDebts>> }) {
  const collect = debts.filter((d) => d.due > 0);
  const refund = debts.filter((d) => d.due < 0);
  const list = (rows: typeof debts) => (
    <ul className={listClass}>
      {rows.map((d) => (
        <Line
          key={d.key}
          href={d.invoiceId ? `/thu-tien/phieu/${d.invoiceId}` : `/dat-phong/${d.bookingId}`}
          room={d.roomNumber}
          name={d.guestName}
          detail={`${d.label} · ${d.overdue ? "Quá hạn" : "Hạn"} ${formatDay(d.dueDate)}`}
          urgent={d.overdue}
          amount={formatVnd(Math.abs(d.due))}
        />
      ))}
    </ul>
  );
  return (
    <>
      {collect.length === 0 ? (
        <Empty>Không còn khoản nào cần thu.</Empty>
      ) : (
        <>
          <p className="mb-3 text-sm">
            Tổng cần thu <strong className="text-lg tabular-nums">{formatVnd(collect.reduce((s, d) => s + d.due, 0))}</strong>
          </p>
          {list(collect)}
        </>
      )}
      {refund.length > 0 && (
        <>
          <h2 className="mt-6 mb-3 font-semibold">Cần hoàn cho khách</h2>
          {list(refund)}
        </>
      )}
    </>
  );
}

async function Invoices({ actor, month }: { actor: Actor; month: string }) {
  const rows = await listInvoices(actor, month);
  if (rows.length === 0) return <Empty>Chưa có phiếu nào của tháng này.</Empty>;
  return (
    <ul className={listClass}>
      {rows.map((i) => (
        <Line
          key={i.id}
          href={`/thu-tien/phieu/${i.id}`}
          room={i.booking.room.roomNumber}
          name={i.booking.primaryGuest.fullName}
          detail={`${i.number} · Hạn ${formatDay(i.dueDate)}`}
          amount={formatVnd(i.total)}
          end={<Badge variant={i.status === "PAID" ? "secondary" : i.status === "VOID" ? "destructive" : "outline"}>{INVOICE_STATUS[i.status]}</Badge>}
        />
      ))}
    </ul>
  );
}

async function Payments({ actor, month }: { actor: Actor; month: string }) {
  const { payments, deposits } = await listPayments(actor, monthStart(month), monthEnd(month));
  const net = payments.reduce((s, p) => (p.voidedAt ? s : s + (p.direction === "IN" ? p.amount : -p.amount)), 0);
  return (
    <>
      {payments.length === 0 ? (
        <Empty>Tháng này chưa ghi khoản thu nào.</Empty>
      ) : (
        <>
          <p className="mb-3 text-sm">
            Thu trừ hoàn <strong className="text-lg tabular-nums">{formatVnd(net)}</strong>
          </p>
          <ul className={listClass}>
            {payments.map((p) => (
              <Line
                key={p.id}
                href={p.invoiceId ? `/thu-tien/phieu/${p.invoiceId}` : `/dat-phong/${p.booking.id}`}
                room={p.booking.room.roomNumber}
                name={p.booking.primaryGuest.fullName}
                detail={[formatDay(p.paidDate), PAYMENT_METHOD[p.method], p.invoice?.number ?? p.booking.code, p.voidedAt && "Đã hủy"].filter(Boolean).join(" · ")}
                amount={`${p.direction === "IN" ? "" : "-"}${formatVnd(p.amount)}`}
              />
            ))}
          </ul>
        </>
      )}
      {deposits.length > 0 && (
        <>
          <h2 className="mt-6 mb-1 font-semibold">Tiền cọc</h2>
          <p className="mb-3 text-sm text-muted-foreground">Cọc là tiền giữ hộ khách, không tính vào doanh thu.</p>
          <ul className={listClass}>
            {deposits.map((d) => (
              <Line
                key={d.id}
                href={`/dat-phong/${d.booking.id}`}
                room={d.booking.room.roomNumber}
                name={d.booking.primaryGuest.fullName}
                detail={[formatDay(d.date), DEPOSIT_ENTRY[d.type], PAYMENT_METHOD[d.method], d.voidedAt && "Đã hủy"].filter(Boolean).join(" · ")}
                amount={`${d.type === "RECEIVED" ? "" : "-"}${formatVnd(d.amount)}`}
              />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

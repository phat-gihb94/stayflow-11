import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PermitReminder } from "@/components/permit-reminder";
import { DeclareTabs } from "@/components/section-tabs";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { countryName } from "@/lib/countries";
import { formatDay } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { listPermits } from "@/server/permits";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Hạn tạm trú" };

type Row = Awaited<ReturnType<typeof listPermits>>[number];

export default async function PermitsPage() {
  const actor = await requirePage("operate");
  const rows = await listPermits(actor);
  return (
    <>
      <PageHeader title="Khai báo & tạm trú">Khách nước ngoài đang ở và sắp đến. Hạn lấy theo dấu nhập cảnh, bấm tên khách để sửa.</PageHeader>
      <DeclareTabs actor={actor} active="tam-tru" />
      {rows.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Không có khách nước ngoài nào đang ở hoặc sắp đến.</p>}
      <Group title="Đang ở" rows={rows.filter((r) => r.inHouse)} />
      <Group title="Sắp đến" rows={rows.filter((r) => !r.inHouse)} />
    </>
  );
}

function Group({ title, rows }: { title: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="mb-7">
      <h2 className="mb-3 font-semibold">
        {title} ({rows.length})
      </h2>
      <ul className="divide-y rounded-xl border bg-card">
        {rows.map((r) => (
          <li key={r.id} className={cn("p-3 text-sm", r.remind && TINT[r.left!.level])}>
            <div className="flex items-start gap-3">
            <Link href={`/dat-phong/${r.booking.id}`} className="w-14 shrink-0 font-semibold text-primary underline-offset-4 hover:underline">
              {r.booking.room.roomNumber}
            </Link>
            <div className="min-w-0 flex-1">
              <Link href={`/khach/${r.guest.id}`} className="block truncate font-medium text-primary underline-offset-4 hover:underline">
                {r.guest.fullName}
              </Link>
              <p className="text-xs text-muted-foreground">
                {countryName(r.guest.nationality)} · {formatDay(r.booking.checkInDate)} đến {formatDay(r.booking.checkOutDate)}
              </p>
              {r.conflict && <p className="mt-1 text-xs font-semibold text-amber-900">{r.conflict}</p>}
            </div>
            <Left row={r} />
            </div>
            <Remind row={r} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const TINT = { ok: "", soon: "", high: "bg-orange-50", urgent: "bg-red-50", late: "bg-red-100" };

/** Chỉ nhắc khách đang ở và đã vào mốc nhắc trong Cấu hình. */
function Remind({ row: r }: { row: Row }) {
  if (!r.inHouse || !r.left || r.left.level === "ok") return null;
  return (
    <div className="mt-2 pl-17">
      <div className="flex flex-wrap gap-2">
        {r.leaving && <Badge variant="secondary">Rời đi trước hạn</Badge>}
        {r.remind && <Badge variant="destructive">Cần nhắc khách</Badge>}
        {r.reminded && (
          <Badge variant="outline">
            Đã nhắc {formatDay(r.reminded.day).slice(0, 5)}, {r.reminded.by}
          </Badge>
        )}
      </div>
      <details>
        <summary className={buttonVariants({ variant: "outline", size: "sm", className: "mt-2 mb-1 w-fit cursor-pointer" })}>Nhắc khách</summary>
        <PermitReminder key={r.message} id={r.id} message={r.message} email={r.guest.email} />
      </details>
    </div>
  );
}

function Left({ row: { left, guest, inHouse } }: { row: Row }) {
  if (!left)
    return <p className={cn("max-w-24 shrink-0 text-right sm:max-w-none", inHouse ? "font-semibold text-red-800" : "text-muted-foreground")}>{inHouse ? "Chưa nhập hạn" : "Nhập khi khách đến"}</p>;
  return (
    <div className="max-w-24 shrink-0 text-right sm:max-w-none">
      <p className={cn("font-semibold first-letter:uppercase", { ok: "", soon: "text-amber-900", high: "text-orange-800", urgent: "text-red-800", late: "text-red-900" }[left.level])}>{left.label}</p>
      <p className="text-xs text-muted-foreground">
        {formatDay(guest.residencePermitExpiry!)}
        {guest.residencePermitType && ` · ${guest.residencePermitType}`}
      </p>
    </div>
  );
}

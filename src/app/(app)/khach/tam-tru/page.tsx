import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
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
      <PageHeader title="Hạn tạm trú">Khách nước ngoài đang ở và sắp đến. Hạn lấy theo dấu nhập cảnh, bấm tên khách để sửa.</PageHeader>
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
          <li key={r.id} className="flex items-start gap-3 p-3 text-sm">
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
          </li>
        ))}
      </ul>
    </section>
  );
}

function Left({ row: { left, guest, inHouse } }: { row: Row }) {
  if (!left)
    return <p className={cn("max-w-24 shrink-0 text-right sm:max-w-none", inHouse ? "font-semibold text-red-800" : "text-muted-foreground")}>{inHouse ? "Chưa nhập hạn" : "Nhập khi khách đến"}</p>;
  return (
    <div className="max-w-24 shrink-0 text-right sm:max-w-none">
      <p className={cn("font-semibold first-letter:uppercase", left.level === "late" ? "text-red-800" : left.level === "soon" ? "text-amber-900" : "")}>{left.label}</p>
      <p className="text-xs text-muted-foreground">
        {formatDay(guest.residencePermitExpiry!)}
        {guest.residencePermitType && ` · ${guest.residencePermitType}`}
      </p>
    </div>
  );
}

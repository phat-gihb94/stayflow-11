import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuestFile } from "@/components/guest-file";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { StatusBadge } from "@/components/status-badge";
import { countryName } from "@/lib/countries";
import { formatDay } from "@/lib/dates";
import { getGuest } from "@/server/guests";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Khách" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const g = await getGuest(actor, Number((await params).id));
  if (!g) notFound();
  const lived = g.stays.filter((x) => x.rooms.length > 0);
  const nights = lived.flatMap((x) => x.rooms).reduce((n, r) => n + r.nights, 0);
  return (
    <>
      <PageHeader title={g.fullName}>{countryName(g.nationality)}</PageHeader>
      <div className="space-y-5">
        <GuestFile guest={g} />

        <p className="text-sm">
          <Link href={`/khach/du-lieu?khach=${g.id}`} className="font-medium text-primary underline-offset-4 hover:underline">
            Khách yêu cầu xem, sửa hoặc xóa dữ liệu
          </Link>
        </p>

        <Section title="Lịch sử ở">
          {g.stays.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có booking.</p>
          ) : (
            <>
              {lived.length > 0 && (
                <p className="mb-2 text-sm font-medium">
                  Đã ở {lived.length} lần, tổng {nights} đêm, gần nhất {lived[0].rooms.at(-1)!.roomNumber}
                </p>
              )}
              <ul className="divide-y">
                {g.stays.map((x) => (
                  <li key={x.key}>
                    <Link href={`/dat-phong/${x.bookingId}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:underline">
                      <span>
                        {x.rooms.length > 0 ? (
                          x.rooms.map((r) => (
                            <span key={`${r.roomNumber}${r.from}`} className="block">
                              <span className="font-medium">{r.roomNumber}</span> · {formatDay(r.from)} đến {r.current ? "nay" : formatDay(r.to)} · {r.nights} đêm
                            </span>
                          ))
                        ) : (
                          <>
                            <span className="font-medium">{x.roomNumber}</span> · {formatDay(x.checkInDate)} đến {formatDay(x.checkOutDate)}
                          </>
                        )}
                      </span>
                      <StatusBadge status={x.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      </div>
    </>
  );
}

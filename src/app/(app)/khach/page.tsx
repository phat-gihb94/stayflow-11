import type { Metadata } from "next";
import Link from "next/link";
import { deletePhotosAction } from "@/app/stay-actions";
import { ExpiredPhotos } from "@/components/expired-photos";
import { PageHeader } from "@/components/page-header";
import { SearchBox } from "@/components/search-box";
import { GuestTabs } from "@/components/section-tabs";
import { Badge } from "@/components/ui/badge";
import { countryName } from "@/lib/countries";
import { formatDay } from "@/lib/dates";
import { ID_TYPE } from "@/lib/labels";
import { guestsWithExpiredPhotos, listInHouse, searchGuests } from "@/server/guests";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Khách" };
const linkClass = "text-primary underline-offset-4 hover:underline";
const columns = "md:grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.3fr)] md:gap-3";

export default async function GuestsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const actor = await requirePage("operate");
  const { q = "" } = await searchParams;
  const [rooms, everyone, expired, all] = await Promise.all([listInHouse(actor, q), searchGuests(actor, q, 150), guestsWithExpiredPhotos(actor), listInHouse(actor)]);
  const inside = new Set(all.flatMap((r) => r.guests.map((g) => g.id)));
  const others = everyone.filter((g) => !inside.has(g.id));
  const people = rooms.reduce((n, r) => n + r.guests.length, 0);
  return (
    <>
      <PageHeader title="Khách">Khách mới được thêm khi bạn tạo booking.</PageHeader>
      <GuestTabs active="dang-o" />
      <SearchBox action="/khach" q={q} placeholder="Số phòng, tên, SĐT hoặc số giấy tờ" />
      {!q && (
        <ExpiredPhotos
          action={deletePhotosAction}
          people={expired.map((g) => ({
            id: g.id,
            plainName: g.fullName,
            name: (
              <Link href={`/khach/${g.id}`} className="underline-offset-4 hover:underline">
                {g.fullName}
              </Link>
            ),
          }))}
        />
      )}
      <h2 className="mb-3 font-semibold">
        Đang ở ({people} người, {rooms.length} phòng)
      </h2>
      {rooms.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">{q ? "Không có khách đang ở nào khớp." : "Chưa có khách nào đang ở."}</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card text-sm">
          <div className="hidden border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground md:flex md:gap-3" aria-hidden>
            <span className="w-24 shrink-0">Phòng</span>
            <span className={`flex-1 ${columns}`}>
              <span>Tên khách</span>
              <span>Nước</span>
              <span>Hộ chiếu, CCCD</span>
            </span>
          </div>
          <ul className="divide-y">
            {rooms.map((r) => (
              <li key={r.bookingId} className="flex gap-3 p-3">
                <div className="w-16 shrink-0 md:w-24">
                  <Link href={`/dat-phong/${r.bookingId}`} title="Xem booking" className={`text-lg leading-tight font-semibold ${linkClass}`}>
                    {r.roomNumber}
                  </Link>
                  <p className="text-xs text-muted-foreground">Trả {formatDay(r.checkOutDate).slice(0, 5)}</p>
                </div>
                <ul className="min-w-0 flex-1 divide-y">
                  {r.guests.map((g) => (
                    <li key={g.id} className={`py-2 first:pt-0.5 last:pb-0.5 ${columns}`}>
                      <Link href={`/khach/${g.id}`} title="Xem hồ sơ" className={`block font-medium break-words ${linkClass}`}>
                        {g.fullName}
                      </Link>
                      <span className="block text-muted-foreground md:text-foreground">{countryName(g.nationality)}</span>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {g.idNumber ? (
                          <span className="tabular-nums">
                            <span className="text-muted-foreground">{ID_TYPE[g.idType]}</span> {g.idNumber}
                          </span>
                        ) : (
                          <span className="font-semibold text-red-800">Chưa nhập</span>
                        )}
                        {!g.hasPhoto && <Badge variant="outline">Thiếu ảnh</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}

      <h2 className="mt-7 mb-1 font-semibold">Khách khác</h2>
      <p className="mb-3 text-sm text-muted-foreground">Khách sắp đến và khách đã rời đi.</p>
      {others.length === 0 ? (
        <p className="py-4 text-sm text-muted-foreground">Không có khách nào.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {others.map((g) => (
            <li key={g.id}>
              <Link href={`/khach/${g.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{g.fullName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[countryName(g.nationality), g.idNumber, g.phone].filter(Boolean).join(" · ")}</span>
                </span>
                {!(g.hasPhoto && g.idNumber) && <Badge variant="outline">Thiếu giấy tờ</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {everyone.length === 150 && <p className="mt-3 text-sm text-muted-foreground">Chỉ hiện các khách mới nhất. Dùng ô tìm để thấy khách khác.</p>}
    </>
  );
}

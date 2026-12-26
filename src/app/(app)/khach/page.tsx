import type { Metadata } from "next";
import Link from "next/link";
import { deletePhotosAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { SearchBox } from "@/components/search-box";
import { Badge } from "@/components/ui/badge";
import { countryName } from "@/lib/countries";
import { guestsWithExpiredPhotos, searchGuests } from "@/server/guests";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Khách" };

export default async function GuestsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const actor = await requirePage("operate");
  const { q = "" } = await searchParams;
  const [guests, expired] = await Promise.all([searchGuests(actor, q), guestsWithExpiredPhotos(actor)]);
  return (
    <>
      <PageHeader title="Khách">Khách mới được thêm khi bạn tạo booking.</PageHeader>
      <SearchBox action="/khach" q={q} placeholder="Tên, SĐT hoặc số giấy tờ" />
      {expired.length > 0 && !q && (
        <section className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <h2 className="font-semibold">Ảnh giấy tờ đã quá thời hạn giữ</h2>
          <ul className="mt-2 divide-y divide-amber-200">
            {expired.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2">
                <Link href={`/khach/${g.id}`} className="min-w-0 truncate font-medium underline-offset-4 hover:underline">
                  {g.fullName}
                </Link>
                <ActionForm action={deletePhotosAction} confirmText={`Xóa ảnh giấy tờ của ${g.fullName}? Bản đã sao lưu trước đó vẫn còn trong bản sao lưu.`}>
                  <input type="hidden" name="id" value={g.id} />
                  <SubmitButton variant="outline" size="sm">
                    Xóa ảnh
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}
      {guests.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Không tìm thấy khách nào.</p>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {guests.map((g) => (
            <li key={g.id}>
              <Link href={`/khach/${g.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{g.fullName}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[countryName(g.nationality), g.idNumber, g.phone].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {!(g.hasPhoto && g.idNumber) && <Badge variant="outline">Thiếu giấy tờ</Badge>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {guests.length === 100 && <p className="mt-3 text-sm text-muted-foreground">Chỉ hiện 100 khách mới nhất. Dùng ô tìm để thấy khách khác.</p>}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deletePhotosAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CountryOptions } from "@/components/country-options";
import { GuestEditor } from "@/components/guest-editor";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { StatusBadge } from "@/components/status-badge";
import { countryName } from "@/lib/countries";
import { formatDay, today } from "@/lib/dates";
import { getGuest } from "@/server/guests";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Khách" };

export default async function GuestPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const g = await getGuest(actor, Number((await params).id));
  if (!g) notFound();
  const photos = [
    ["truoc", g.hasFront, "Mặt trước"],
    ["sau", g.hasBack, "Mặt sau"],
  ] as const;
  return (
    <>
      <PageHeader title={g.fullName}>{countryName(g.nationality)}</PageHeader>
      <div className="space-y-5">
        <GuestEditor
          guest={{
            id: g.id,
            version: g.version,
            hasFront: g.hasFront,
            hasBack: g.hasBack,
            fullName: g.fullName,
            gender: g.gender ?? "",
            dateOfBirth: g.dateOfBirth ?? "",
            nationality: g.nationality,
            idType: g.idType,
            idNumber: g.idNumber,
            residencePermitType: g.residencePermitType,
            residencePermitExpiry: g.residencePermitExpiry ?? "",
            phone: g.phone,
            email: g.email,
            licensePlate: g.licensePlate,
            notes: g.notes,
          }}
          today={today()}
          countryOptions={<CountryOptions />}
          photos={{
            view: (g.hasFront || g.hasBack) && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                {photos.map(
                  ([side, has, label]) =>
                    has && (
                      <a key={side} href={`/api/giay-to/${g.id}/${side}?v=${g.version}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border">
                        {/* Ảnh riêng tư, không đi qua bộ tối ưu ảnh của Next để khỏi bị lưu lại. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`/api/giay-to/${g.id}/${side}?v=${g.version}`} alt={`${label} giấy tờ của ${g.fullName}`} className="max-h-72 w-full object-contain" />
                      </a>
                    ),
                )}
              </div>
            ),
            remove: (g.hasFront || g.hasBack) && (
              <ActionForm action={deletePhotosAction} confirmText={`Xóa ảnh giấy tờ của ${g.fullName}?`} className="mt-3 border-t pt-3">
                <input type="hidden" name="id" value={g.id} />
                <SubmitButton variant="destructive" size="sm">
                  Xóa ảnh
                </SubmitButton>
              </ActionForm>
            ),
          }}
        />

        <Section title="Lịch sử ở">
          {g.stays.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có booking.</p>
          ) : (
            <ul className="divide-y">
              {g.stays.map(({ id, booking: b }) => (
                <li key={id}>
                  <Link href={`/dat-phong/${b.id}`} className="flex items-center justify-between gap-3 py-2.5 text-sm hover:underline">
                    <span>
                      <span className="font-medium">{b.room.roomNumber}</span> · {formatDay(b.checkInDate)} đến {formatDay(b.checkOutDate)}
                    </span>
                    <StatusBadge status={b.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </>
  );
}

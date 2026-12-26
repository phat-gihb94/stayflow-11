import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deletePhotosAction, savePhotosAction, updateGuestAction } from "@/app/stay-actions";
import { ActionForm, FileField, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { CountryOptions } from "@/components/country-options";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { StatusBadge } from "@/components/status-badge";
import { countryName } from "@/lib/countries";
import { formatDay, today } from "@/lib/dates";
import { GENDER, ID_TYPE } from "@/lib/labels";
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
        <Section title="Ảnh giấy tờ" description="Chỉ quản lý và người được ủy quyền xem được. Vị trí chụp trong ảnh được xóa khi lưu.">
          {(g.hasFront || g.hasBack) && (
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
          )}
          <ActionForm action={savePhotosAction} resetOnSuccess className="space-y-2">
            <input type="hidden" name="id" value={g.id} />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <FileField name="front" label={g.hasFront ? "Thay mặt trước" : "Hộ chiếu, hoặc mặt trước CCCD"} accept="image/jpeg,image/png,image/webp" />
              <FileField name="back" label={g.hasBack ? "Thay mặt sau" : "Trang visa, hoặc mặt sau CCCD"} accept="image/jpeg,image/png,image/webp" />
            </div>
            <SubmitButton variant="outline">Lưu ảnh</SubmitButton>
          </ActionForm>
          {(g.hasFront || g.hasBack) && (
            <ActionForm action={deletePhotosAction} confirmText={`Xóa ảnh giấy tờ của ${g.fullName}?`} className="mt-3 border-t pt-3">
              <input type="hidden" name="id" value={g.id} />
              <SubmitButton variant="destructive" size="sm">
                Xóa ảnh
              </SubmitButton>
            </ActionForm>
          )}
        </Section>

        <Section title="Thông tin">
          <ActionForm key={g.version} action={updateGuestAction} className="space-y-2">
            <input type="hidden" name="id" value={g.id} />
            <input type="hidden" name="version" value={g.version} />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
              <TextField name="fullName" label="Họ tên" hint="Như trên hộ chiếu hoặc CCCD." defaultValue={g.fullName} required />
              <SelectField name="gender" label="Giới tính" defaultValue={g.gender ?? ""}>
                <option value="">Chưa rõ</option>
                {Object.entries(GENDER).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <TextField name="dateOfBirth" label="Ngày sinh" type="date" max={today()} defaultValue={g.dateOfBirth ?? ""} />
              <SelectField name="nationality" label="Quốc tịch" defaultValue={g.nationality} required>
                <CountryOptions />
              </SelectField>
              <SelectField name="idType" label="Loại giấy tờ" defaultValue={g.idType}>
                {Object.entries(ID_TYPE).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </SelectField>
              <TextField name="idNumber" label="Số giấy tờ" defaultValue={g.idNumber} autoComplete="off" autoCapitalize="characters" />
              <TextField name="residencePermitType" label="Loại tạm trú" hint="Khách nước ngoài. VD: thị thực, miễn thị thực." defaultValue={g.residencePermitType} />
              <TextField name="residencePermitExpiry" label="Được tạm trú đến" hint="Khách nước ngoài. Xem dấu nhập cảnh." type="date" defaultValue={g.residencePermitExpiry ?? ""} />
              <TextField name="phone" label="Số điện thoại" type="tel" defaultValue={g.phone} autoComplete="off" />
              <TextField name="email" label="Email" type="email" defaultValue={g.email} autoComplete="off" />
              <TextField name="licensePlate" label="Biển số xe" defaultValue={g.licensePlate} autoComplete="off" />
            </div>
            <TextareaField name="notes" label="Ghi chú" defaultValue={g.notes} />
            <SubmitButton>Lưu thông tin</SubmitButton>
          </ActionForm>
        </Section>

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

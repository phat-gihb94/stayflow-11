import { deletePhotosAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { CountryOptions } from "@/components/country-options";
import { GuestEditor } from "@/components/guest-editor";
import { PaperPhotos } from "@/components/paper-photos";
import { today } from "@/lib/dates";
import type { getGuest } from "@/server/guests";

type Guest = NonNullable<Awaited<ReturnType<typeof getGuest>>>;

/** Ảnh giấy tờ và thông tin của một khách, dùng ở hồ sơ khách và ở bước nhận phòng. */
export function GuestFile({ guest: g }: { guest: Guest }) {
  const hasPhoto = g.hasFront || g.hasBack;
  return (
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
        idIssueDate: g.idIssueDate ?? "",
        idIssuePlace: g.idIssuePlace,
        idExpiry: g.idExpiry ?? "",
        permanentAddress: g.permanentAddress,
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
        view: hasPhoto && <PaperPhotos base={`/api/giay-to/${g.id}`} version={g.version} hasFront={g.hasFront} hasBack={g.hasBack} name={g.fullName} />,
        remove: hasPhoto && (
          <ActionForm action={deletePhotosAction} confirmText={`Xóa ảnh giấy tờ của ${g.fullName}?`} className="mt-3 border-t pt-3">
            <input type="hidden" name="id" value={g.id} />
            <SubmitButton variant="destructive" size="sm">
              Xóa ảnh
            </SubmitButton>
          </ActionForm>
        ),
      }}
    />
  );
}

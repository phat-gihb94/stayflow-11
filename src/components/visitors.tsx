import { deleteVisitorPhotosAction, saveVisitorPhotosAction, visitorLeftAction } from "@/app/ops-actions";
import { ActionForm, FileField, SubmitButton } from "@/components/action-form";
import { PaperPhotos } from "@/components/paper-photos";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/dates";
import { ID_TYPE } from "@/lib/labels";

const IMAGES = "image/jpeg,image/png,image/webp";

type Visitor = { id: number; fullName: string; idType: keyof typeof ID_TYPE; idNumber: string; phone: string; notes: string; arrivedAt: Date; leftAt: Date | null; hasFront: boolean; hasBack: boolean };

export function VisitorRow({ v, place }: { v: Visitor; place?: React.ReactNode }) {
  const photo = v.hasFront || v.hasBack;
  return (
    <li className="p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-medium">
            {v.fullName}
            {place && <span className="font-normal text-muted-foreground"> · {place}</span>}
          </p>
          <p className="text-xs text-muted-foreground">{[`${ID_TYPE[v.idType]} ${v.idNumber}`, v.phone, v.notes].filter(Boolean).join(" · ")}</p>
          <p className="text-xs text-muted-foreground">
            Vào {formatDateTime(v.arrivedAt)}
            {v.leftAt && `, ra ${formatDateTime(v.leftAt)}`}
          </p>
        </div>
        {!photo && <Badge variant="outline">Thiếu ảnh</Badge>}
        {!v.leftAt && (
          <ActionForm action={visitorLeftAction}>
            <input type="hidden" name="id" value={v.id} />
            <SubmitButton variant="outline" size="sm">
              Đã ra về
            </SubmitButton>
          </ActionForm>
        )}
      </div>
      <details>
        <summary className="inline-block cursor-pointer py-1.5 text-xs font-medium text-primary underline-offset-4 hover:underline">{photo ? "Xem ảnh giấy tờ" : "Thêm ảnh giấy tờ"}</summary>
        <div className="pt-2">
          {photo && <PaperPhotos base={`/api/giay-to-tham/${v.id}`} hasFront={v.hasFront} hasBack={v.hasBack} name={v.fullName} />}
          <ActionForm action={saveVisitorPhotosAction} resetOnSuccess className="space-y-2">
            <input type="hidden" name="id" value={v.id} />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <FileField name="front" label={v.hasFront ? "Thay mặt trước" : "Mặt trước hoặc trang có ảnh"} accept={IMAGES} />
              <FileField name="back" label={v.hasBack ? "Thay mặt sau" : "Mặt sau"} accept={IMAGES} />
            </div>
            <SubmitButton variant="outline" size="sm">
              Lưu ảnh
            </SubmitButton>
          </ActionForm>
          {photo && (
            <ActionForm action={deleteVisitorPhotosAction} confirmText={`Xóa ảnh giấy tờ của ${v.fullName}?`} className="mt-3">
              <input type="hidden" name="id" value={v.id} />
              <SubmitButton variant="destructive" size="sm">
                Xóa ảnh
              </SubmitButton>
            </ActionForm>
          )}
        </div>
      </details>
    </li>
  );
}

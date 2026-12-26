import { addVisitorAction, visitorLeftAction } from "@/app/ops-actions";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { formatDateTime } from "@/lib/dates";
import { ID_TYPE } from "@/lib/labels";

export function VisitorForm({ children }: { children: React.ReactNode }) {
  return (
    <ActionForm action={addVisitorAction} resetOnSuccess className="space-y-2">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {children}
        <TextField name="fullName" label="Họ tên người đến thăm" maxLength={100} autoComplete="off" required />
        <SelectField name="idType" label="Loại giấy tờ" defaultValue="CCCD">
          {Object.entries(ID_TYPE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField name="idNumber" label="Số giấy tờ" maxLength={30} autoComplete="off" required />
        <TextField name="phone" label="Số điện thoại" inputMode="tel" maxLength={30} autoComplete="off" />
        <TextField name="notes" label="Ghi chú" maxLength={300} autoComplete="off" />
      </div>
      <SubmitButton>Ghi giờ vào</SubmitButton>
    </ActionForm>
  );
}

type Visitor = { id: number; fullName: string; idType: keyof typeof ID_TYPE; idNumber: string; phone: string; notes: string; arrivedAt: Date; leftAt: Date | null };

export function VisitorRow({ v, place }: { v: Visitor; place?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3 text-sm">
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
      {!v.leftAt && (
        <ActionForm action={visitorLeftAction}>
          <input type="hidden" name="id" value={v.id} />
          <SubmitButton variant="outline" size="sm">
            Đã ra về
          </SubmitButton>
        </ActionForm>
      )}
    </li>
  );
}

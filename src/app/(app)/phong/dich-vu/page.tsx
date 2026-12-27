import type { Metadata } from "next";
import { addServiceAction, updateServiceAction } from "@/app/money-actions";
import { ActionForm, CheckField, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { RoomTabs } from "@/components/room-tabs";
import { Section } from "@/components/section";
import { Badge } from "@/components/ui/badge";
import { SERVICE_UNIT } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { listServices, type ServiceItem } from "@/server/services";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Bảng giá dịch vụ" };

export default async function ServicesPage() {
  const actor = await requirePage("operate");
  const services = await listServices(actor);
  return (
    <>
      <PageHeader title="Phòng và giá">Dịch vụ bán kèm như thuê xe, giặt ủi, nước uống. Khi khách dùng, vào booking, chọn dịch vụ và nhập số lượng, app tự nhân tiền vào phiếu.</PageHeader>
      <RoomTabs active="dich-vu" />
      <div className="space-y-5">
        <Section title={`Bảng giá (${services.length})`} description="Đổi giá chỉ áp dụng cho lần ghi sau, khoản đã ghi giữ giá cũ.">
          {services.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có dịch vụ nào. Thêm dịch vụ đầu tiên ở ô bên dưới.</p>
          ) : (
            <ul className="divide-y">
              {services.map((s) => (
                <li key={s.id}>
                  <details>
                    <summary className="flex cursor-pointer items-center justify-between gap-3 py-3 text-sm hover:text-primary">
                      <span className="min-w-0">
                        <span className="font-medium">{s.name}</span>
                        {s.nameEn && <span className="block text-xs text-muted-foreground">{s.nameEn}</span>}
                      </span>
                      <span className="flex shrink-0 items-center gap-3 tabular-nums">
                        {!s.isActive && <Badge variant="outline">Ngừng bán</Badge>}
                        {formatVnd(s.price)}/{SERVICE_UNIT[s.unit][0]}
                      </span>
                    </summary>
                    <ActionForm key={s.version} action={updateServiceAction} className="space-y-2 pb-4">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="version" value={s.version} />
                      <Fields s={s} />
                      <CheckField name="selling" label="Đang bán. Bỏ tick thì không hiện khi ghi dịch vụ cho khách." defaultChecked={s.isActive} />
                      <SubmitButton variant="outline">Lưu</SubmitButton>
                    </ActionForm>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Thêm dịch vụ">
          <ActionForm action={addServiceAction} resetOnSuccess className="space-y-2">
            <Fields />
            <SubmitButton>Thêm vào bảng giá</SubmitButton>
          </ActionForm>
        </Section>
      </div>
    </>
  );
}

const Fields = ({ s }: { s?: ServiceItem }) => (
  <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
    <TextField name="name" label="Tên dịch vụ" maxLength={80} autoComplete="off" defaultValue={s?.name} required />
    <TextField name="nameEn" label="Tên tiếng Anh" hint="In trên phiếu của khách nước ngoài." maxLength={80} autoComplete="off" defaultValue={s?.nameEn} />
    <SelectField name="unit" label="Đơn vị" defaultValue={s?.unit ?? "TURN"}>
      {Object.entries(SERVICE_UNIT).map(([k, [vi]]) => (
        <option key={k} value={k}>
          {vi}
        </option>
      ))}
    </SelectField>
    <MoneyField name="price" label="Giá mỗi đơn vị (₫)" defaultValue={s && formatAmount(s.price)} required />
  </div>
);

import type { Metadata } from "next";
import { blockRoomAction, unblockRoomAction, updateRoomAction } from "@/app/stay-actions";
import { ActionForm, MoneyField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { Tabs } from "@/components/tabs";
import { formatDay, today } from "@/lib/dates";
import { formatAmount, formatVnd } from "@/lib/money";
import { listRooms } from "@/server/rooms";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Phòng và giá" };
const summaryClass = "cursor-pointer py-2.5 text-sm font-medium text-primary underline-offset-4 hover:underline";

export default async function RoomsPage() {
  const actor = await requirePage("operate");
  const rooms = await listRooms(actor);
  const t = today();
  return (
    <>
      <PageHeader title="Phòng và giá">Đổi giá ở đây chỉ áp dụng cho booking tạo từ bây giờ.</PageHeader>
      <Tabs
        items={[
          { href: "/phong", label: "Các phòng", active: true },
          { href: "/phong/gia", label: "Giá lễ, cao điểm", active: false },
        ]}
      />
      <div className="space-y-3">
        {rooms.map((r) => (
          <section key={r.id} className="rounded-xl border bg-card p-4">
            <h2 className="font-semibold">
              {r.roomNumber}{" "}
              <span className="text-sm font-normal text-muted-foreground">
                {r.roomType}, {r.maxGuests} người{r.doorCode && ` · Mã cửa ${r.doorCode}`}
              </span>
            </h2>
            <p className="mt-1 text-sm">
              {formatVnd(r.dailyPrice)}/đêm · Cuối tuần {formatVnd(r.weekendPrice)} · {formatVnd(r.monthlyPrice)}/tháng
            </p>
            {r.blocks.map((b) => (
              <div key={b.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-950">
                <p>
                  {b.startDate <= t ? "Đang khóa" : `Khóa từ ${formatDay(b.startDate)}`}, mở lại {formatDay(b.endDate)}. {b.reason}
                </p>
                <ActionForm action={unblockRoomAction} confirmText={`Mở lại phòng ${r.roomNumber}?`}>
                  <input type="hidden" name="id" value={b.id} />
                  <SubmitButton variant="outline" size="sm">
                    Mở lại
                  </SubmitButton>
                </ActionForm>
              </div>
            ))}
            <div className="mt-2 divide-y border-t">
              <details>
                <summary className={summaryClass}>Sửa phòng</summary>
                <ActionForm key={r.version} action={updateRoomAction} className="space-y-2 pb-3">
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="version" value={r.version} />
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
                    <TextField name="roomNumber" label="Số phòng" defaultValue={r.roomNumber} required />
                    <TextField name="floor" label="Tầng" type="number" min={0} max={50} defaultValue={r.floor} required />
                    <TextField name="roomType" label="Loại phòng" defaultValue={r.roomType} required />
                    <TextField name="maxGuests" label="Tối đa (người)" type="number" min={1} max={20} defaultValue={r.maxGuests} required />
                    <MoneyField name="dailyPrice" label="Ngày thường (₫)" defaultValue={formatAmount(r.dailyPrice)} required />
                    <MoneyField name="weekendPrice" label="Cuối tuần (₫)" defaultValue={formatAmount(r.weekendPrice)} required />
                    <MoneyField name="monthlyPrice" label="Theo tháng (₫)" defaultValue={formatAmount(r.monthlyPrice)} required />
                    <TextField name="doorCode" label="Mã cửa" defaultValue={r.doorCode} autoComplete="off" />
                  </div>
                  <TextareaField name="notes" label="Ghi chú" defaultValue={r.notes} rows={2} />
                  <SubmitButton>Lưu phòng</SubmitButton>
                </ActionForm>
              </details>
              <details>
                <summary className={summaryClass}>Khóa phòng để bảo trì</summary>
                <ActionForm action={blockRoomAction} resetOnSuccess className="space-y-2 pb-3">
                  <input type="hidden" name="roomId" value={r.id} />
                  <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
                    <TextField name="startDate" label="Khóa từ ngày" type="date" defaultValue={t} required />
                    <TextField name="endDate" label="Mở lại ngày" hint="Khách nhận phòng được từ ngày này." type="date" required />
                    <TextField name="reason" label="Lý do" autoComplete="off" required />
                  </div>
                  <SubmitButton>Khóa phòng</SubmitButton>
                </ActionForm>
              </details>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

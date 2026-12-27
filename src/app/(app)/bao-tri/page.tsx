import type { Metadata } from "next";
import Link from "next/link";
import { addLostItemAction, addMaintenanceAction, cancelMaintenanceAction, completeMaintenanceAction, returnLostItemAction } from "@/app/ops-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { CareTabs } from "@/components/section-tabs";
import { Section } from "@/components/section";
import { jobState } from "@/lib/assets";
import { formatDateTime, formatDay, today } from "@/lib/dates";
import { formatVnd } from "@/lib/money";
import { cn } from "@/lib/utils";
import { roomOptions } from "@/server/bookings";
import { listLostItems, listMaintenance } from "@/server/maintenance";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Bảo trì" };

type Rooms = Awaited<ReturnType<typeof roomOptions>>;
const listClass = "divide-y rounded-xl border bg-card";

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ xem?: string; phong?: string }> }) {
  const actor = await requirePage("operate");
  const { xem, phong } = await searchParams;
  const lost = xem === "do-that-lac";
  const [rooms, jobs, items] = await Promise.all([roomOptions(actor), listMaintenance(actor), listLostItems(actor)]);
  return (
    <>
      <PageHeader title="Dọn phòng & bảo trì" />
      <CareTabs actor={actor} active={lost ? "do-that-lac" : "bao-tri"} />
      {lost ? <LostItems items={items} rooms={rooms} /> : <Jobs {...jobs} rooms={rooms} report={rooms.find((r) => String(r.id) === phong)} />}
    </>
  );
}

function RoomSelect({ rooms, common, selected = "" }: { rooms: Rooms; common?: boolean; selected?: number | "" }) {
  return (
    <SelectField name="roomId" label="Phòng" defaultValue={selected} required={!common}>
      <option value="">{common ? "Khu vực chung" : "Chọn phòng"}</option>
      {rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.roomNumber}
        </option>
      ))}
    </SelectField>
  );
}

function Jobs({ pending, done, rooms, report }: Awaited<ReturnType<typeof listMaintenance>> & { rooms: Rooms; report?: Rooms[number] }) {
  const t = today();
  return (
    <div className="space-y-6">
      <Section title={report ? `Báo hỏng ở ${report.roomNumber}` : "Thêm việc"} description="Để trống ngày nếu đồ đang hỏng và cần sửa ngay. Nếu không cho khách ở được, hãy khóa phòng ở mục Phòng và giá.">
        <ActionForm key={report?.id} action={addMaintenanceAction} resetOnSuccess className="space-y-2">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <TextField name="equipment" label={report ? "Đồ bị hỏng" : "Thiết bị hoặc việc"} maxLength={100} autoComplete="off" autoFocus={!!report} required />
            <RoomSelect rooms={rooms} common selected={report?.id} />
            <TextField name="nextDueDate" label="Ngày cần làm" type="date" />
            <TextField name="intervalDays" label="Lặp lại sau (ngày)" type="number" min={7} max={1825} inputMode="numeric" hint="Ví dụ 90 cho vệ sinh máy lạnh. Để trống nếu làm một lần." />
            <TextField name="description" label="Mô tả" maxLength={500} autoComplete="off" className="sm:col-span-2" />
          </div>
          <SubmitButton>Thêm</SubmitButton>
        </ActionForm>
      </Section>
      <section>
        <h2 className="mb-3 font-semibold">Chờ làm ({pending.length})</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có việc nào đang chờ.</p>
        ) : (
          <ul className={listClass}>
            {pending.map((m) => {
              const urgent = !m.nextDueDate || m.nextDueDate <= t;
              return (
                <li key={m.id} className="p-3 text-sm">
                  <p className="font-medium">
                    {m.equipment} <span className="font-normal text-muted-foreground">· {m.room?.roomNumber ?? "Khu vực chung"}</span>
                  </p>
                  <p className={cn("text-xs", urgent ? "font-semibold text-red-800" : "text-muted-foreground")}>
                    {m.nextDueDate ? `${m.nextDueDate < t ? "Quá hạn" : "Đến hạn"} ${formatDay(m.nextDueDate)}` : jobState(m.assetIssue).full}
                    {m.intervalDays && `, lặp lại mỗi ${m.intervalDays} ngày`}
                  </p>
                  {m.description && <p className="mt-1 text-xs text-muted-foreground">{m.description}</p>}
                  {m.assetIssue && (
                    <Link href={`/dat-phong/${m.assetIssue.bookingAsset.bookingId}#tai-san`} className="text-xs font-medium text-primary underline underline-offset-4">
                      Xem booking và tiền đền
                    </Link>
                  )}
                  <details>
                    <summary className="cursor-pointer py-1 text-xs text-primary underline underline-offset-4">Đã làm xong hoặc bỏ</summary>
                    <ActionForm action={completeMaintenanceAction} className="space-y-2 pt-2">
                      <input type="hidden" name="id" value={m.id} />
                      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
                        <TextField name="performedDate" label="Ngày làm" type="date" max={t} defaultValue={t} required />
                        <MoneyField name="cost" label="Chi phí (₫)" hint="Tự ghi vào Chi phí, loại Sửa chữa." />
                        <TextField name="notes" label="Ghi chú" maxLength={300} autoComplete="off" />
                      </div>
                      <SubmitButton size="sm">Đã làm xong</SubmitButton>
                    </ActionForm>
                    <ActionForm action={cancelMaintenanceAction} confirmText={`Bỏ việc ${m.equipment}?`} className="mt-3">
                      <input type="hidden" name="id" value={m.id} />
                      <SubmitButton variant="outline" size="sm">
                        Bỏ việc này
                      </SubmitButton>
                    </ActionForm>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      {done.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Đã làm</h2>
          <ul className={listClass}>
            {done.map((m) => (
              <li key={m.id} className="flex justify-between gap-3 p-3 text-sm">
                <span className="min-w-0">
                  {m.equipment} · {m.room?.roomNumber ?? "Khu vực chung"}
                  <span className="block text-xs text-muted-foreground">{[formatDay(m.performedDate!), m.description].filter(Boolean).join(" · ")}</span>
                </span>
                {m.cost > 0 && <span className="shrink-0 tabular-nums">{formatVnd(m.cost)}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function LostItems({ items, rooms }: { items: Awaited<ReturnType<typeof listLostItems>>; rooms: Rooms }) {
  return (
    <div className="space-y-6">
      <Section title="Ghi đồ nhặt được" description="App tự gắn món đồ với khách ở phòng đó gần nhất.">
        <ActionForm action={addLostItemAction} resetOnSuccess className="space-y-2">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <RoomSelect rooms={rooms} />
            <TextField name="description" label="Món đồ, nơi đang cất" maxLength={300} autoComplete="off" required />
          </div>
          <SubmitButton>Ghi lại</SubmitButton>
        </ActionForm>
      </Section>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa ghi món đồ nào.</p>
      ) : (
        <ul className={listClass}>
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1 basis-52">
                <p className={cn("font-medium", i.returnedAt && "text-muted-foreground")}>
                  {i.description} <span className="font-normal text-muted-foreground">· {i.room.roomNumber}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Nhặt {formatDateTime(i.foundAt)}
                  {i.returnedAt && `, đã trả ${formatDateTime(i.returnedAt)}`}
                  {i.booking && (
                    <>
                      {" · "}
                      <Link href={`/dat-phong/${i.booking.id}`} className="underline underline-offset-4">
                        {i.booking.primaryGuest.fullName}
                      </Link>
                    </>
                  )}
                </p>
              </div>
              {!i.returnedAt && (
                <ActionForm action={returnLostItemAction} confirmText="Xác nhận đã trả cho khách?">
                  <input type="hidden" name="id" value={i.id} />
                  <SubmitButton variant="outline" size="sm">
                    Đã trả khách
                  </SubmitButton>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

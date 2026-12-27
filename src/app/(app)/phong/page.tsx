import type { Metadata } from "next";
import Link from "next/link";
import { blockRoomAction, unblockRoomAction, updateRoomAction } from "@/app/stay-actions";
import { ActionForm, MoneyField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { House } from "@/components/house";
import { PageHeader } from "@/components/page-header";
import { ROOM_STATE } from "@/components/room-state";
import { ScrollOnChange } from "@/components/scroll-on-change";
import { Section } from "@/components/section";
import { Tabs } from "@/components/tabs";
import { UnsavedGuard } from "@/components/unsaved-guard";
import { formatDay, today } from "@/lib/dates";
import { formatAmount, formatVnd } from "@/lib/money";
import { cn } from "@/lib/utils";
import { getRoomBoard } from "@/server/rooms";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Phòng và giá" };

type Room = Awaited<ReturnType<typeof getRoomBoard>>[number];
const stateOf = (r: Room) => ROOM_STATE[r.block ? "MAINTENANCE" : r.stay ? "OCCUPIED" : r.cleanStatus === "DIRTY" ? "DIRTY" : "READY"];

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ phong?: string }> }) {
  const actor = await requirePage("operate");
  const [{ phong }, rooms] = [await searchParams, await getRoomBoard(actor)];
  const selected = rooms.find((r) => String(r.id) === phong) ?? rooms[0];
  return (
    <div data-wide>
      <PageHeader title="Phòng và giá">Đổi giá ở đây chỉ áp dụng cho booking tạo từ bây giờ.</PageHeader>
      <Tabs
        items={[
          { href: "/phong", label: "Các phòng", active: true },
          { href: "/phong/gia", label: "Giá lễ, cao điểm", active: false },
        ]}
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="lg:order-2">
          <p className="mb-2 text-sm text-muted-foreground">Bấm vào phòng để xem và sửa. Giá đêm nay, {formatDay(today())}.</p>
          <House rooms={rooms}>{(r) => <RoomCell room={r} selected={r.id === selected?.id} />}</House>
        </div>
        {selected && (
          <ScrollOnChange value={String(selected.id)} className="scroll-mt-4 lg:order-1">
            <Detail key={selected.id} room={selected} />
          </ScrollOnChange>
        )}
      </div>
    </div>
  );
}

function RoomCell({ room: r, selected }: { room: Room; selected: boolean }) {
  const state = stateOf(r);
  return (
    <Link
      href={`/phong?phong=${r.id}`}
      scroll={false}
      aria-current={selected ? "true" : undefined}
      className={cn("min-w-0 flex-1 rounded-lg border p-2 text-xs hover:border-primary", state.card, selected && "border-primary ring-2 ring-primary")}
    >
      <span className="flex items-baseline justify-between gap-2">
        <strong className="text-base">{r.roomNumber}</strong>
        <span className="truncate text-muted-foreground">{r.roomType}</span>
      </span>
      <span className="mt-1 block font-semibold tabular-nums">
        {formatVnd(r.tonight.price)}
        <span className="font-normal">/đêm</span>
      </span>
      {r.tonight.label && <span className="block font-medium text-amber-900">{r.tonight.label}</span>}
      <span className="block text-muted-foreground tabular-nums">{formatVnd(r.monthlyPrice)}/tháng</span>
      {r.stay?.paying && (
        <span className="mt-1 block text-sky-900 tabular-nums">
          Khách đang trả: {formatVnd(r.stay.paying.price)}/{r.stay.paying.unit}
        </span>
      )}
      {r.block && <span className="mt-1 block font-semibold text-red-800">Khóa, mở lại {formatDay(r.block.endDate)}</span>}
    </Link>
  );
}

function Detail({ room: r }: { room: Room }) {
  const t = today();
  const state = stateOf(r);
  const facts: [string, React.ReactNode][] = [
    ["Loại phòng", r.roomType],
    ["Tối đa", `${r.maxGuests} người`],
    ["Mã cửa", r.doorCode || "Chưa ghi"],
    ["Ngày thường", `${formatVnd(r.dailyPrice)}/đêm`],
    ["Cuối tuần", `${formatVnd(r.weekendPrice)}/đêm`],
    ["Theo tháng", `${formatVnd(r.monthlyPrice)}/tháng`],
  ];
  return (
    <div className="space-y-5">
      <Section title={`Phòng ${r.roomNumber}`}>
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <span className={cn("size-2.5 rounded-full", state.dot)} aria-hidden />
          <strong>{state.label}</strong>
          {r.stay && (
            <Link href={`/dat-phong/${r.stay.bookingId}`} className="text-primary underline-offset-4 hover:underline">
              {r.stay.guestName}, trả {formatDay(r.stay.checkOutDate)}
            </Link>
          )}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {r.notes && <p className="mt-3 border-t pt-3 text-sm whitespace-pre-wrap">{r.notes}</p>}
      </Section>

      <Section title="Sửa thông tin và giá">
        <ActionForm action={updateRoomAction}>
          <UnsavedGuard key={r.version}>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="version" value={r.version} />
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
              <MoneyField name="dailyPrice" label="Ngày thường (₫)" defaultValue={formatAmount(r.dailyPrice)} required />
              <MoneyField name="weekendPrice" label="Cuối tuần (₫)" defaultValue={formatAmount(r.weekendPrice)} required />
              <MoneyField name="monthlyPrice" label="Theo tháng (₫)" defaultValue={formatAmount(r.monthlyPrice)} required />
              <TextField name="roomType" label="Loại phòng" defaultValue={r.roomType} required />
              <TextField name="maxGuests" label="Tối đa (người)" type="number" min={1} max={20} defaultValue={r.maxGuests} required />
              <TextField name="doorCode" label="Mã cửa" defaultValue={r.doorCode} autoComplete="off" />
              <TextField name="roomNumber" label="Số phòng" defaultValue={r.roomNumber} required />
              <TextField name="floor" label="Tầng" type="number" min={0} max={50} defaultValue={r.floor} required />
            </div>
            <TextareaField name="notes" label="Ghi chú" defaultValue={r.notes} rows={2} />
            <SubmitButton className="mt-2">Lưu phòng</SubmitButton>
          </UnsavedGuard>
        </ActionForm>
      </Section>

      <Section title="Khóa phòng để bảo trì">
        {r.blocks.map((b) => (
          <div key={b.id} className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-950">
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
        <details open={r.blocks.length === 0}>
          <summary className={cn("cursor-pointer py-1 text-sm font-medium text-primary underline-offset-4 hover:underline", r.blocks.length === 0 && "hidden")}>Khóa thêm khoảng ngày khác</summary>
          <ActionForm action={blockRoomAction} resetOnSuccess className="space-y-2">
            <input type="hidden" name="roomId" value={r.id} />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <TextField name="startDate" label="Khóa từ ngày" type="date" defaultValue={t} required />
              <TextField name="endDate" label="Mở lại ngày" hint="Khách nhận phòng được từ ngày này." type="date" required />
              <TextField name="reason" label="Lý do" autoComplete="off" required className="sm:col-span-2" />
            </div>
            <SubmitButton variant="outline">Khóa phòng</SubmitButton>
          </ActionForm>
        </details>
      </Section>
    </div>
  );
}

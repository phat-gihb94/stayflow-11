import { Check, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { addBookingGuestAction, arriveEarlyAction, checkInAction, removeBookingGuestAction } from "@/app/stay-actions";
import { ActionForm, CheckField, FileField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { BookingMoney, type Money } from "@/components/booking-money";
import { CountryOptions } from "@/components/country-options";
import { Fold } from "@/components/fold";
import { GuestFile } from "@/components/guest-file";
import { GuestPicker } from "@/components/guest-picker";
import { Section } from "@/components/section";
import { Warn } from "@/components/warn";
import { countryName } from "@/lib/countries";
import { daysBetween, formatDay, formatLongDay, today } from "@/lib/dates";
import { BOOKING_SOURCE, BOOKING_TYPE } from "@/lib/labels";
import { formatVnd } from "@/lib/money";
import { permitConflict } from "@/lib/stay-permit";
import { cn } from "@/lib/utils";
import { getRoomAssets } from "@/server/assets";
import { getBooking } from "@/server/bookings";
import { getGuest } from "@/server/guests";
import { getMoney } from "@/server/money";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Nhận phòng" };

type Booking = NonNullable<Awaited<ReturnType<typeof getBooking>>>;
type Step = { id: string; title: string; missing: string[] | null };

/** Còn thiếu gì ở từng người. Hạn tạm trú chỉ cần với khách nước ngoài. */
const missingOf = (g: Booking["guests"][number]) =>
  [!g.hasPhoto && "ảnh giấy tờ", !g.hasIdNumber && "số giấy tờ", g.nationality !== "VN" && !g.permitExpiry && "hạn tạm trú"].filter((x) => x !== false);

function missingMoney(booking: Booking, money: Money) {
  if (booking.type === "SHORT_TERM") return money.due > 0 ? [`Còn phải thu ${formatVnd(money.due)}`] : [];
  const deposit = money.depositRequired - money.held;
  return [deposit > 0 && `Còn thiếu cọc ${formatVnd(deposit)}`, money.due > 0 && `Còn phải thu ${formatVnd(money.due)}`].filter((x) => x !== false);
}

export default async function CheckInPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const booking = await getBooking(actor, Number((await params).id));
  if (!booking) notFound();
  if (booking.status !== "CONFIRMED") redirect(`/dat-phong/${booking.id}`);
  const t = today();
  const early = booking.checkInDate > t;
  const nights = daysBetween(booking.checkInDate, booking.checkOutDate);
  const header = (
    <div className="mb-5">
      <Link href={`/dat-phong/${booking.id}`} className="text-sm text-primary underline-offset-4 hover:underline">
        Xem toàn bộ booking {booking.code}
      </Link>
      <h1 className="mt-1 text-xl font-semibold tracking-tight md:text-2xl">
        Nhận phòng {booking.room.roomNumber}: {booking.primaryGuest.fullName}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {formatDay(booking.checkInDate)} đến {formatDay(booking.checkOutDate)}, {nights} đêm · {BOOKING_TYPE[booking.type]} · {BOOKING_SOURCE[booking.source]}
      </p>
    </div>
  );
  if (early)
    return (
      <>
        {header}
        <Section title="Khách đến sớm">
          <p className="mb-3 text-sm">
            Khách hẹn {formatLongDay(booking.checkInDate)}, còn {daysBetween(t, booking.checkInDate)} ngày nữa. Nếu khách đã tới, app dời ngày nhận phòng về hôm nay và giữ nguyên ngày trả.
            {booking.type === "SHORT_TERM" && ` Tính thêm ${daysBetween(t, booking.checkInDate)} đêm theo giá hiện tại của phòng.`}
          </p>
          <ActionForm action={arriveEarlyAction} confirmText="Đổi ngày nhận phòng thành hôm nay?">
            <input type="hidden" name="id" value={booking.id} />
            <input type="hidden" name="version" value={booking.version} />
            <SubmitButton>Khách đã đến, nhận phòng hôm nay</SubmitButton>
          </ActionForm>
        </Section>
      </>
    );

  const [money, stock, guests] = await Promise.all([getMoney(actor, booking.id), getRoomAssets(actor, booking.roomId), Promise.all(booking.guests.map((g) => getGuest(actor, g.guestId)))]);
  if (!money) notFound();
  const long = booking.type === "LONG_TERM";
  const dirty = booking.room.cleanStatus === "DIRTY";
  const people = booking.guests.flatMap((g) => (missingOf(g).length ? [`${g.fullName}: thiếu ${missingOf(g).join(", ")}`] : []));
  const steps = {
    guests: { id: "nguoi-o", title: "Người ở và giấy tờ", missing: people },
    money: { id: "tien", title: "Tiền", missing: missingMoney(booking, money) },
    meters: { id: "dien-nuoc", title: "Điện nước", missing: null },
    assets: { id: "tai-san", title: "Bàn giao tài sản", missing: null },
    door: { id: "ma-cua", title: "Mã cửa và ghi chú", missing: null },
    confirm: { id: "xac-nhan", title: "Xác nhận", missing: null },
  } satisfies Record<string, Step>;
  const order: Step[] = [steps.guests, steps.money, ...(long ? [steps.meters] : []), steps.assets, steps.door, steps.confirm];
  const no = (s: Step) => order.indexOf(s) + 1;
  const left = [...steps.guests.missing, ...steps.money.missing];
  return (
    <>
      {header}
      <ol className="mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {order.map((s) => (
          <li key={s.id} className="shrink-0">
            <a
              href={`#${s.id}`}
              className={cn(
                "flex min-h-10 items-center gap-2 rounded-full border bg-card pr-3.5 pl-1.5 text-sm font-medium",
                s.missing && (s.missing.length ? "border-red-300 bg-red-50 text-red-900" : "border-emerald-300 bg-emerald-50 text-emerald-900"),
              )}
            >
              <Mark step={s} no={no(s)} />
              {s.title}
            </a>
          </li>
        ))}
      </ol>
      <div className="space-y-5">
        <StepBox step={steps.guests} no={no(steps.guests)}>
          {booking.guests.length > booking.room.maxGuests && (
            <Warn>
              Phòng tối đa {booking.room.maxGuests} người, booking có {booking.guests.length} người.
            </Warn>
          )}
          <ul className="divide-y rounded-xl border bg-card">
            {booking.guests.map((g, i) => {
              const missing = missingOf(g);
              const conflict = permitConflict(g.permitExpiry, booking.checkInDate, booking.checkOutDate);
              return (
                <li key={g.id} className="px-3">
                  <Fold
                    defaultOpen={missing.length > 0 && booking.guests.findIndex((x) => missingOf(x).length > 0) === i}
                    summary={
                      <span className="inline-block w-[calc(100%-1.5rem)] pl-1 align-top text-sm">
                        <span className="font-medium">{g.fullName}</span>
                        <span className="text-muted-foreground">
                          {" "}
                          · {countryName(g.nationality)}
                          {g.guestId === booking.primaryGuestId && " · Đại diện"}
                        </span>
                        <span className={cn("block text-xs font-semibold", missing.length ? "text-red-800" : "text-emerald-800")}>{missing.length ? `Thiếu ${missing.join(", ")}` : "Đủ giấy tờ"}</span>
                        {conflict && <span className="block text-xs font-semibold text-amber-900">{conflict}</span>}
                      </span>
                    }
                  >
                    <div className="space-y-4 pb-4">
                      {guests[i] && <GuestFile guest={guests[i]} />}
                      {g.guestId !== booking.primaryGuestId && (
                        <ActionForm action={removeBookingGuestAction} confirmText={`Bỏ ${g.fullName} khỏi booking?`}>
                          <input type="hidden" name="id" value={g.id} />
                          <SubmitButton variant="outline" size="sm">
                            Người này không ở, bỏ khỏi booking
                          </SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </Fold>
                </li>
              );
            })}
          </ul>
          <Fold className="mt-2" summary={<span className="text-sm font-medium text-primary">Thêm người ở cùng</span>}>
            <ActionForm key={booking.guests.length} action={addBookingGuestAction} className="space-y-2 pb-1">
              <input type="hidden" name="bookingId" value={booking.id} />
              <GuestPicker countryOptions={<CountryOptions />} stay={{ from: booking.checkInDate, to: booking.checkOutDate }} />
              <SubmitButton>Thêm</SubmitButton>
            </ActionForm>
          </Fold>
        </StepBox>

        <StepBox step={steps.money} no={no(steps.money)}>
          <div className="space-y-4">
            <BookingMoney booking={booking} money={money} />
          </div>
        </StepBox>

        <ActionForm action={checkInAction} className="space-y-5">
          <input type="hidden" name="id" value={booking.id} data-leaves />
          <input type="hidden" name="version" value={booking.version} />
          {long && (
            <StepBox step={steps.meters} no={no(steps.meters)} note="Bắt buộc với khách dài hạn. Hai số này được lưu khi bạn bấm Nhận phòng ở bước cuối.">
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                <TextField name="electric" label="Số điện lúc nhận phòng (kWh)" inputMode="decimal" autoComplete="off" required />
                <FileField name="electricPhoto" label="Ảnh đồng hồ điện" hint="Để làm bằng chứng khi khách thắc mắc." accept="image/jpeg,image/png,image/webp" />
                <TextField name="water" label="Số nước lúc nhận phòng (m³)" inputMode="decimal" autoComplete="off" required />
                <FileField name="waterPhoto" label="Ảnh đồng hồ nước" accept="image/jpeg,image/png,image/webp" />
              </div>
              <CheckField name="meterReplaced" label="Số nhỏ hơn lần trước vì đã thay đồng hồ" />
            </StepBox>
          )}
          <StepBox step={steps.assets} no={no(steps.assets)}>
            {stock?.assets.length ? (
              <p className="text-sm">
                Phòng có {stock.assets.length} món.{" "}
                <Link href={`/dat-phong/${booking.id}/ban-giao`} target="_blank" className="font-semibold text-primary underline underline-offset-4">
                  Mở biên bản bàn giao để in
                </Link>
                , hai bên cùng kiểm tra và ký. App chốt danh sách này khi bạn bấm Nhận phòng.
              </p>
            ) : (
              <p className="text-sm">
                Phòng chưa có danh sách tài sản, nên lúc trả phòng app không đối chiếu đồ hỏng hoặc mất được.{" "}
                <Link href={`/phong/tai-san?phong=${booking.roomId}`} target="_blank" className="font-semibold text-primary underline underline-offset-4">
                  Lập danh sách
                </Link>
                . Bỏ qua bước này cũng được.
              </p>
            )}
          </StepBox>
          <StepBox step={steps.door} no={no(steps.door)}>
            <TextField name="doorCode" label="Mã cửa" hint="Đổi mã mới cho mỗi lượt khách." defaultValue={booking.room.doorCode} maxLength={20} autoComplete="off" className="max-w-52" />
            <TextareaField name="notes" label="Ghi chú cho lượt khách này" defaultValue={booking.notes} maxLength={2000} rows={2} />
          </StepBox>
          <StepBox step={steps.confirm} no={no(steps.confirm)} note="Nhận phòng xong, app mở màn hình khai báo lưu trú.">
            {booking.checkInDate < t && <Warn>Khách trễ {daysBetween(booking.checkInDate, t)} ngày so với ngày nhận.</Warn>}
            {left.length > 0 && <Warn>Còn thiếu, vẫn nhận phòng được và bổ sung sau: {left.join(". ")}.</Warn>}
            {dirty && <CheckField name="acceptDirty" label={`Phòng ${booking.room.roomNumber} chưa dọn xong, vẫn cho khách vào`} />}
            <SubmitButton className="h-12 w-full text-base md:h-11 sm:w-auto sm:px-8">Nhận phòng</SubmitButton>
          </StepBox>
        </ActionForm>
      </div>
    </>
  );
}

function Mark({ step, no }: { step: Step; no: number }) {
  const done = step.missing?.length === 0;
  const lack = !!step.missing?.length;
  return (
    <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold", done ? "bg-emerald-700 text-white" : lack ? "bg-red-700 text-white" : "bg-primary/10 text-primary")}>
      {done ? <Check className="size-4" aria-label="Đã đủ" /> : no}
    </span>
  );
}

function StepBox({ step, no, note, children }: { step: Step; no: number; note?: string; children: React.ReactNode }) {
  return (
    <section id={step.id} aria-labelledby={`${step.id}-title`} className="scroll-mt-4 rounded-xl border bg-muted/40 p-4">
      <h2 id={`${step.id}-title`} className="flex items-center gap-2.5 font-semibold">
        <Mark step={step} no={no} />
        {step.title}
      </h2>
      {note && <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">{note}</p>}
      {!!step.missing?.length && (
        <ul className="mt-2 space-y-0.5 text-sm font-medium text-red-800">
          {step.missing.map((m) => (
            <li key={m} className="flex items-start gap-1.5">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
              {m}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3">{children}</div>
    </section>
  );
}

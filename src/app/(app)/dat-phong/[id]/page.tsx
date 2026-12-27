import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addBookingGuestAction,
  cancelBookingAction,
  changeDatesAction,
  changePricesAction,
  checkOutAction,
  moveRoomAction,
  removeBookingGuestAction,
  saveContractAction,
  undoCheckInAction,
  updateBookingAction,
} from "@/app/stay-actions";
import { ActionForm, CheckField, FileField, MoneyField, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { AssetCheckCard } from "@/components/asset-check";
import { BookingMoney, CancelMoneyFields, type Money } from "@/components/booking-money";
import { CountryOptions } from "@/components/country-options";
import { GuestPicker } from "@/components/guest-picker";
import { MessageBox } from "@/components/message-box";
import { Section } from "@/components/section";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { VisitorForm } from "@/components/visitor-form";
import { VisitorRow } from "@/components/visitors";
import { Warn } from "@/components/warn";
import { isFreshCheck } from "@/lib/assets";
import { countryName } from "@/lib/countries";
import { daysBetween, formatDateTime, formatDay, formatLongDay, today } from "@/lib/dates";
import { BOOKING_SOURCE, BOOKING_TYPE, CHANGE_TYPE, READING_KIND } from "@/lib/labels";
import { formatAmount, formatReading, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { formatMonth } from "@/lib/rent";
import { permitConflict, permitLeft } from "@/lib/stay-permit";
import { cn } from "@/lib/utils";
import { bookingAssets } from "@/server/assets";
import { checkTimes, getBooking, roomOptions } from "@/server/bookings";
import { guestMessages } from "@/server/messages";
import { getMoney } from "@/server/money";
import { requirePage } from "@/server/session";
import { knownVisitors, visitorsOf } from "@/server/visitors";

export const metadata: Metadata = { title: "Booking" };

type Booking = NonNullable<Awaited<ReturnType<typeof getBooking>>>;
const summaryClass = "cursor-pointer py-3 text-sm font-medium text-primary underline-offset-4 hover:underline";
const linkClass = "font-medium text-primary underline-offset-4 hover:underline";

export default async function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("view");
  const booking = await getBooking(actor, Number((await params).id));
  if (!booking) notFound();
  const operate = can(actor, "operate");
  const open = booking.status === "CONFIRMED" || booking.status === "CHECKED_IN";
  const inside = booking.status === "CHECKED_IN" || booking.status === "CHECKED_OUT";
  const times = await checkTimes(actor);
  const rooms = operate && open ? await roomOptions(actor) : [];
  const money = operate ? await getMoney(actor, booking.id) : null;
  const outbox = operate ? await guestMessages(actor, booking.id) : null;
  const visitors = operate ? await visitorsOf(actor, booking.id) : [];
  const known = operate && booking.status === "CHECKED_IN" ? await knownVisitors(actor) : [];
  const assets = operate && inside ? await bookingAssets(actor, booking.id) : null;
  const nights = daysBetween(booking.checkInDate, booking.checkOutDate);
  return (
    <>
      <div className="mb-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{booking.primaryGuest.fullName}</h1>
          <StatusBadge status={booking.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {booking.code} · {BOOKING_TYPE[booking.type]} · {BOOKING_SOURCE[booking.source]}
        </p>
      </div>
      <dl className="mb-5 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3">
        <Fact label="Phòng" value={booking.room.roomNumber} note={booking.status === "CHECKED_IN" && booking.room.doorCode ? `Mã cửa ${booking.room.doorCode}` : booking.room.roomType} />
        <Fact
          label="Nhận phòng"
          value={formatDay(booking.checkInDate)}
          note={booking.actualCheckInAt ? `Đã nhận lúc ${formatDateTime(booking.actualCheckInAt)}` : `Từ ${times.checkInTime}`}
        />
        <Fact
          label={`Trả phòng, ${nights} đêm`}
          value={formatDay(booking.checkOutDate)}
          note={booking.actualCheckOutAt ? `Đã trả lúc ${formatDateTime(booking.actualCheckOutAt)}` : `Trước ${times.checkOutTime}`}
        />
      </dl>

      {operate && open && <PermitWarnings booking={booking} />}

      <div className="space-y-5">
        {operate && booking.status === "CONFIRMED" && <CheckInCard booking={booking} />}
        {assets && (
          <div id="tai-san" className="scroll-mt-4 empty:hidden">
            <AssetCheckCard booking={booking} assets={assets} />
          </div>
        )}
        {money && booking.status === "CHECKED_IN" && (
          <div id="tra-phong" className="scroll-mt-4">
            <CheckOutCard booking={booking} money={money} unchecked={!!assets?.items.length && !isFreshCheck(assets.checkedAt)} />
          </div>
        )}
        {money && (
          <div id="thu-tien" className="scroll-mt-4">
            <BookingMoney booking={booking} money={money} />
          </div>
        )}
        {operate && booking.status !== "CANCELLED" && booking.status !== "NO_SHOW" && <SlipsCard booking={booking} />}
        {outbox && outbox.messages.length > 0 && <MessagesCard {...outbox} />}
        <GuestsCard booking={booking} editable={operate && open} />
        <PriceCard booking={booking} editable={operate && open} />
        {money && open && <ChangesCard booking={booking} rooms={rooms} money={money} />}
        {(visitors.length > 0 || (operate && booking.status === "CHECKED_IN")) && <VisitorsCard booking={booking} visitors={visitors} known={known} />}
        {operate && <InfoCard booking={booking} />}
        <HistoryCard booking={booking} />
      </div>
    </>
  );
}

/** Lịch ở dài hơn hạn tạm trú của khách nước ngoài: báo ngay đầu trang, kể cả sau khi gia hạn. */
function PermitWarnings({ booking }: { booking: Booking }) {
  return booking.guests.map((g) => {
    const conflict = g.leftAt ? null : permitConflict(g.permitExpiry, booking.checkInDate, booking.checkOutDate);
    return (
      conflict && (
        <Warn key={g.id}>
          <Link href={`/khach/${g.guestId}`} className="font-semibold underline underline-offset-4">
            {g.fullName}
          </Link>
          : {conflict}
        </Warn>
      )
    );
  });
}

function Fact({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{value}</dd>
      <dd className="text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}

function Ref({ booking }: { booking: Booking }) {
  return (
    <>
      <input type="hidden" name="id" value={booking.id} />
      <input type="hidden" name="version" value={booking.version} />
    </>
  );
}

function Readings({ prefix = "", title, allowReplaced }: { prefix?: string; title: string; allowReplaced?: boolean }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">{title}</legend>
      <div className="grid max-w-md grid-cols-2 gap-x-4">
        <TextField name={`${prefix}electric`} label="Điện (kWh)" inputMode="decimal" autoComplete="off" required />
        <TextField name={`${prefix}water`} label="Nước (m³)" inputMode="decimal" autoComplete="off" required />
      </div>
      {allowReplaced && <CheckField name={`${prefix}meterReplaced`} label="Số nhỏ hơn lần trước vì đã thay đồng hồ" />}
    </fieldset>
  );
}

function CheckInCard({ booking }: { booking: Booking }) {
  const early = today() < booking.checkInDate;
  return (
    <Section
      title="Nhận phòng"
      description={early ? `Khách hẹn ${formatLongDay(booking.checkInDate)}. Thêm người ở và giấy tờ trước được ở mục bên dưới.` : "Làm từng bước: người ở và giấy tờ, tiền, điện nước, mã cửa, rồi khai báo lưu trú."}
    >
      <Link href={`/dat-phong/${booking.id}/nhan-phong`} className={buttonVariants({ variant: early ? "outline" : "default" })}>
        {early ? "Khách đến sớm" : "Bắt đầu nhận phòng"}
      </Link>
    </Section>
  );
}

function CheckOutCard({ booking, money, unchecked }: { booking: Booking; money: Money; /** Có danh sách bàn giao mà chưa đối chiếu. */ unchecked: boolean }) {
  const t = today();
  const late = daysBetween(booking.checkOutDate, t);
  const undeclared = booking.guests.filter((g) => g.arrivedAt && !g.declaredAt);
  return (
    <Section title="Trả phòng">
      {undeclared.length > 0 && (
        <Warn>
          Chưa khai báo lưu trú: {undeclared.map((g) => g.fullName).join(", ")}.{" "}
          <Link href="/khai-bao" className="font-semibold underline underline-offset-4">
            Khai báo ngay
          </Link>
        </Warn>
      )}
      {unchecked && (
        <Warn>
          Chưa kiểm tra tài sản trong phòng.{" "}
          <a href="#tai-san" className="font-semibold underline underline-offset-4">
            Kiểm tra trước
          </a>{" "}
          để tiền đền kịp vào phiếu.
        </Warn>
      )}
      {late > 0 && <Warn>Khách ở quá {late} đêm so với ngày trả.</Warn>}
      {money.due > money.held && (
        <Warn>
          Khách còn nợ {formatVnd(money.due)}
          {money.held > 0 && `, nhiều hơn tiền cọc ${formatVnd(money.held)}`}. Hãy thu tiền ở mục bên dưới trước.
        </Warn>
      )}
      <ActionForm action={checkOutAction} confirmText={`Trả phòng ${booking.room.roomNumber} cho ${booking.primaryGuest.fullName}?`} className="space-y-2">
        <Ref booking={booking} />
        {booking.type === "LONG_TERM" && <Readings title="Chỉ số điện nước lúc trả phòng" />}
        <TextField name="doorCode" label="Mã cửa mới" hint="Nên đổi để khách cũ không vào lại được. Để trống nếu chưa đổi." maxLength={20} autoComplete="off" className="max-w-72" />
        {late < 0 && <CheckField name="acceptEarly" label={`Khách trả sớm ${-late} đêm, bỏ các đêm còn lại`} />}
        {late > 0 && <CheckField name="acceptOverdue" label={`Không tính thêm tiền cho ${late} đêm ở quá`} />}
        {money.due > money.held && <CheckField name="acceptDebt" label="Vẫn cho trả phòng dù còn nợ" />}
        {unchecked && <CheckField name="acceptUnchecked" label="Bỏ qua kiểm tra tài sản" />}
        <SubmitButton>Trả phòng</SubmitButton>
      </ActionForm>
    </Section>
  );
}

function GuestsCard({ booking, editable }: { booking: Booking; editable: boolean }) {
  const open = booking.status === "CONFIRMED" || booking.status === "CHECKED_IN";
  return (
    <Section title={`Người ở (${booking.guests.filter((g) => !g.leftAt || booking.status === "CHECKED_OUT").length})`}>
      <ul className="divide-y">
        {booking.guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5 first:pt-0">
            <div className="min-w-0 flex-1 basis-52">
              <p className="truncate text-sm font-medium">
                {booking.full ? (
                  <Link href={`/khach/${g.guestId}`} className={linkClass}>
                    {g.fullName}
                  </Link>
                ) : (
                  g.fullName
                )}
                {g.guestId === booking.primaryGuestId && <span className="font-normal text-muted-foreground"> · Đại diện</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {countryName(g.nationality)}
                {g.phone && ` · ${g.phone}`}
                {open && !g.leftAt && g.permitExpiry && ` · Tạm trú ${permitLeft(g.permitExpiry, today()).label}`}
                {g.leftAt && ` · Rời đi ${formatDateTime(g.leftAt)}`}
              </p>
            </div>
            {booking.full && !(g.hasPhoto && g.hasIdNumber) && <Badge variant="outline">Thiếu giấy tờ</Badge>}
            {g.arrivedAt && (g.declaredAt ? <Badge variant="secondary">Đã khai báo</Badge> : <Badge variant="destructive">Chưa khai báo</Badge>)}
            {editable && !g.leftAt && g.guestId !== booking.primaryGuestId && (
              <ActionForm action={removeBookingGuestAction} confirmText={g.arrivedAt ? `Ghi nhận ${g.fullName} đã rời đi?` : `Bỏ ${g.fullName} khỏi booking?`}>
                <input type="hidden" name="id" value={g.id} />
                <SubmitButton variant="outline" size="sm">
                  {g.arrivedAt ? "Đã rời đi" : "Bỏ"}
                </SubmitButton>
              </ActionForm>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <details className="border-t">
          <summary className={summaryClass}>Thêm người ở cùng</summary>
          <ActionForm key={booking.guests.length} action={addBookingGuestAction} className="space-y-2 pb-1">
            <input type="hidden" name="bookingId" value={booking.id} />
            <GuestPicker countryOptions={<CountryOptions />} stay={{ from: booking.checkInDate, to: booking.checkOutDate }} />
            <SubmitButton>Thêm</SubmitButton>
          </ActionForm>
        </details>
      )}
    </Section>
  );
}

function PriceCard({ booking, editable }: { booking: Booking; editable: boolean }) {
  const long = booking.type === "LONG_TERM";
  return (
    <Section title="Giá">
      {long ? (
        <p className="text-sm">
          <strong className="text-lg tabular-nums">{formatVnd(booking.rent.now)}</strong>/tháng · Cọc {formatVnd(booking.depositRequired)}
          {booking.rent.next && ` · Từ tháng ${formatMonth(booking.rent.next.priceFrom)}: ${formatVnd(booking.rent.next.newPrice)}/tháng, theo phụ lục số ${booking.rent.next.number}`}
        </p>
      ) : (
        <>
          <p className="text-sm">
            <strong className="text-lg tabular-nums">{formatVnd(booking.total)}</strong> cho {booking.nights.length} đêm
          </p>
          <ul className="mt-2 grid gap-x-6 text-sm sm:grid-cols-2">
            {booking.nights.map((n) => (
              <li key={n.date} className="flex justify-between gap-3 py-1">
                <span className="text-muted-foreground">{formatLongDay(n.date)}</span>
                <span className="tabular-nums">{formatVnd(n.price)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {editable && (
        <details className="mt-2 border-t">
          <summary className={summaryClass}>Sửa giá</summary>
          <ActionForm key={booking.version} action={changePricesAction} className="space-y-2 pb-1">
            <Ref booking={booking} />
            {long ? (
              <>
                <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                  <MoneyField name="monthlyPrice" label="Tiền phòng mỗi tháng (₫)" defaultValue={formatAmount(booking.monthlyPrice ?? 0)} required />
                  <MoneyField name="depositRequired" label="Tiền cọc (₫)" defaultValue={formatAmount(booking.depositRequired)} required />
                </div>
                <CheckField name="acceptLowDeposit" label="Đồng ý nếu cọc thấp hơn 1 tháng" />
              </>
            ) : (
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
                {booking.nights.map((n) => (
                  <MoneyField key={n.date} name={`prices.${n.date}`} label={formatLongDay(n.date)} defaultValue={formatAmount(n.price)} required />
                ))}
              </div>
            )}
            <SubmitButton>Lưu giá</SubmitButton>
          </ActionForm>
        </details>
      )}
    </Section>
  );
}

function ChangesCard({ booking, rooms, money }: { booking: Booking; rooms: Awaited<ReturnType<typeof roomOptions>>; money: Money }) {
  const inHouse = booking.status === "CHECKED_IN";
  const t = today();
  return (
    <Section title="Thay đổi">
      <div className="divide-y">
        <details>
          <summary className={summaryClass}>{inHouse ? "Gia hạn hoặc trả sớm" : "Đổi ngày"}</summary>
          <ActionForm key={booking.version} action={changeDatesAction} className="space-y-2 pb-4">
            <Ref booking={booking} />
            <div className="grid max-w-md gap-x-4 gap-y-2 sm:grid-cols-2">
              {!inHouse && <TextField name="checkInDate" label="Ngày nhận" type="date" defaultValue={booking.checkInDate} required />}
              <TextField name="checkOutDate" label="Ngày trả mới" type="date" min={inHouse ? t : undefined} defaultValue={booking.checkOutDate} required />
            </div>
            {inHouse && booking.type === "LONG_TERM" && (
              <p className="text-sm text-muted-foreground">
                Khách thuê tháng ở tiếp thì nên{" "}
                <Link href={`/dat-phong/${booking.id}/gia-han`} className={linkClass}>
                  lập phụ lục gia hạn
                </Link>{" "}
                để có giấy tờ cho hai bên ký. Mục này chỉ đổi ngày.
              </p>
            )}
            {booking.type === "SHORT_TERM" && <p className="text-xs text-muted-foreground">Đêm đã có giữ giá cũ. Đêm thêm lấy giá hiện tại của phòng, sửa được ở mục Giá.</p>}
            <SubmitButton>Lưu ngày</SubmitButton>
          </ActionForm>
        </details>
        <details>
          <summary className={summaryClass}>Chuyển phòng</summary>
          <ActionForm key={booking.version} action={moveRoomAction} className="space-y-2 pb-4">
            <Ref booking={booking} />
            <p className="text-sm text-muted-foreground">{inHouse ? "Khách chuyển từ hôm nay. Phòng cũ sang trạng thái chờ dọn." : "Cả booking chuyển sang phòng mới."}</p>
            <SelectField name="roomId" label="Phòng mới" defaultValue="" className="max-w-xs" required>
              <option value="">Chọn phòng</option>
              {rooms
                .filter((r) => r.id !== booking.room.id)
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.roomNumber} · {r.roomType}
                    {inHouse && r.cleanStatus === "DIRTY" ? " (chưa dọn)" : ""}
                  </option>
                ))}
            </SelectField>
            {inHouse && booking.type === "LONG_TERM" && (
              <>
                <Readings prefix="old_" title={`Chỉ số cuối ở ${booking.room.roomNumber}`} />
                <Readings title="Chỉ số đầu ở phòng mới" allowReplaced />
              </>
            )}
            {inHouse && <TextField name="doorCode" label="Mã cửa phòng mới" hint="Để trống nếu giữ mã hiện tại." autoComplete="off" className="max-w-52" />}
            <CheckField name="useNewPrice" label="Tính theo giá phòng mới từ ngày chuyển" />
            {inHouse && <CheckField name="acceptDirty" label="Đồng ý vào phòng chưa dọn, nếu có" />}
            <SubmitButton>Chuyển phòng</SubmitButton>
          </ActionForm>
        </details>
        {inHouse ? (
          <details>
            <summary className={summaryClass}>Hoàn tác nhận phòng</summary>
            <ActionForm action={undoCheckInAction} confirmText="Đưa booking về trạng thái Đã đặt?" className="pb-4">
              <Ref booking={booking} />
              <p className="mb-3 text-sm text-muted-foreground">Dùng khi bấm nhầm. Không làm được nếu đã khai báo lưu trú hoặc đã thu tiền theo phiếu.</p>
              <SubmitButton variant="outline">Hoàn tác</SubmitButton>
            </ActionForm>
          </details>
        ) : (
          <details>
            <summary className={summaryClass}>Hủy hoặc khách không đến</summary>
            <ActionForm action={cancelBookingAction} confirmText="Phòng sẽ được mở bán lại và không khôi phục được booking này. Tiếp tục?" className="space-y-2 pb-4">
              <Ref booking={booking} />
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                <SelectField name="kind" label="Lý do" defaultValue="CANCEL">
                  <option value="CANCEL">Hủy booking</option>
                  {booking.checkInDate <= t && <option value="NO_SHOW">Khách không đến</option>}
                </SelectField>
                <TextField name="reason" label="Ghi chú" maxLength={300} autoComplete="off" />
              </div>
              <CancelMoneyFields money={money} />
              <SubmitButton variant="destructive">Xác nhận</SubmitButton>
            </ActionForm>
          </details>
        )}
      </div>
    </Section>
  );
}

function InfoCard({ booking }: { booking: Booking }) {
  return (
    <Section title="Thông tin và hợp đồng">
      <ActionForm key={booking.version} action={updateBookingAction} className="space-y-2">
        <Ref booking={booking} />
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <SelectField name="source" label="Nguồn khách" defaultValue={booking.source}>
            {Object.entries(BOOKING_SOURCE).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </SelectField>
          <TextField name="externalId" label="Mã đặt phòng trên OTA" defaultValue={booking.externalId ?? ""} autoComplete="off" />
        </div>
        <TextareaField name="notes" label="Ghi chú" defaultValue={booking.notes} />
        <SubmitButton variant="outline">Lưu thông tin</SubmitButton>
      </ActionForm>
      {booking.type === "LONG_TERM" && booking.status !== "CANCELLED" && booking.status !== "NO_SHOW" && (
        <p className="mt-4 flex flex-wrap gap-2 border-t pt-4">
          <Link href={`/dat-phong/${booking.id}/hop-dong`} className={buttonVariants()}>
            Soạn hợp đồng Việt – Anh
          </Link>
          {(booking.status === "CHECKED_IN" || booking.renewed > 0) && (
            <Link href={`/dat-phong/${booking.id}/gia-han`} className={buttonVariants({ variant: "outline" })}>
              {booking.status === "CHECKED_IN" ? "Gia hạn hợp đồng" : "Phụ lục gia hạn"}
            </Link>
          )}
        </p>
      )}
      <ActionForm action={saveContractAction} resetOnSuccess className="mt-4 space-y-2 border-t pt-4">
        <input type="hidden" name="id" value={booking.id} />
        {booking.hasContract && (
          <p className="text-sm">
            <a href={`/api/hop-dong/${booking.id}`} className={linkClass}>
              Tải hợp đồng hiện có
            </a>
          </p>
        )}
        <FileField name="contract" label={booking.hasContract ? "Thay bằng file khác (PDF)" : "Hợp đồng đã ký (PDF)"} accept="application/pdf" required />
        <SubmitButton variant="outline">Tải lên</SubmitButton>
      </ActionForm>
    </Section>
  );
}

function SlipsCard({ booking }: { booking: Booking }) {
  const [first, second, third] = [
    { href: "xac-nhan", label: "Phiếu xác nhận đặt phòng" },
    { href: "phieu-nhan-phong", label: "Phiếu nhận phòng" },
    { href: "ban-giao", label: "Biên bản bàn giao" },
  ];
  // Khách chưa tới thì cần gửi xác nhận, tới rồi thì cần phiếu để ký.
  const main = booking.status === "CONFIRMED" ? first : second;
  return (
    <Section title="Phiếu cho khách" description={booking.confirmSentAt ? `Đã gửi phiếu xác nhận lúc ${formatDateTime(booking.confirmSentAt)}, bởi ${booking.confirmSentBy}.` : "Phiếu xác nhận gửi trước khi khách đến. Phiếu nhận phòng và biên bản bàn giao in ra để ký lúc giao phòng."}>
      <div className="flex flex-wrap gap-2">
        {[first, second, third].map((x) => (
          <Link key={x.href} href={`/dat-phong/${booking.id}/${x.href}`} className={buttonVariants({ variant: x === main ? "default" : "outline" })}>
            {x.label}
          </Link>
        ))}
      </div>
    </Section>
  );
}

function MessagesCard({ email, messages }: NonNullable<Awaited<ReturnType<typeof guestMessages>>>) {
  return (
    <Section title="Tin nhắn cho khách" description="App soạn sẵn, bạn sửa lại nếu cần rồi chép sang Zalo hoặc WhatsApp. App không tự gửi.">
      <div className="divide-y">
        {messages.map((m) => (
          <details key={m.key}>
            <summary className={summaryClass}>{m.label}</summary>
            <MessageBox key={m.text} label="Nội dung, sửa được" message={m.text} email={email} subject={m.subject} />
          </details>
        ))}
      </div>
    </Section>
  );
}

function VisitorsCard({ booking, visitors, known }: { booking: Booking; visitors: Awaited<ReturnType<typeof visitorsOf>>; known: Awaited<ReturnType<typeof knownVisitors>> }) {
  return (
    <Section title={`Người đến thăm (${visitors.length})`}>
      {visitors.length > 0 && (
        <ul className="-mx-3 divide-y">
          {visitors.map((v) => (
            <VisitorRow key={v.id} v={v} />
          ))}
        </ul>
      )}
      {booking.status === "CHECKED_IN" && (
        <details>
          <summary className={summaryClass}>Ghi người đến thăm</summary>
          <VisitorForm known={known}>
            <input type="hidden" name="bookingId" value={booking.id} />
          </VisitorForm>
        </details>
      )}
    </Section>
  );
}

function HistoryCard({ booking }: { booking: Booking }) {
  if (!booking.changes.length && !booking.readings.length && booking.stays.length < 2) return null;
  return (
    <Section title="Lịch sử">
      <div className="space-y-4 text-sm">
        {booking.stays.length > 1 && (
          <ul className="space-y-1">
            {booking.stays.map((s) => (
              <li key={s.id}>
                <span className="font-medium">{s.room.roomNumber}</span>: {formatDay(s.fromDate)} đến {formatDay(s.toDate)}
              </li>
            ))}
          </ul>
        )}
        {booking.changes.length > 0 && (
          <ul className="divide-y">
            {booking.changes.map((c) => (
              <li key={c.id} className="py-2 first:pt-0">
                <p>
                  <span className="font-medium">{CHANGE_TYPE[c.type]}</span>: {c.oldValue} → {c.newValue}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(c.createdAt)}
                  {c.notes && ` · ${c.notes}`}
                </p>
              </li>
            ))}
          </ul>
        )}
        {booking.readings.length > 0 && (
          <ul className="space-y-1">
            {booking.readings.map((r) => (
              <li key={r.id}>
                {formatDay(r.readDate)} · {r.room.roomNumber} · {READING_KIND[r.kind]}: điện {r.electric === null ? "không ghi" : formatReading(r.electric)}, nước {r.water === null ? "không ghi" : formatReading(r.water)}
                {(
                  [
                    [r.hasElectricPhoto, "dien", "Ảnh đồng hồ điện"],
                    [r.hasWaterPhoto, "nuoc", "Ảnh đồng hồ nước"],
                  ] as const
                ).map(
                  ([has, kind, label]) =>
                    has && (
                      <a key={kind} href={`/api/dong-ho/${r.id}/${kind}`} target="_blank" rel="noreferrer" className={cn(linkClass, "ml-2")}>
                        {label}
                      </a>
                    ),
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { createBookingAction, quoteAction, type Quote } from "@/app/stay-actions";
import { ActionForm, CheckField, MoneyField, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { GuestPicker } from "@/components/guest-picker";
import { Section } from "@/components/section";
import { addDays, addMonths, daysBetween, formatLongDay, isDay } from "@/lib/dates";
import { BOOKING_SOURCE } from "@/lib/labels";
import { formatAmount, formatVnd } from "@/lib/money";
import { cn } from "@/lib/utils";

type Room = { id: number; roomNumber: string; roomType: string; maxGuests: number };
const toNumber = (v: string) => Number(v.replace(/\D/g, "")) || 0;

export function BookingForm({
  rooms,
  roomId: initialRoom,
  from: initialFrom,
  countryOptions,
}: {
  rooms: Room[];
  roomId?: number;
  from: string;
  countryOptions: React.ReactNode;
}) {
  const [type, setType] = useState<"SHORT_TERM" | "LONG_TERM">("SHORT_TERM");
  const [roomId, setRoomId] = useState(initialRoom ? String(initialRoom) : "");
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(addDays(initialFrom, 1));
  const [source, setSource] = useState("DIRECT");
  const [quote, setQuote] = useState<{ key: string; result: Quote } | null>(null);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [monthly, setMonthly] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<string | null>(null);

  const ready = !!roomId && isDay(from) && isDay(to) && from < to;
  const key = `${roomId}|${from}|${to}`;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    quoteAction(Number(roomId), from, to).then(
      (result) => live && setQuote({ key, result }),
      () => live && setQuote({ key, result: { ok: false, message: "Không xem trước được giá. Kiểm tra kết nối mạng." } }),
    );
    return () => {
      live = false;
    };
  }, [ready, key, roomId, from, to]);

  const current = ready && quote?.key === key ? quote.result : null;
  const data = current?.ok ? current.data : null;
  const priceOf = (n: { date: string; price: number }) => edited[n.date] ?? formatAmount(n.price);
  const total = data?.nights.reduce((sum, n) => sum + toNumber(priceOf(n)), 0) ?? 0;
  const monthlyValue = monthly ?? (data ? formatAmount(data.monthlyPrice) : "");

  const changeFrom = (value: string) => {
    setFrom(value);
    if (!isDay(value)) return;
    if (type === "LONG_TERM") setTo(addMonths(value, 1));
    else if (to <= value) setTo(addDays(value, 1));
  };
  const changeType = (value: typeof type) => {
    setType(value);
    if (!isDay(from)) return;
    if (value === "LONG_TERM" && to < addMonths(from, 1)) setTo(addMonths(from, 6));
    if (value === "SHORT_TERM" && daysBetween(from, to) > 90) setTo(addDays(from, 1));
  };

  return (
    <ActionForm action={createBookingAction} className="space-y-5">
      <Section title="Phòng và ngày">
        <fieldset className="mb-4 grid max-w-sm grid-cols-2 gap-2">
          <legend className="mb-1.5 text-sm font-medium">Loại thuê</legend>
          {(["SHORT_TERM", "LONG_TERM"] as const).map((t) => (
            <label
              key={t}
              className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium", type === t && "border-primary bg-primary/10")}
            >
              <input type="radio" name="type" value={t} checked={type === t} onChange={() => changeType(t)} className="accent-primary" />
              {t === "SHORT_TERM" ? "Ngắn hạn, theo đêm" : "Dài hạn, theo tháng"}
            </label>
          ))}
        </fieldset>
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
          <SelectField
            name="roomId"
            label="Phòng"
            value={roomId}
            onChange={(e) => {
              setRoomId(e.target.value);
              setMonthly(null);
              setDeposit(null);
              setEdited({});
            }}
            required
          >
            <option value="">Chọn phòng</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.roomNumber} · {r.roomType}, {r.maxGuests} người
              </option>
            ))}
          </SelectField>
          <TextField name="checkInDate" label="Ngày nhận" type="date" value={from} onChange={(e) => changeFrom(e.target.value)} required />
          <TextField
            name="checkOutDate"
            label="Ngày trả"
            type="date"
            value={to}
            min={isDay(from) ? addDays(from, 1) : undefined}
            onChange={(e) => setTo(e.target.value)}
            hint={ready ? `${daysBetween(from, to)} đêm` : undefined}
            required
          />
        </div>
        <div aria-live="polite">
          {current && !current.ok && <Notice bad>{current.message}</Notice>}
          {data && (data.conflict ? <Notice bad>Phòng không trống. {data.conflict}</Notice> : <Notice>Phòng {data.roomNumber} trống trong khoảng này.</Notice>)}
        </div>
      </Section>

      <Section title="Khách">
        <GuestPicker countryOptions={countryOptions} stay={{ from, to }} />
        <p className="mt-2 text-xs text-muted-foreground">Người đi cùng và giấy tờ thêm ở bước sau.</p>
      </Section>

      {type === "SHORT_TERM" ? (
        data && (
          <Section title="Giá từng đêm" description="Sửa thẳng vào ô nếu bạn đã thỏa thuận giá khác.">
            {data.nights.length === 0 ? (
              <p className="text-sm">Ngắn hạn tối đa 90 đêm. Hãy chọn dài hạn.</p>
            ) : (
              <>
                <div className="grid max-h-96 gap-x-4 gap-y-2 overflow-y-auto p-1 sm:grid-cols-3">
                  {data.nights.map((n) => (
                    <MoneyField
                      key={n.date}
                      name={`prices.${n.date}`}
                      label={formatLongDay(n.date)}
                      hint={n.label || "Giá thường"}
                      value={priceOf(n)}
                      onChange={(e) => setEdited({ ...edited, [n.date]: e.target.value })}
                    />
                  ))}
                </div>
                <p className="mt-3 border-t pt-3 text-sm">
                  Tổng {data.nights.length} đêm: <strong className="text-lg tabular-nums">{formatVnd(total)}</strong>
                </p>
              </>
            )}
          </Section>
        )
      ) : (
        <Section title="Giá thuê và cọc" description="Tiền cọc là tiền giữ hộ khách, không tính vào doanh thu.">
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <MoneyField name="monthlyPrice" label="Tiền phòng mỗi tháng (₫)" value={monthlyValue} onChange={(e) => setMonthly(e.target.value)} required />
            <MoneyField name="depositRequired" label="Tiền cọc (₫)" hint="Mặc định 1 tháng tiền phòng." value={deposit ?? monthlyValue} onChange={(e) => setDeposit(e.target.value)} required />
          </div>
          {toNumber(deposit ?? monthlyValue) < toNumber(monthlyValue) && <CheckField name="acceptLowDeposit" label="Tôi đồng ý nhận cọc thấp hơn 1 tháng" />}
        </Section>
      )}

      <Section title="Thông tin thêm">
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          <SelectField name="source" label="Nguồn khách" value={source} onChange={(e) => setSource(e.target.value)}>
            {Object.entries(BOOKING_SOURCE).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </SelectField>
          {["AIRBNB", "BOOKING", "AGODA"].includes(source) && <TextField name="externalId" label="Mã đặt phòng trên kênh đó" autoComplete="off" />}
        </div>
        <TextareaField name="notes" label="Ghi chú" className="mt-2" />
      </Section>
      <SubmitButton className="w-full sm:w-auto">Tạo booking</SubmitButton>
    </ActionForm>
  );
}

function Notice({ bad, children }: { bad?: boolean; children: React.ReactNode }) {
  return <p className={cn("mt-3 rounded-lg px-3 py-2 text-sm", bad ? "bg-red-50 text-red-900" : "bg-emerald-50 text-emerald-900")}>{children}</p>;
}

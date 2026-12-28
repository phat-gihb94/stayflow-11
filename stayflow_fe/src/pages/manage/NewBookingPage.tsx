import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { FieldInput, MoneyInput, clean, type Field, type Values } from "@/components/fields";
import { Chips, Search } from "@/components/filters";
import { Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { defaultFees, FeeRows, feesBody, type Fee } from "@/features/fees";
import { bookerFields, guestBody, newGuest } from "@/features/guest-form";
import { uploadIdPhotos } from "@/features/id-photos";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { addDays, addMonths, country, date, money, nightsBetween, today, weekdayName } from "@/lib/format";
import { method, options } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { api, type ApiError } from "@/services/api";
import type { BookingDetail, BookingRequest, Calendar, ExtraService, Guest, List, Quote } from "@/types";

/** Mở từ một yêu cầu trên trang giới thiệu (?request=ID): chờ tải yêu cầu xong mới dựng form để điền sẵn. */
export default function NewBookingPage() {
  const [params] = useSearchParams();
  const id = params.get("request");
  const query = useApi<List<BookingRequest>>(id ? "/booking-requests" : null, { id: id ?? "" });
  if (id && !query.data) return <Page form title="Tạo đặt phòng" guide="newBooking"><Loaded query={query}>{() => null}</Loaded></Page>;
  return <NewBooking request={query.data?.items[0]} />;
}

/** Ô để điền sẵn cách liên hệ. Tài khoản KakaoTalk, WeChat... không có ô riêng nên ghi vào ghi chú. Yêu cầu cũ chưa lưu kênh thì đoán theo dấu @. */
const contactField = (r: BookingRequest) => (r.contact_input === "ACCOUNT" ? "notes" : r.contact_input === "EMAIL" || (!r.contact_input && r.contact.includes("@")) ? "email" : "phone");

function NewBooking({ request }: { request?: BookingRequest }) {
  const [params] = useSearchParams();
  const start = params.get("from") ?? today();
  const [v, setV] = useState<Values>({ type: "SHORT_TERM", source: "DIRECT", check_in: start, check_out: addDays(start, 1), prepaid_method: "TRANSFER", notes: "", ...(request && { type: request.type, check_in: request.check_in, check_out: request.check_out, notes: [request.note, contactField(request) === "notes" && `${request.contact_name}: ${request.contact}`].filter(Boolean).join("\n") }) });
  const [rooms, setRooms] = useState<number[]>(params.get("room") ? [Number(params.get("room"))] : []);
  const [mode, setMode] = useState("new");
  const [guest, setGuest] = useState<Values>(() => ({ ...newGuest, ...(request && { full_name: request.full_name, ...(contactField(request) !== "notes" && { [contactField(request)]: request.contact }) }) }));
  const [picked, setPicked] = useState<Guest | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ownFees, setOwnFees] = useState<Fee[] | null>(null);
  const services = useApi<ExtraService[]>("/services").data;
  const fees = ownFees ?? defaultFees(services ?? [], rooms[0]);
  const [warning, setWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const { can } = useAuth();
  const catalog = useCatalog();
  const purpose = catalog.purposes()[0]?.value;
  const client = useQueryClient();
  const navigate = useNavigate();
  const set = (patch: Values) => { setV((x) => ({ ...x, ...patch })); setWarning(""); };
  const long = v.type === "LONG_TERM";
  const nights = nightsBetween(v.check_in, v.check_out);
  const valid = nights > 0;

  const calendar = useApi<Calendar>(valid ? "/calendar" : null, { from: v.check_in, to: nights > 92 ? addDays(v.check_in, 92) : v.check_out });
  const quotes = useQuery({
    queryKey: ["quote", rooms, v.type, v.check_in, v.check_out], enabled: valid && rooms.length > 0,
    queryFn: () => Promise.all(rooms.map((room_id) => api.post<Quote>("/bookings/quote", { room_id, type: v.type, check_in: v.check_in, check_out: v.check_out }))),
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    if (!rooms.length) { setErrors({ room_ids: "Hãy chọn ít nhất một phòng." }); return; }
    if (mode === "old" && !picked) { setErrors({ guest: "Hãy chọn khách." }); return; }
    setBusy(true);
    try {
      const { prepaid, prepaid_method, external_id, ...rest } = v;
      const ids = await api.post<number[]>("/bookings", {
        stay_purpose: purpose, ...clean(rest), ...(channel?.asks_code && { external_id }), room_ids: rooms, confirm: warning !== "", ...(mode === "old" ? { guest_id: picked!.id } : { guest: guestBody(guest) }),
        ...(!long && { night_prices: prices }), ...(prepaid && !long && rooms.length === 1 && { prepaid: { amount: prepaid, method: prepaid_method } }),
        ...(long && { fees: feesBody(fees) }),
      });
      if (mode === "new" && guest.photos) {
        const booking = await api.get<BookingDetail>(`/bookings/${ids[0]}`).catch(() => null);
        if (booking) await uploadIdPhotos(booking.primary_guest_id, guest);
        else toast.warning("Đã đặt phòng, nhưng chưa tải được ảnh giấy tờ. Hãy mở hồ sơ khách để tải lại.");
      }
      if (request) await api.post(`/booking-requests/${request.id}/status`, { status: "CONVERTED", booking_id: ids[0] }).catch(() => toast.warning("Đã đặt phòng, nhưng chưa đánh dấu được yêu cầu. Hãy mở Yêu cầu đặt phòng để kiểm tra."));
      await client.invalidateQueries();
      toast.success(ids.length > 1 ? `Đã đặt ${ids.length} phòng cho đoàn.` : "Đã lưu đặt phòng.");
      navigate(`/manage/bookings/${ids[0]}`);
    } catch (err) {
      const x = err as ApiError;
      if (x.code === "CONFIRM") setWarning(x.message);
      else setErrors(Object.fromEntries([["form", x.message], ...Object.entries(x.fields ?? {}).map(([k, m]) => [k.replace("guest.", ""), m])]));
    } finally {
      setBusy(false);
    }
  }

  const channel = catalog.of("SOURCE").find((l) => l.code === v.source);
  const time: Field[] = [
    { name: "check_in", label: "Ngày nhận", type: "date", required: true, half: true }, { name: "check_out", label: "Ngày trả", type: "date", required: true, half: true, min: addDays(v.check_in || today(), 1), hint: valid ? (long ? undefined : `${nights} đêm`) : "Phải sau ngày nhận." },
    { name: "source", label: "Khách đến từ", type: "select", options: catalog.sources(), half: true }, { name: "stay_purpose", label: "Lý do lưu trú", type: "select", options: catalog.purposes(), half: true, hint: "Dùng khi khai báo lưu trú." },
    ...(channel?.asks_code ? [{ name: "external_id", label: `Mã đặt phòng trên ${channel.name_vi}`, half: true, hint: "Chép từ thông báo của kênh, để đối chiếu khi khách tới." }] : []),
  ];
  const total = quotes.data?.reduce((a, q) => a + (q.nights ? q.nights.reduce((n, x) => n + (prices[x.date] ?? x.price), 0) : 0), 0) ?? 0;

  return (
    <Page form title="Tạo đặt phòng" guide="newBooking">
      <form onSubmit={submit} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid gap-5">
          <Panel title="Thời gian" action={<Chips label="Loại thuê" value={v.type} onChange={(type) => { setPrices({}); set({ type, check_out: type === "LONG_TERM" ? addMonths(v.check_in, 6) : addDays(v.check_in, 1) }); }} options={[{ value: "SHORT_TERM", label: "Theo đêm" }, { value: "LONG_TERM", label: "Theo tháng" }]} />}>
            <div className="grid grid-cols-2 gap-4">{time.map((f) => <FieldInput key={f.name} field={f} values={{ stay_purpose: purpose, ...v }} error={errors[f.name]} set={(p) => { if (p.check_in && !p.check_out && p.check_in >= v.check_out) p.check_out = long ? addMonths(p.check_in, 6) : addDays(p.check_in, 1); setPrices({}); set(p); }} />)}</div>
          </Panel>
          <Panel title="Phòng" action={rooms.length > 1 && <span className="text-sm text-muted-foreground">Đoàn {rooms.length} phòng</span>}>
            {valid && <Loaded query={calendar}>{(c) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{c.rooms.map((r) => {
              const taken = c.bookings.some((b) => b.room_id === r.id && ["CONFIRMED", "CHECKED_IN"].includes(b.status) && b.check_in < v.check_out && b.check_out > v.check_in);
              const blocked = c.blocks.some((b) => b.room_id === r.id && b.start_date < v.check_out && b.end_date > v.check_in);
              const on = rooms.includes(r.id);
              return <button type="button" key={r.id} disabled={(taken || blocked) && !on} aria-pressed={on} onClick={() => { setRooms(on ? rooms.filter((x) => x !== r.id) : [...rooms, r.id]); setPrices({}); setWarning(""); }} className={cn("rounded-lg border p-3 text-left text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground", on ? "border-primary bg-accent ring-1 ring-primary" : "hover:border-primary/50")}><b className="block">{r.room_number}</b><span className={cn("text-xs", on && (taken || blocked) ? "text-destructive" : "text-muted-foreground")}>{taken ? "Đã có khách" : blocked ? catalog.states.MAINTENANCE?.label : money(long ? r.monthly_price : r.daily_price)}</span></button>;
            })}</div>}</Loaded>}
            {errors.room_ids && <p className="mt-3 text-sm text-destructive">{errors.room_ids}</p>}
          </Panel>
          <Panel title="Người đặt" action={<Chips label="Khách" value={mode} onChange={setMode} options={[{ value: "new", label: "Khách mới" }, { value: "old", label: "Khách cũ" }]} />}>
            {mode === "new" ? <div className="grid grid-cols-2 gap-4">{bookerFields(guest).filter((f) => !f.show || f.show(guest)).map((f) => <FieldInput key={f.name} field={f} values={guest} error={errors[f.name]} set={(p) => setGuest((g) => ({ ...g, ...p }))} />)}</div> : <GuestPicker picked={picked} onPick={setPicked} />}
            {errors.guest && <p className="mt-3 text-sm text-destructive">{errors.guest}</p>}
          </Panel>
        </div>
        <Panel title="Tiền" className="xl:sticky xl:top-5">
          {!rooms.length && <p className="text-sm text-muted-foreground">Chọn phòng để xem giá.</p>}
          {!long && rooms.length > 0 && quotes.data?.[0]?.nights && (
            <div className="space-y-4">
              {rooms.length === 1 ? <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">{quotes.data[0].nights.map((n) => <li key={n.date} className="flex items-center gap-3 text-sm"><span className="flex-1">{weekdayName(n.date)} {date(n.date).slice(0, 5)}{n.label && <span className="block text-xs text-muted-foreground">{n.label}</span>}</span><MoneyInput aria-label={`Giá đêm ${date(n.date)}`} className="h-8 w-36 text-right" value={prices[n.date] ?? n.price} onChange={(x) => setPrices((p) => ({ ...p, [n.date]: x === "" ? 0 : x }))} /></li>)}</ul> : <p className="text-sm text-muted-foreground">Mỗi phòng có hóa đơn riêng, tính theo giá đang niêm yết.</p>}
              <p className="flex items-baseline justify-between border-t pt-3"><span>Tổng tiền phòng</span><b className="text-xl tabular-nums">{money(total)}</b></p>
              {quotes.data[0].tax_mode === "ADDED" && <p className="text-sm text-muted-foreground">Chưa gồm thuế. Hóa đơn sẽ cộng thêm theo thuế suất trong Thông số hệ thống.</p>}
              {rooms.length === 1 && can("payments:create") && <div className="grid grid-cols-2 gap-3"><FieldInput field={{ name: "prepaid", label: "Khách trả trước", type: "money" }} values={v} set={set} /><FieldInput field={{ name: "prepaid_method", label: "Cách trả", type: "select", options: options(method, "DEPOSIT") }} values={v} set={set} /></div>}
            </div>
          )}
          {long && rooms.length > 0 && quotes.data?.[0]?.monthly_price !== undefined && (
            <div className="grid grid-cols-2 gap-4">
              <FieldInput field={{ name: "monthly_price", label: "Giá mỗi tháng", type: "money", placeholder: money(quotes.data[0].monthly_price).replace(" ₫", ""), hint: "Để trống thì lấy giá niêm yết của phòng." }} values={v} set={set} />
              <FieldInput field={{ name: "deposit_required", label: "Tiền cọc", type: "money", hint: "Để trống thì bằng 1 tháng tiền phòng." }} values={v} set={set} />
              <fieldset className="col-span-2"><legend className="mb-2 text-sm font-medium">Phí hằng tháng</legend><FeeRows value={fees} onChange={setOwnFees} room={rooms[0]} /></fieldset>
              <p className="col-span-2 rounded-md bg-muted p-3 text-sm">Tháng đầu ở {quotes.data[0].first_nights} đêm, tính {quotes.data[0].first_percent}%: <b>{money(Math.round(((v.monthly_price || quotes.data[0].monthly_price) * (quotes.data[0].first_percent ?? 100)) / 100))}</b></p>
            </div>
          )}
          {quotes.isError && <p className="text-sm text-destructive">{quotes.error.message}</p>}
          <div className="mt-4 grid grid-cols-2 gap-4 *:col-span-2"><FieldInput field={{ name: "notes", label: "Ghi chú", type: "textarea" }} values={v} set={set} />
            {warning && <p role="alert" className="rounded-md bg-[var(--st-dirty-bg)] p-3 text-sm">{warning}</p>}
            {errors.form && <p role="alert" className="rounded-md bg-[var(--st-maintenance-bg)] p-3 text-sm text-destructive">{errors.form}</p>}
            <Button type="submit" size="lg" disabled={busy || !valid}>{busy ? "Đang lưu…" : warning ? "Vẫn đặt phòng" : "Lưu đặt phòng"}</Button></div>
        </Panel>
      </form>
    </Page>
  );
}

export function GuestPicker({ picked, onPick }: { picked: Guest | null; onPick: (g: Guest) => void }) {
  const [search, setSearch] = useState("");
  const query = useApi<List<Guest>>("/guests", { search, limit: 8 });
  return (
    <div className="space-y-3"><Search value={search} onChange={setSearch} placeholder="Tìm tên khách" />
      <Loaded query={query}>{(d) => d.items.length ? <ul className="divide-y rounded-md border text-sm">{d.items.map((g) => <li key={g.id}><button type="button" aria-pressed={picked?.id === g.id} onClick={() => onPick(g)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-muted", picked?.id === g.id && "bg-accent font-semibold")}><span>{g.full_name}</span><span className="text-xs font-normal text-muted-foreground">{country(g.nationality)}, đã ở {g.stay_count} lần</span></button></li>)}</ul> : <p className="text-sm text-muted-foreground">Không tìm thấy khách nào.</p>}</Loaded>
    </div>
  );
}

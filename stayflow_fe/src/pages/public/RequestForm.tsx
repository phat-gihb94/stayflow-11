import { IconCheck } from "@tabler/icons-react";
import { useState, type FormEvent } from "react";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { VnClock } from "@/components/vn-clock";
import { addDays, addMonths, today } from "@/lib/format";
import { pickText, say, type Lang } from "@/lib/i18n";
import { useApi } from "@/features/useApi";
import type { PublicInfo } from "@/types";
import { cn } from "@/lib/utils";
import { api, type ApiError } from "@/services/api";

const texts = {
  name: ["Họ và tên", "Full name"],
  via: ["Liên hệ lại qua", "Contact me by"],
  PHONE: ["Số điện thoại", "Phone number"],
  EMAIL: ["Địa chỉ email", "Email address"],
  ACCOUNT: ["ID hoặc tên tài khoản", "ID or username"],
  abroad: ["Số nước ngoài thì ghi cả mã nước, ví dụ +82.", "Include the country code, for example +82."],
  type: ["Muốn thuê", "Stay type"],
  night: ["Theo đêm", "Nightly"],
  month: ["Theo tháng", "Monthly"],
  in: ["Ngày đến", "Arrival"],
  out: ["Ngày đi", "Departure"],
  guests: ["Số người", "Guests"],
  note: ["Lời nhắn", "Message"],
  consent: ["Tôi đồng ý để tòa nhà lưu thông tin này và liên hệ lại. Yêu cầu không thành đặt phòng sẽ bị xóa sau {days} ngày.", "I agree that the property may store these details to contact me. Requests that do not become bookings are deleted after {days} days."],
  send: ["Gửi yêu cầu", "Send request"],
  sending: ["Đang gửi…", "Sending…"],
  done: ["Đã gửi yêu cầu", "Request sent"],
  after: ["Chúng tôi sẽ liên hệ lại để báo phòng và giá. Phòng chỉ được giữ sau khi chúng tôi xác nhận.", "We will contact you with availability and price. A room is held only after we confirm."],
  again: ["Gửi yêu cầu khác", "Send another request"],
  agree: ["Hãy đánh dấu đồng ý để chúng tôi được liên hệ lại.", "Please tick this box so we may contact you."],
  where: ["Yêu cầu tới thẳng người quản lý tòa nhà, không qua bên thứ ba.", "Your request goes straight to the building manager, not to a third party."],
} as const;
type Key = keyof typeof texts;

export function RequestForm({ lang, initial, compact }: { lang: Lang; initial?: Values; compact?: boolean }) {
  const empty = (): Values => ({ type: "SHORT_TERM", check_in: addDays(today(), 1), check_out: addDays(today(), 2), guests: 2, consent: false, website: "", ...initial });
  const { data: p } = useApi<PublicInfo>("/public/property");
  const [v, setV] = useState<Values>(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const t = Object.fromEntries(Object.entries(texts).map(([k, [vi, en]]) => [k, say(lang, vi, en, { days: p?.request_keep_days ?? "…" })])) as Record<Key, string>;
  // Danh sách kênh lấy từ Danh mục; đổi kênh thì xóa ô cũ vì số điện thoại không dùng làm email được.
  const contacts = p?.contacts ?? [];
  const via = contacts.find((c) => c.code === v.contact_via) ?? contacts[0];
  const input = via?.input || "PHONE";
  const other = (en: string) => say(lang, en, en);
  const set = (p: Values) => setV((x) => { const n = { ...x, ...p }; if (p.contact_via && contacts.find((c) => c.code === p.contact_via)?.input !== input) n.contact = ""; if (p.type) n.check_out = p.type === "LONG_TERM" ? addMonths(n.check_in, 1) : addDays(n.check_in, 1); else if (p.check_in && p.check_in >= x.check_out) n.check_out = n.type === "LONG_TERM" ? addMonths(p.check_in, 1) : addDays(p.check_in, 1); return n; });
  const fields: Field[] = [
    { name: "full_name", label: t.name, required: true },
    { name: "contact_via", label: t.via, type: "select", required: true, half: true, options: contacts.map((c) => ({ value: c.code, label: pickText(lang, c.name.vi, c.name.en, c.name.i18n) })) },
    { name: "contact", label: t[input], type: input === "EMAIL" ? "email" : input === "PHONE" ? "tel" : "text", required: true, half: true, hint: input === "PHONE" && lang !== "vi" ? t.abroad : undefined },
    { name: "check_in", label: t.in, type: "date", required: true, half: true, min: today() }, { name: "check_out", label: t.out, type: "date", required: true, half: true, min: addDays(v.check_in || today(), 1) },
    { name: "type", label: t.type, type: "select", half: true, options: [{ value: "SHORT_TERM", label: t.night }, { value: "LONG_TERM", label: t.month }] }, { name: "guests", label: t.guests, type: "number", whole: true, required: true, half: true, min: "1", max: "30" },
    { name: "note", label: t.note, type: "textarea" }, { name: "consent", label: t.consent, type: "checkbox" },
  ];
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.consent) { setErrors({ consent: t.agree }); return; }
    setBusy(true);
    setErrors({});
    try {
      await api.post("/public/booking-requests", { ...v, contact_via: via?.code, lang });
      setSent(true);
    } catch (x) {
      const err = x as ApiError;
      const fields = Object.keys(err.fields ?? {});
      if (lang !== "vi") setErrors(fields.length ? Object.fromEntries(fields.map((k) => [k, other("Please check this field.")])) : { form: other(err.status === 429 ? "Too many requests. Please try again later or call us." : "We could not send this. Please try again or call us.") });
      else setErrors(fields.length ? err.fields : { form: err.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={cn("rounded-2xl bg-card p-5 text-card-foreground md:p-7", compact && "border md:p-5")}>
      {sent ? <div role="status" className="py-8 text-center"><IconCheck className="mx-auto mb-3 size-10 text-[var(--st-ready)]" /><p className="text-xl font-semibold">{t.done}</p><p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">{t.after}</p><Button variant="outline" className="mt-5" onClick={() => { setV(empty()); setSent(false); }}>{t.again}</Button></div> : (
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <VnClock className="col-span-2 text-muted-foreground" />
          {fields.map((f) => <FieldInput key={f.name} field={f} values={{ ...v, contact_via: via?.code }} error={errors[f.name]} set={set} />)}
          <input name="website" tabIndex={-1} autoComplete="off" aria-hidden value={v.website} onChange={(e) => set({ website: e.target.value })} className="absolute -left-[9999px]" />
          {errors.form && <p role="alert" className="col-span-2 text-sm text-destructive">{errors.form}</p>}
          <Button type="submit" size="lg" className="col-span-2" disabled={busy}>{busy ? t.sending : t.send}</Button>
          <p className="col-span-2 -mt-1 text-center text-sm text-muted-foreground">{t.where}</p>
        </form>
      )}
    </div>
  );
}

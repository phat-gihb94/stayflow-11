import { IconFileTypeDocx, IconPrinter } from "@tabler/icons-react";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { Badge, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useAction } from "@/features/useApi";
import { date, money, today } from "@/lib/format";
import { api } from "@/services/api";
import type { BookingDetail, Renewal, RenewalOptions } from "@/types";

const month = (d: string) => date(d).slice(3);

/** Gia hạn hợp đồng thuê tháng: ngày trả mới, giá mới, cọc mới. Lưu xong thì in phụ lục cho hai bên ký. */
export function useRenewalForm(b: BookingDetail) {
  const open = useForm();
  return async () => {
    const o = await api.get<RenewalOptions>(`/bookings/${b.id}/renewals`);
    open({
      title: "Gia hạn hợp đồng", description: `Hợp đồng đang tới ${date(o.check_out)}, giá ${money(o.price)} mỗi tháng, cọc ${money(o.deposit)}. Lưu xong thì in phụ lục cho hai bên ký.`, action: "Lập phụ lục", done: "Đã lập phụ lục. In ở mục Phụ lục gia hạn.",
      initial: { check_out: o.new_check_out, price: o.price, price_from: o.price_months.at(-1), deposit: o.deposit, sign_date: today() },
      fields: [
        { name: "check_out", label: "Ngày trả phòng mới", type: "date", required: true, half: true, min: o.min_check_out }, { name: "sign_date", label: "Ngày ký", type: "date", required: true, half: true },
        { name: "price", label: "Giá mỗi tháng", type: "money", required: true, half: true }, { name: "deposit", label: "Tiền cọc", type: "money", half: true, hint: "Giữ nguyên hoặc tăng thêm." },
        { name: "price_from", label: "Tính giá mới từ tháng", type: "select", options: o.price_months.map((m) => ({ value: m, label: month(m) })), show: (v) => Number(v.price) !== o.price, hint: "Các tháng trước đó vẫn tính giá cũ." },
      ],
      submit: (v, confirm) => api.post(`/bookings/${b.id}/renewals`, { check_out: v.check_out, sign_date: v.sign_date, price: Number(v.price), deposit: Number(v.deposit || 0), price_from: v.price_from, version: o.version, confirm }),
    });
  };
}

export function RenewalPanel({ b }: { b: BookingDetail }) {
  const latest = b.renewals.find((r) => !r.cancelled_at)?.id;
  return <Panel title="Phụ lục gia hạn" flush><ul className="divide-y border-t text-sm">{b.renewals.map((r) => <Row key={r.id} r={r} last={r.id === latest && b.status === "CHECKED_IN"} />)}</ul></Panel>;
}

function Row({ r, last }: { r: Renewal; last: boolean }) {
  const { can } = useAuth();
  const open = useForm();
  const input = useRef<HTMLInputElement>(null);
  const upload = useAction("Đã mã hóa và lưu bản đã ký."), word = useAction();
  const papers = can("bookings:update") && can("guests:sensitive");
  return (
    <li className="px-5 py-3">
      <div className="flex items-start justify-between gap-3"><p className={r.cancelled_at ? "line-through opacity-60" : ""}><b className="font-medium">Phụ lục số {r.number}</b>, ký {date(r.sign_date)}</p>{r.cancelled_at ? <Badge>Đã hủy</Badge> : r.signed_file_id ? <Badge tone="ready">Có bản đã ký</Badge> : <Badge tone="maintenance">Chưa có bản ký</Badge>}</div>
      <ul className="mt-1 space-y-0.5 text-muted-foreground">
        <li>Ngày trả: {date(r.old_check_out)} → {date(r.new_check_out)}</li>
        {r.new_price !== r.old_price && <li>Giá tháng: {money(r.old_price)} → {money(r.new_price)}, từ tháng {month(r.price_from)}</li>}
        {r.new_deposit !== r.old_deposit && <li>Tiền cọc: {money(r.old_deposit)} → {money(r.new_deposit)}</li>}
      </ul>
      {papers && <div className="mt-2 -ml-2 flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" asChild><Link to={`/print/addendum/${r.id}`} target="_blank"><IconPrinter />In</Link></Button>
        <Button size="sm" variant="ghost" disabled={word.isPending} onClick={() => word.mutate(() => api.download("/papers/addendum/word", { id: r.id, name: `PL${r.number}` }))}><IconFileTypeDocx />Tải Word</Button>
        {r.signed_file_id && <Button size="sm" variant="ghost" asChild><a href={`/api/v1/files/${r.signed_file_id}`} target="_blank" rel="noreferrer">Xem bản đã ký</a></Button>}
        {!r.cancelled_at && <><input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" aria-label={`Chọn bản đã ký của phụ lục số ${r.number}`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload.mutate(() => api.upload(`/renewals/${r.id}/files`, f)); }} />
          <Button size="sm" variant="ghost" disabled={upload.isPending} onClick={() => input.current?.click()}>{upload.isPending ? "Đang tải lên…" : r.signed_file_id ? "Thay bản đã ký" : "Tải bản đã ký lên"}</Button></>}
        {last && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => open({ title: `Hủy phụ lục số ${r.number}?`, description: `Ngày trả về lại ${date(r.old_check_out)}, giá ${money(r.old_price)} mỗi tháng, cọc ${money(r.old_deposit)}.`, action: "Hủy phụ lục", danger: true, done: "Đã hủy phụ lục.", submit: () => api.post(`/renewals/${r.id}/cancel`) })}>Hủy phụ lục</Button>}
      </div>}
      {upload.error && <p role="alert" className="mt-2 text-sm text-destructive">{upload.error.message}</p>}
    </li>
  );
}

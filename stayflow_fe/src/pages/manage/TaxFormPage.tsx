import { IconAlertTriangle, IconChevronLeft, IconChevronRight, IconFileCode, IconFileSpreadsheet, IconPrinter } from "@tabler/icons-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { Chips } from "@/components/filters";
import { Badge, DataTable, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { addDays, date, money, num } from "@/lib/format";
import { longTermAs, options, taxBucket, taxKind, taxPeriod } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { api, type ApiError } from "@/services/api";
import type { TaxAmounts, TaxForm, TaxVersion } from "@/types";

type Bucket = keyof TaxAmounts;
const buckets = Object.keys(taxBucket) as Bucket[];
const business = (a: TaxAmounts) => a.lodging + a.goods + a.platform_self + a.platform_paid;
const link = "font-medium underline underline-offset-4";

export default function TaxFormPage() {
  const { get, set } = useFilters();
  const query = useApi<TaxForm>("/tax-form", { year: get("year") || undefined, period: get("period") || undefined });
  const { can } = useAuth();
  const download = useAction();
  return (
    <Page title="Tờ khai thuế" guide="taxForm">
      <Loaded query={query}>{(f) => <>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1"><Button size="icon" variant="outline" aria-label={`Năm ${f.year - 1}`} disabled={f.year <= 2026} onClick={() => set({ year: String(f.year - 1), period: "" })}><IconChevronLeft /></Button><b className="w-24 text-center text-sm">Năm {f.year}</b><Button size="icon" variant="outline" aria-label={`Năm ${f.year + 1}`} onClick={() => set({ year: String(f.year + 1), period: "" })}><IconChevronRight /></Button></div>
          <Chips label="Kỳ khai" value={f.period} onChange={(period) => set({ year: String(f.year), period })} options={options(taxPeriod)} />
          <p className="text-sm text-muted-foreground">Hạn nộp <b className="text-foreground">{date(f.deadline)}</b></p>
        </div>
        <Notices f={f} />
        <div className="grid items-stretch gap-5 md:grid-cols-2">{f.versions.map((v) => <Version key={v.kind} f={f} v={v} />)}</div>
        <p className="-mt-2 max-w-[90ch] text-xs text-muted-foreground">Hai bản lập từ cùng số liệu bên dưới, sửa một lần là cả hai cùng đổi. Mỗi kỳ chỉ nộp một bản; nên hỏi cơ quan thuế nhận bản nào. File XML làm theo cấu trúc của cổng thuế nhưng chưa được cổng xác nhận, hãy mở thử bằng HTKK trước khi nộp. App không tự nộp tờ khai.</p>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Numbers key={`${f.year}${f.period}${f.version}`} f={f} />
          <Duties f={f} />
        </div>
        <Panel title={`Các khoản đã cộng (${f.rows.length})`} flush action={<Button size="sm" variant="outline" disabled={download.isPending} onClick={() => download.mutate(() => api.download("/tax-book/export", { form: "S1A", from: f.range.from, to: addDays(f.range.to, -1) }))}><IconFileSpreadsheet />Sổ S1a-HKD cùng kỳ</Button>}>
          <div className="max-h-[28rem] overflow-y-auto"><DataTable rows={f.rows.map((r, i) => ({ ...r, i }))} rowKey={(r) => r.i} empty="Chưa có khoản nào trong kỳ này. Khoản tiền hiện ở đây khi khách trả phòng, hoặc khi lập phiếu tháng." columns={[
            { head: "Nội dung", cell: (r) => <Link to={`/manage/bookings/${r.booking_id}`} className="hover:underline"><b className="font-medium">{r.what}</b><span className="block text-xs text-muted-foreground">{[r.room, r.guest, r.ref].filter(Boolean).join(", ")}</span></Link> },
            { head: "Ngày", cell: (r) => date(r.date) },
            { head: "Ghi vào", cell: (r) => { const used = buckets.filter((b) => r.amounts[b] !== 0); return used.map((b) => taxBucket[b].short + (used.length > 1 ? ` ${num(r.amounts[b])}` : "")).join("; "); } },
            { head: "Số tiền", right: true, cell: (r) => <b>{money(r.total)}</b> }]} /></div>
        </Panel>
        {can("settings:manage") ? <Profile key={f.profile.version} f={f} /> : <Panel title="Thông tin người nộp thuế"><p className="text-sm">{f.absent.length ? `Còn thiếu ${f.absent.join(", ")}. Nhờ quản lý nhập ở trang này.` : `${f.shown.name}, mã số thuế ${f.shown.tax_code}`}</p></Panel>}
        <p className="max-w-prose text-xs text-muted-foreground">Người nộp thuế tự chịu trách nhiệm về số liệu đã khai (Điều 13 Nghị định 68/2026/NĐ-CP). Cách tính trong app theo quy định tra cứu ngày 27/12/2026, luật có thể thay đổi sau đó.</p>
      </>}</Loaded>
    </Page>
  );
}

const Warn = ({ children, strong }: { children: ReactNode; strong?: boolean }) => (
  <div role={strong ? "alert" : "note"} className={cn("flex gap-2.5 rounded-lg px-4 py-3 text-sm", strong ? "bg-[var(--st-maintenance-bg)]" : "bg-[var(--st-dirty-bg)]")}><IconAlertTriangle aria-hidden className={cn("size-5 shrink-0", strong ? "text-[var(--st-maintenance)]" : "text-[var(--st-dirty)]")} /><div className="min-w-0 max-w-[90ch]">{children}</div></div>
);

function Notices({ f }: { f: TaxForm }) {
  const e = f.estimate, withheld = f.input.withheld_vat + f.input.withheld_pit;
  return (
    <div className="grid gap-2.5">
      {e.over && <Warn strong>Doanh thu kinh doanh năm {f.year} là {money(e.business)}, đã vượt ngưỡng {money(f.threshold)}. Phải khai thuế theo quý bằng mẫu 01/CNKD và dùng hóa đơn điện tử. App chưa lập mẫu này, hãy nhờ cơ quan thuế hoặc đại lý thuế hướng dẫn.</Warn>}
      {!f.blocked && !f.fits.includes(f.period) && <Warn>Kỳ này không khớp với ngày bắt đầu kinh doanh{f.profile.start_date && ` ${date(f.profile.start_date)}`}. Năm {f.year} nên khai: {f.fits.map((p) => taxPeriod[p].toLowerCase()).join(" và ")}.</Warn>}
      {!f.blocked && !f.profile.start_date && <Warn>Chưa nhập ngày bắt đầu kinh doanh ở cuối trang. Nhà mới mở trong năm {f.year} phải khai theo 6 tháng, không khai cả năm.</Warn>}
      {!f.blocked && !f.ended && <Warn>Kỳ này chưa kết thúc, doanh thu còn thay đổi. Nên lập tờ khai từ ngày {date(f.range.to)}.</Warn>}
      {f.versions.some((v) => v.estimate.unclear) && <Warn>Khách theo đêm và khách theo tháng đều chưa vượt ngưỡng, nhưng cộng lại là {money(e.total)}, đã quá {money(f.threshold)}. Vì vậy bản gộp chung không lập được. Quy định chưa nói rõ có phải cộng chung không. Hãy hỏi cơ quan thuế bằng văn bản trước khi nộp.</Warn>}
      {f.missing.length > 0 && <Warn>Doanh thu có thể còn thiếu:<ul className="mt-1 list-disc space-y-0.5 pl-5">{f.missing.slice(0, 8).map((m) => <li key={m.text}><Link className="underline underline-offset-4" to={`/manage/bookings/${m.booking_id}`}>{m.text}</Link></li>)}{f.missing.length > 8 && <li>và {f.missing.length - 8} khoản khác</li>}</ul></Warn>}
      {f.amounts.platform_paid > 0 && !withheld && <Warn>Có {money(f.amounts.platform_paid)} do kênh đặt phòng thu hộ nhưng chưa nhập số thuế kênh đã trừ. Hãy lấy số này từ kênh.</Warn>}
      {!f.blocked && withheld > 0 && <Warn>Kênh đặt phòng đã trừ {money(withheld)} tiền thuế trong khi doanh thu chưa tới ngưỡng, nên đây là tiền nộp thừa. Hãy hỏi cơ quan thuế về hồ sơ hoàn thuế; app để trống mục E của tờ khai.</Warn>}
    </div>
  );
}

const Group = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <fieldset className="min-w-0 border-t pt-4 first:border-0 first:pt-0"><legend className="float-left mb-3 w-full text-sm font-semibold">{title}{note && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{note}</span>}</legend><div className="clear-both grid grid-cols-2 gap-4">{children}</div></fieldset>
);

function Numbers({ f }: { f: TaxForm }) {
  const [v, setV] = useState<Values>(() => ({ ...Object.fromEntries(buckets.map((b) => [b, f.input[b] ?? ""])), withheld_vat: f.input.withheld_vat || "", withheld_pit: f.input.withheld_pit || "", amend: f.input.amend || "", note: f.input.note }));
  const save = useAction("Đã lưu số liệu tờ khai.");
  const errors = (save.error as ApiError | null)?.fields ?? {};
  const field = (x: Field) => <FieldInput key={x.name} field={{ half: true, ...x }} values={v} set={(p) => setV((o) => ({ ...o, ...p }))} error={errors[x.name]} />;
  const amount = (b: Bucket) => field({ name: b, label: taxBucket[b].label, type: "money", placeholder: num(f.app[b]), hint: f.input[b] === null ? "Đang dùng số app tính." : `Đã sửa tay. App tính ${money(f.app[b])}.` });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(() => api.put("/tax-form", { year: f.year, period: f.period, version: f.version, ...Object.fromEntries(buckets.map((b) => [b, v[b] === "" ? null : v[b]])), withheld_vat: Number(v.withheld_vat), withheld_pit: Number(v.withheld_pit), amend: Number(v.amend), note: v.note }));
  };
  return (
    <Panel title={`Số liệu chung cho hai bản, ${f.label}`}><form onSubmit={submit} className="grid gap-5">
      <p className="text-sm text-muted-foreground">App tính sẵn khi khách trả phòng hoặc theo từng tháng thuê, dù đã thu tiền hay chưa. Để trống ô nào thì dùng số app tính.</p>
      <Group title="Bán trực tiếp tại nhà">{amount("lodging")}{amount("goods")}</Group>
      <Group title="Qua Airbnb, Booking.com, Agoda" note="Ghi số tiền khách trả, trước khi kênh trừ hoa hồng.">{amount("platform_self")}{amount("platform_paid")}
        {field({ name: "withheld_vat", label: "Thuế GTGT kênh đã trừ", type: "money", hint: "Lấy từ chứng từ khấu trừ của kênh, thường 5%." })}{field({ name: "withheld_pit", label: "Thuế TNCN kênh đã trừ", type: "money", hint: "Thường 2%." })}</Group>
      <Group title="Cho thuê theo tháng" note={f.utilities > 0 ? `Đã gồm ${money(f.utilities)} tiền điện nước. Phần chỉ thu hộ đúng giá có được trừ ra không, nên hỏi cơ quan thuế.` : undefined}>{amount("rental")}</Group>
      <Group title="Ghi chú">{field({ name: "note", label: "Lý do sửa số", type: "textarea", half: false, hint: "Cần ghi khi sửa số app tính. Chỉ lưu trong app, không in lên tờ khai." })}{field({ name: "amend", label: "Khai bổ sung lần thứ", type: "number", whole: true, max: "99", hint: "Để trống nếu nộp lần đầu cho kỳ này." })}</Group>
      <div className="flex items-center justify-end gap-4">{save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}<Button type="submit" disabled={save.isPending}>{save.isPending ? "Đang lưu…" : "Lưu số liệu"}</Button></div>
    </form></Panel>
  );
}

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => <div className={cn("flex justify-between gap-4", strong && "font-semibold")}><dt>{label}</dt><dd className="shrink-0 tabular-nums">{value}</dd></div>;

/** Một trong hai bản tờ khai: số sẽ ghi, xem, in, tải file. */
function Version({ f, v }: { f: TaxForm; v: TaxVersion }) {
  const download = useAction();
  const merged = v.kind === "MERGED", { rental } = v.figures;
  const query = { year: f.year, period: f.period, kind: v.kind };
  return (
    <Panel title={taxKind[v.kind]} className="flex flex-col [&>div:last-child]:flex-1" action={v.chosen && <Badge tone="ready">Đang chọn để nộp</Badge>}>
      <div className="flex h-full flex-col">
        <p className="mb-3 text-sm text-muted-foreground">{merged ? "Khách theo đêm và khách theo tháng cộng thành một khoản dịch vụ." : v.outside > 0 ? "Tờ này chỉ ghi khách theo đêm. Tiền thuê theo tháng khai ở mẫu 01/BĐS." : "Khách theo đêm ghi ở mục I, tiền thuê theo tháng ghi ở mục II."}</p>
        <dl className="space-y-1.5 text-sm">
          {merged ? <Line label="Hai dịch vụ, mục I" value={money(business(v.figures))} /> : <>
            <Line label="Khách theo đêm, mục I" value={money(business(v.figures))} />
            <Line label={v.outside > 0 ? "Khách theo tháng, mẫu 01/BĐS" : "Khách theo tháng, mục II"} value={money(rental)} /></>}
          <Line strong label="Tổng doanh thu" value={money(business(v.figures) + rental)} />
          {!v.blocked && <Line label="Thuế phải nộp" value={money(0)} />}
        </dl>
        {(v.blocked || v.xml_blocked) && <p className={cn("mt-3 text-xs", v.blocked ? "text-destructive" : "text-muted-foreground")}>{v.blocked || `Chưa tải được file XML. ${v.xml_blocked}`}</p>}
        {!v.xml_blocked && v.section.c09[0] > 0 && <p className="mt-3 text-xs text-muted-foreground">Doanh thu qua kênh đặt phòng trong file XML chỉ có dòng tổng, hãy bổ sung dòng chi tiết nếu cổng thuế yêu cầu.</p>}
        {!v.blocked && <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button asChild><a href={`/print/tax-form?year=${f.year}&period=${f.period}&kind=${v.kind}`} target="_blank" rel="noreferrer"><IconPrinter />Xem và in</a></Button>
          <Button variant="outline" disabled={download.isPending || Boolean(v.xml_blocked)} onClick={() => download.mutate(() => api.download("/tax-form/xml", query))}><IconFileCode />Tải XML</Button></div>}
      </div>
    </Panel>
  );
}

function Duties({ f }: { f: TaxForm }) {
  const e = f.estimate, split = f.kind === "SPLIT", taxed = e.over || e.rental_over || e.unclear;
  const due = (label: string, t: { vat: number; pit: number; total: number }) => <div><Line strong label={label} value={money(t.total)} /><p className="text-xs text-muted-foreground">GTGT {money(t.vat)}, TNCN {money(t.pit)}</p></div>;
  return (
    <Panel title={`Nghĩa vụ thuế năm ${f.year}`}>
      <p className="mb-3 text-sm text-muted-foreground">Tính theo {taxKind[f.kind].toLowerCase()}, là bản đang chọn để nộp. Doanh thu kinh doanh cả năm tới nay {money(e.business)}{e.rental > 0 && `, cho thuê theo tháng ${money(e.rental)}`}.</p>
      <ul className="divide-y rounded-lg border text-sm">{f.groups.map((g) => { const here = g.key === e.group; return (
        <li key={g.key} className={cn("px-3 py-2", here ? "bg-primary/10" : "text-muted-foreground")}><p className="flex flex-wrap items-center justify-between gap-2"><span className={here ? "font-medium" : ""}>Nhóm {g.key}: {g.range}</span>{here && <Badge tone={g.key === 1 ? "ready" : "maintenance"}>Đang ở nhóm này</Badge>}</p>{here && <ul className="mt-1 list-disc space-y-0.5 pl-5">{g.duties.map((d) => <li key={d}>{d}</li>)}</ul>}</li>); })}</ul>
      {e.rental > 0 && split && <p className="mt-3 text-sm">Cho thuê theo tháng: {e.rental_over ? "đã vượt ngưỡng, phải nộp GTGT 5% và TNCN 5% trên phần vượt." : "chưa vượt ngưỡng."}{f.profile.long_term_as === "SEPARATE" && " Khai mẫu 01/BĐS một lần vào đầu năm sau, hoặc hai lần trong năm."}</p>}
      {taxed && <div className="mt-4 border-t pt-3 text-sm"><h3 className="font-medium">Ước tính thuế cả năm</h3>
        <dl className="mt-2 space-y-1.5">{e.separate.total === e.combined.total ? due("Tính trên doanh thu", e.separate) : <>{due("Nếu mỗi loại có ngưỡng riêng", e.separate)}{due("Nếu cộng chung một ngưỡng", e.combined)}</>}
          {e.on_profit && <Line label={`TNCN nếu tính ${num(e.on_profit.rate * 100)}% trên lãi${e.on_profit.required ? " (bắt buộc)" : ""}`} value={money(e.on_profit.pit)} />}</dl>
        <p className="mt-2 text-xs text-muted-foreground">{e.cut > 0 && "Đã giảm 30% thuế TNCN theo Nghị định 398/2026/NĐ-CP. "}{f.year === 2026 && "Chưa trừ mức giảm 20% thuế GTGT của năm 2026, chỉ áp dụng khi có xuất hóa đơn và không gồm cho thuê nhà. "}{e.on_profit && `Lãi tính từ ${money(e.on_profit.cost)} chi phí đã ghi trong app; cơ quan thuế chỉ chấp nhận khoản có chứng từ hợp lệ. `}Chỉ để tham khảo, số chính thức do cơ quan thuế xác nhận.</p></div>}
      {f.quarters.length > 0 && <div className="mt-4 border-t pt-3 text-sm"><h3 className="font-medium">Quý phải khai mẫu 01/CNKD</h3><dl className="mt-2 space-y-1.5">{f.quarters.map((q) => <Line key={q.quarter} label={`Quý ${q.quarter}, hạn ${date(q.deadline)}`} value={money(q.amount)} />)}</dl></div>}
    </Panel>
  );
}

function Profile({ f }: { f: TaxForm }) {
  const [v, setV] = useState<Values>({ ...f.profile, start_date: f.profile.start_date ?? "" });
  const save = useAction("Đã lưu thông tin người nộp thuế.");
  const errors = (save.error as ApiError | null)?.fields ?? {};
  const s = f.shown;
  const fields: Field[] = [
    { name: "tax_code", label: "Mã số thuế", hint: "10, 12 hoặc 13 chữ số." }, { name: "name", label: "Tên người nộp thuế", placeholder: s.name, hint: "Tên hộ kinh doanh. Trống thì dùng tên chủ nhà trên hợp đồng." },
    { name: "address", label: "Địa chỉ", placeholder: s.address, hint: "Trống thì dùng địa chỉ tòa nhà." }, { name: "start_date", label: "Ngày bắt đầu kinh doanh", type: "date", hint: "Năm đầu khai theo 6 tháng, các năm sau khai theo năm." },
    { name: "ward_name", label: "Phường, xã", hint: "Ghi đủ, có chữ Phường hoặc Xã." }, { name: "ward_code", label: "Mã phường, xã", hint: "Mã của ngành thuế, có trong HTKK." },
    { name: "province_name", label: "Tỉnh, thành phố", hint: "Ví dụ Thành phố Hà Nội." }, { name: "province_code", label: "Mã tỉnh, thành phố", hint: "Có trong HTKK." },
    { name: "office_name", label: "Cơ quan thuế nhận tờ khai", hint: "Ví dụ Thuế Thành phố Hà Nội." }, { name: "office_code", label: "Mã cơ quan thuế", hint: "5 chữ số, có trong HTKK." },
    { name: "place_name", label: "Tên địa điểm kinh doanh", placeholder: s.place_name, hint: "Trống thì dùng tên tòa nhà." }, { name: "place_code", label: "Mã địa điểm kinh doanh", hint: "Trụ sở chính thường là 00001." },
    { name: "long_term_as", label: "Bản dùng để nộp", type: "select", options: options(longTermAs), half: false, hint: "Sổ S2a-HKD và phần nghĩa vụ thuế tính theo bản này. Cho thuê nguyên căn hộ theo tháng thường được coi là cho thuê bất động sản, tức là khai riêng; nên hỏi cơ quan thuế." },
  ];
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(() => api.put("/tax-profile", { ...Object.fromEntries(fields.map((x) => [x.name, x.type === "date" ? v[x.name] || null : v[x.name]])), version: f.profile.version })); };
  return (
    <Panel title="Thông tin người nộp thuế" action={f.absent.length > 0 ? <Badge tone="dirty">Còn thiếu {f.absent.length} mục</Badge> : <Badge tone="ready">Đã đủ</Badge>}><form onSubmit={submit}>
      <p className="mb-4 max-w-prose text-sm text-muted-foreground">Dùng cho mọi tờ khai. Hãy chép đúng như trên giấy đăng ký thuế. Tên và địa chỉ tòa nhà sửa ở <Link className={link} to="/manage/settings">Cấu hình</Link>.</p>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{fields.map((x) => <FieldInput key={x.name} field={{ half: true, ...x }} values={v} set={(p) => setV((o) => ({ ...o, ...p }))} error={errors[x.name]} />)}</div>
      <div className="mt-4 flex items-center justify-end gap-4">{save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}<Button type="submit" disabled={save.isPending}>{save.isPending ? "Đang lưu…" : "Lưu thông tin"}</Button></div>
    </form></Panel>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { saveTaxFormAction, saveTaxProfileAction } from "@/app/ops-actions";
import { ActionForm, MoneyField, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { Fold } from "@/components/fold";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { ReportTabs } from "@/components/section-tabs";
import { Chips } from "@/components/tabs";
import { buttonVariants } from "@/components/ui/button";
import { Warn } from "@/components/warn";
import { formatDay, today } from "@/lib/dates";
import { formatAmount, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { monthOf } from "@/lib/rent";
import { businessOf, isTaxPeriod, LONG_TERM_AS, TAX_PERIOD, taxDeadline, taxGroups, workday, type Bucket, type TaxPeriod } from "@/lib/tax";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/session";
import { getTaxForm, type TaxFormView } from "@/server/tax";

export const metadata: Metadata = { title: "Tờ khai thuế" };

const PATH = "/bao-cao/to-khai-thue";
const link = "font-medium text-primary underline underline-offset-4";

export default async function TaxPage({ searchParams }: { searchParams: Promise<{ nam?: string; ky?: string }> }) {
  const actor = await requirePage("operate");
  const q = await searchParams;
  const year = /^20\d{2}$/.test(q.nam ?? "") ? Number(q.nam) : undefined;
  const f = await getTaxForm(actor, { year, period: isTaxPeriod(q.ky) ? q.ky : undefined });
  const query = `nam=${f.year}&ky=${f.period}`;
  const deadline = taxDeadline(f.year, f.period);
  const canEdit = can(actor, "settings");
  return (
    <>
      <PageHeader title="Báo cáo">Lập tờ Thông báo doanh thu/Tờ khai thuế năm, mẫu 01/TKN-CNKD. App không tự nộp, bạn xem lại rồi nộp trên cổng thuế.</PageHeader>
      <ReportTabs actor={actor} active="thue" month={monthOf(today())} year={f.year} />
      <div className="flex flex-wrap items-start gap-x-6">
        <div className="mb-4 flex items-center gap-2">
          <Link href={`${PATH}?nam=${f.year - 1}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {f.year - 1}
          </Link>
          <p className="min-w-20 text-center text-sm font-semibold">Năm {f.year}</p>
          <Link href={`${PATH}?nam=${f.year + 1}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {f.year + 1}
          </Link>
        </div>
        <Chips label="Kỳ khai" items={(Object.keys(TAX_PERIOD) as TaxPeriod[]).map((p) => ({ href: `${PATH}?nam=${f.year}&ky=${p}`, label: TAX_PERIOD[p], active: p === f.period }))} />
      </div>

      <Notices f={f} />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Section title={`Doanh thu ${f.range.label}`} description="App tính sẵn khi khách trả phòng hoặc theo từng tháng thuê, dù đã thu tiền hay chưa. Để trống ô nào thì dùng số app tính.">
            <ActionForm key={`${f.year}${f.period}${f.version}`} action={saveTaxFormAction} className="space-y-4">
              <input type="hidden" name="year" value={f.year} />
              <input type="hidden" name="period" value={f.period} />
              <input type="hidden" name="version" value={f.version} />
              <Group title="Bán trực tiếp tại nhà">
                <Money f={f} bucket="lodging" label="Lưu trú và dịch vụ (₫)" />
                <Money f={f} bucket="goods" label="Bán đồ uống, hàng hóa (₫)" />
              </Group>
              <Group title="Qua Airbnb, Booking.com, Agoda" note="Ghi số tiền khách trả, trước khi sàn trừ hoa hồng.">
                <Money f={f} bucket="platformSelf" label="Khách trả tiền tại nhà (₫)" />
                <Money f={f} bucket="platformPaid" label="Sàn thu tiền hộ (₫)" />
                <MoneyField name="withheldVat" label="Thuế GTGT sàn đã trừ (₫)" defaultValue={f.input.withheldVat ? formatAmount(f.input.withheldVat) : ""} hint="Lấy từ chứng từ khấu trừ của sàn, thường 5%." />
                <MoneyField name="withheldPit" label="Thuế TNCN sàn đã trừ (₫)" defaultValue={f.input.withheldPit ? formatAmount(f.input.withheldPit) : ""} hint="Thường 2%." />
              </Group>
              {(f.profile.longTermAs !== "LODGING" || f.amounts.rental > 0) && (
                <Group title="Cho thuê theo tháng" note={f.utilities > 0 ? `Đã gồm ${formatVnd(f.utilities)} tiền điện nước. Phần chỉ thu hộ đúng giá có được trừ ra không, nên hỏi cơ quan thuế.` : undefined}>
                  <Money f={f} bucket="rental" label="Tiền thuê nhà (₫)" />
                </Group>
              )}
              <Group title="Ghi chú">
                <TextareaField name="note" label="Lý do sửa số" rows={2} maxLength={500} defaultValue={f.input.note} hint="Chỉ lưu trong app, không in lên tờ khai." />
                <TextField name="amend" label="Khai bổ sung lần thứ" inputMode="numeric" defaultValue={f.input.amend || ""} hint="Để trống nếu nộp lần đầu cho kỳ này." />
              </Group>
              <SubmitButton>Lưu số liệu</SubmitButton>
            </ActionForm>
          </Section>

          <Section title="Các khoản đã cộng" description="Để đối chiếu với sổ sách trước khi nộp.">
            {f.rows.length === 0 ? <p className="text-sm text-muted-foreground">Chưa có khoản nào trong kỳ này.</p> : <Fold summary={<span className="text-sm font-medium">Xem {f.rows.length} khoản</span>}><Rows f={f} /></Fold>}
          </Section>
        </div>

        <div className="space-y-5">
          {f.blocked ? (
            <Section title="Tờ khai" description={f.blocked}>
              <p className="text-sm">{f.estimate.over ? "Xem số thuế ước tính và các quý phải khai ở khung bên dưới, rồi nhờ cơ quan thuế hoặc đại lý thuế hướng dẫn mẫu 01/CNKD." : "Hãy chọn năm 2026 trở đi."}</p>
            </Section>
          ) : (
            <Section title="Tờ khai" description={`Hạn nộp: ${formatDay(deadline)}.`}>
              <dl className="space-y-1.5 text-sm">
                <Line label="Doanh thu ghi trên tờ khai" value={formatVnd(businessOf(f.amounts) + (f.profile.longTermAs === "IN_FORM" ? f.amounts.rental : 0))} strong />
                {f.profile.longTermAs === "SEPARATE" && f.amounts.rental > 0 && <Line label="Khai riêng ở mẫu 01/BĐS" value={formatVnd(f.amounts.rental)} />}
                <Line label="Thuế phải nộp ghi trên tờ khai" value="0 ₫" />
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`${PATH}/xem?${query}`} className={buttonVariants()}>
                  Xem trước và in
                </Link>
                {!f.xmlBlocked && (
                  <a href={`/api/bao-cao?${query}&file=xml`} className={buttonVariants({ variant: "outline" })}>
                    Tải file XML
                  </a>
                )}
                <a href={`/api/bao-cao?${query}&so=s1a`} className={buttonVariants({ variant: "outline" })}>
                  Sổ doanh thu S1a-HKD
                </a>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                {f.xmlBlocked ? `Chưa tải được file XML. ${f.xmlBlocked}` : "File XML làm theo cấu trúc của cổng thuế nhưng chưa được cổng xác nhận. Hãy mở thử bằng phần mềm HTKK trước khi nộp; nếu bị báo lỗi thì nhập tay theo bản xem trước."}
                {!f.xmlBlocked && f.sectionA.c09[0] > 0 && " Doanh thu qua sàn trong file chỉ có dòng tổng, hãy kiểm tra và bổ sung dòng chi tiết nếu cổng thuế yêu cầu."}
              </p>
            </Section>
          )}

          <Obligations f={f} />
        </div>
      </div>

      <div className="mt-5">
        <Section title="Thông tin người nộp thuế" description="Dùng cho mọi tờ khai. Hãy chép đúng như trên giấy đăng ký thuế.">
          {canEdit ? (
            <Fold key={f.absent.length ? "thieu" : "du"} defaultOpen={f.absent.length > 0} summary={<span className="text-sm font-medium">{f.absent.length ? `Còn thiếu ${f.absent.length} mục` : `${f.shown.taxName}, mã số thuế ${f.taxCode}`}</span>}>
              <ProfileForm f={f} />
            </Fold>
          ) : (
            <p className="text-sm">{f.absent.length ? `Còn thiếu ${f.absent.join(", ")}. Quản lý nhập ở trang này.` : `${f.shown.taxName}, mã số thuế ${f.taxCode}`}</p>
          )}
        </Section>
      </div>
      <p className="mt-5 max-w-prose text-xs text-muted-foreground">
        Người nộp thuế tự chịu trách nhiệm về số liệu đã khai (Điều 13 Nghị định 68/2026/NĐ-CP). Cách tính trong app theo quy định tra cứu ngày 27/12/2026, luật có thể thay đổi sau đó.
      </p>
    </>
  );
}

function Notices({ f }: { f: TaxFormView }) {
  const { estimate: e } = f;
  return (
    <>
      {f.blocked && e.over && (
        <Warn>
          Doanh thu kinh doanh năm {f.year} là {formatVnd(e.business)}, đã vượt ngưỡng {formatVnd(f.threshold)}. Phải khai thuế theo quý bằng mẫu 01/CNKD và dùng hóa đơn điện tử. App chưa lập mẫu này.
        </Warn>
      )}
      {f.blocked && !e.over && <Warn>{f.blocked}</Warn>}
      {!f.fits.includes(f.period) && !f.blocked && (
        <Warn>
          Kỳ này không khớp với ngày bắt đầu kinh doanh{f.profile.startDate ? ` ${formatDay(f.profile.startDate)}` : ""}. Năm {f.year} nên khai: {f.fits.map((p) => TAX_PERIOD[p].toLowerCase()).join(" và ")}.
        </Warn>
      )}
      {!f.profile.startDate && !f.blocked && <Warn>Chưa nhập ngày bắt đầu kinh doanh ở cuối trang. Nhà mới mở trong năm {f.year} phải khai theo 6 tháng, không khai cả năm.</Warn>}
      {!f.ended && !f.blocked && <Warn>Kỳ này chưa kết thúc, doanh thu còn thay đổi. Nên lập tờ khai sau ngày {formatDay(f.range.to)}.</Warn>}
      {e.unclear && (
        <Warn>
          Kinh doanh và cho thuê đều chưa vượt ngưỡng, nhưng cộng lại là {formatVnd(e.total)}, đã quá {formatVnd(f.threshold)}. Quy định chưa nói rõ có phải cộng chung không. Hãy hỏi cơ quan thuế bằng văn bản trước khi nộp.
        </Warn>
      )}
      {f.missing.length > 0 && (
        <Warn>
          Doanh thu có thể còn thiếu:
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {f.missing.slice(0, 8).map((m) => (
              <li key={m.text}>
                <Link href={`/dat-phong/${m.bookingId}`} className="underline underline-offset-4">
                  {m.text}
                </Link>
              </li>
            ))}
            {f.missing.length > 8 && <li>và {f.missing.length - 8} khoản khác</li>}
          </ul>
        </Warn>
      )}
      {f.amounts.platformPaid > 0 && !f.input.withheldVat && !f.input.withheldPit && <Warn>Có {formatVnd(f.amounts.platformPaid)} do sàn thu hộ nhưng chưa nhập số thuế sàn đã trừ. Hãy lấy số này từ sàn.</Warn>}
      {!f.blocked && f.input.withheldVat + f.input.withheldPit > 0 && (
        <Warn>Sàn đã trừ {formatVnd(f.input.withheldVat + f.input.withheldPit)} tiền thuế trong khi doanh thu chưa tới ngưỡng, nên đây là tiền nộp thừa. Hỏi cơ quan thuế về hồ sơ hoàn thuế; app để trống mục E của tờ khai.</Warn>
      )}
    </>
  );
}

function Obligations({ f }: { f: TaxFormView }) {
  const { estimate: e } = f;
  const taxed = e.over || e.rentalOver || e.unclear;
  const same = e.separate.total === e.combined.total;
  return (
    <Section title={`Nghĩa vụ thuế năm ${f.year}`} description={`Doanh thu kinh doanh cả năm tới nay ${formatVnd(e.business)}${e.rental ? `, cho thuê theo tháng ${formatVnd(e.rental)}` : ""}.`}>
      <ul className="space-y-2">
        {taxGroups(f.year, f.threshold).map((g) => (
          <li key={g.key} className={cn("rounded-lg border px-3 py-2 text-sm", g.key === e.group ? "border-primary bg-primary/10" : "text-muted-foreground")}>
            <p className="font-medium">
              Nhóm {g.key}: {g.range}
              {g.key === e.group && <span className="font-normal"> (đang ở nhóm này)</span>}
            </p>
            {g.key === e.group && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {g.duties.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {e.rental > 0 && f.profile.longTermAs !== "LODGING" && (
        <p className="mt-3 text-sm">
          Cho thuê theo tháng: {e.rentalOver ? "đã vượt ngưỡng, phải nộp GTGT 5% và TNCN 5% trên phần vượt." : "chưa vượt ngưỡng."}
          {f.profile.longTermAs === "SEPARATE" && ` Khai mẫu 01/BĐS một lần (hạn ${formatDay(workday(`${f.year + 1}-01-31`))}) hoặc hai lần trong năm (thêm hạn ${formatDay(workday(`${f.year}-07-31`))}).`}
        </p>
      )}
      {taxed && (
        <div className="mt-4 border-t pt-3">
          <p className="text-sm font-medium">Ước tính thuế cả năm</p>
          <dl className="mt-2 space-y-1.5 text-sm">
            {same ? (
              <TaxLines label="Tính trên doanh thu" t={e.separate} />
            ) : (
              <>
                <TaxLines label="Nếu mỗi loại có ngưỡng riêng" t={e.separate} />
                <TaxLines label="Nếu cộng chung một ngưỡng" t={e.combined} />
              </>
            )}
            {e.onProfit && <Line label={`TNCN nếu tính ${e.onProfit.rate * 100}% trên lãi${e.onProfit.required ? " (bắt buộc)" : ""}`} value={formatVnd(e.onProfit.pit)} />}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            {e.cut > 0 && "Đã giảm 30% thuế TNCN theo Nghị định 398/2026/NĐ-CP. "}
            {f.year === 2026 && "Chưa trừ mức giảm 20% thuế GTGT của năm 2026, chỉ áp dụng khi có xuất hóa đơn và không gồm cho thuê nhà. "}
            {e.onProfit && `Lãi tính từ ${formatVnd(e.onProfit.cost)} chi phí đã ghi trong app; cơ quan thuế chỉ chấp nhận khoản có chứng từ hợp lệ. `}
            Chỉ để tham khảo, số chính thức do cơ quan thuế xác nhận.
          </p>
        </div>
      )}
      {f.quarters.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <p className="text-sm font-medium">Quý phải khai mẫu 01/CNKD</p>
          <dl className="mt-2 space-y-1.5 text-sm">
            {f.quarters.map((q) => (
              <Line key={q.quarter} label={`Quý ${q.quarter}, hạn ${formatDay(q.deadline)}`} value={formatVnd(q.amount)} />
            ))}
          </dl>
        </div>
      )}
    </Section>
  );
}

function TaxLines({ label, t }: { label: string; t: { vat: number; pit: number; total: number } }) {
  return (
    <div>
      <Line label={label} value={formatVnd(t.total)} strong />
      <p className="text-xs text-muted-foreground">
        GTGT {formatVnd(t.vat)}, TNCN {formatVnd(t.pit)}
      </p>
    </div>
  );
}

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className={cn("flex justify-between gap-4", strong && "font-semibold")}>
    <dt>{label}</dt>
    <dd className="shrink-0 tabular-nums">{value}</dd>
  </div>
);

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-t pt-3">
      <legend className="float-left mb-2 w-full text-sm font-semibold">
        {title}
        {note && <span className="block text-xs font-normal text-muted-foreground">{note}</span>}
      </legend>
      <div className="clear-both grid gap-x-4 gap-y-2 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Money({ f, bucket, label }: { f: TaxFormView; bucket: Bucket; label: string }) {
  const own = f.input[bucket];
  return <MoneyField name={bucket} label={label} defaultValue={own === null ? "" : formatAmount(own)} placeholder={formatAmount(f.app[bucket])} hint={own === null ? "Đang dùng số app tính." : `Đã sửa tay. App tính ${formatVnd(f.app[bucket])}.`} />;
}

const WHERE: Record<Bucket, string> = { lodging: "Tại nhà", goods: "Hàng hóa", platformSelf: "Qua sàn, trả tại nhà", platformPaid: "Sàn thu hộ", rental: "Cho thuê" };
function Rows({ f }: { f: TaxFormView }) {
  return (
    <div className="max-h-96 overflow-auto rounded-lg border">
      <table className="w-full min-w-xl text-sm">
        <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
          <tr>
            {["Ngày", "Nội dung", "Loại", "Số tiền"].map((h, i) => (
              <th key={h} scope="col" className={cn("px-3 py-2 font-medium", i === 3 ? "text-right" : "text-left")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {f.rows.map((r, i) => (
            <tr key={i}>
              <td className="px-3 py-1.5 whitespace-nowrap tabular-nums">{formatDay(r.date)}</td>
              <td className="px-3 py-1.5">
                {r.what}, {r.roomNumber}, {r.guestName}
                <span className="block text-xs text-muted-foreground">{r.ref}</span>
              </td>
              <td className="px-3 py-1.5 text-xs">
                {(Object.keys(WHERE) as Bucket[])
                  .filter((b) => r.amounts[b] !== 0)
                  .map((b, _, all) => (all.length > 1 ? `${WHERE[b]} ${formatAmount(r.amounts[b])}` : WHERE[b]))
                  .join("; ")}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">{formatAmount(r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProfileForm({ f }: { f: TaxFormView }) {
  const { profile: p, shown } = f;
  return (
    <ActionForm key={f.settingVersion} action={saveTaxProfileAction} className="space-y-4">
      <input type="hidden" name="version" value={f.settingVersion} />
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
        <TextField name="taxCode" label="Mã số thuế" inputMode="numeric" autoComplete="off" defaultValue={f.taxCode} hint="10, 12 hoặc 13 chữ số." />
        <TextField name="taxName" label="Tên người nộp thuế" autoComplete="off" defaultValue={p.taxName} placeholder={shown.taxName} hint="Tên hộ kinh doanh. Trống thì dùng tên chủ cơ sở." />
        <TextField name="taxAddress" label="Địa chỉ" autoComplete="off" defaultValue={p.taxAddress} placeholder={shown.taxAddress} hint="Trống thì dùng địa chỉ cơ sở." className="lg:col-span-2" />
        <TextField name="wardName" label="Phường, xã" autoComplete="off" defaultValue={p.wardName} hint="Ghi đủ, có chữ Phường hoặc Xã." />
        <TextField name="wardCode" label="Mã phường, xã" inputMode="numeric" autoComplete="off" defaultValue={p.wardCode} hint="Mã của ngành thuế, có trong HTKK." />
        <TextField name="provinceName" label="Tỉnh, thành phố" autoComplete="off" defaultValue={p.provinceName} hint="VD: Thành phố Hà Nội." />
        <TextField name="provinceCode" label="Mã tỉnh, thành phố" inputMode="numeric" autoComplete="off" defaultValue={p.provinceCode} hint="Có trong HTKK." />
        <TextField name="officeName" label="Cơ quan thuế nhận tờ khai" autoComplete="off" defaultValue={p.officeName} hint="VD: Thuế Thành phố Hà Nội." />
        <TextField name="officeCode" label="Mã cơ quan thuế" inputMode="numeric" autoComplete="off" defaultValue={p.officeCode} hint="5 chữ số, có trong HTKK." />
        <TextField name="placeName" label="Tên địa điểm kinh doanh" autoComplete="off" defaultValue={p.placeName} placeholder={shown.placeName} hint="Trống thì dùng tên cơ sở." />
        <TextField name="placeCode" label="Mã địa điểm kinh doanh" inputMode="numeric" autoComplete="off" defaultValue={p.placeCode} hint="Trụ sở chính thường là 00001." />
        <TextField name="startDate" label="Ngày bắt đầu kinh doanh" type="date" defaultValue={p.startDate} hint="Năm đầu khai theo 6 tháng, các năm sau khai theo năm." />
        <SelectField name="longTermAs" label="Tiền khách thuê theo tháng" defaultValue={p.longTermAs} hint="Nên hỏi cơ quan thuế. Thuê nguyên căn hộ theo tháng thường là cho thuê bất động sản." className="sm:col-span-2 lg:col-span-3">
          {Object.entries(LONG_TERM_AS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <p className="text-xs text-muted-foreground">
        Tên chủ cơ sở, tên và địa chỉ cơ sở nằm ở{" "}
        <Link href="/cau-hinh" className={link}>
          Cấu hình
        </Link>
        .
      </p>
      <SubmitButton>Lưu thông tin</SubmitButton>
    </ActionForm>
  );
}

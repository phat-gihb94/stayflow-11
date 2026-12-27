"use client";

import { ScanText } from "lucide-react";
import { useRef, useState } from "react";
import { readPapersAction, savePhotosAction, updateGuestAction } from "@/app/stay-actions";
import { ActionForm, FileField, SelectField, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { Section } from "@/components/section";
import { Button } from "@/components/ui/button";
import { useUnsavedGuard } from "@/components/unsaved-guard";
import { addDays, formatDay, isDay } from "@/lib/dates";
import type { PaperReading } from "@/lib/id-papers";
import { IssuePlaces } from "@/components/issue-places";
import { GENDER, ID_TYPE } from "@/lib/labels";
import { findPermitType, PERMIT_GROUPS, VISA_FREE_LABEL } from "@/lib/permit-types";
import { lastAllowedDay, visaFreeDays } from "@/lib/stay-permit";
import { fold } from "@/lib/text";
import { cn } from "@/lib/utils";

const KEYS = ["fullName", "gender", "dateOfBirth", "nationality", "idType", "idNumber", "idIssueDate", "idIssuePlace", "idExpiry", "permanentAddress", "residencePermitType", "residencePermitExpiry", "phone", "email", "licensePlate", "notes"] as const;
type Key = (typeof KEYS)[number];
type Values = Record<Key, string>;
type Mark = "read" | "check";
const LABEL: Partial<Record<Key, string>> = {
  fullName: "họ tên",
  gender: "giới tính",
  dateOfBirth: "ngày sinh",
  nationality: "quốc tịch",
  idType: "loại giấy tờ",
  idNumber: "số giấy tờ",
  idIssueDate: "ngày cấp",
  idIssuePlace: "nơi cấp",
  idExpiry: "ngày hết hạn",
  permanentAddress: "địa chỉ thường trú",
};
type Filled = { values: Partial<Values>; marks: Partial<Record<Key, Mark>>; before: Partial<Values> };

/** Hộ chiếu ghi tên không dấu và họ đứng trước, nên so theo từng chữ, bỏ dấu. */
const words = (s: string) => fold(s).split(/\s+/).sort().join(" ");
const EMPTY: Filled = { values: {}, marks: {}, before: {} };
const IMAGES = "image/jpeg,image/png,image/webp";

/** Ảnh giấy tờ và thông tin khách. Đọc ảnh chỉ điền sẵn vào ô; bấm Lưu mới ghi vào hồ sơ. */
export function GuestEditor({
  guest,
  photos,
  countryOptions,
  today,
}: {
  guest: Values & { id: number; version: number; hasFront: boolean; hasBack: boolean };
  /** Ảnh đã lưu và nút xóa ảnh, dựng ở máy chủ. */
  photos: { view: React.ReactNode; remove: React.ReactNode };
  countryOptions: React.ReactNode;
  today: string;
}) {
  const form = useRef<HTMLDivElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState<Filled>(EMPTY);
  const [round, setRound] = useState(0);
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; warnings: string[] } | null>(null);
  const hasPhoto = guest.hasFront || guest.hasBack;

  /** Các ô người dùng đã sửa mà chưa lưu, để không bị mất khi form vẽ lại. */
  const unsaved = () => {
    const data = new FormData(form.current?.closest("form") ?? undefined);
    // FormData đổi xuống dòng thành \r\n, nên phải đưa về cùng kiểu mới so được.
    const plain = (v: unknown) => String(v).replace(/\r\n/g, "\n");
    return Object.fromEntries(KEYS.filter((k) => data.has(k) && plain(data.get(k)) !== plain(guest[k])).map((k) => [k, plain(data.get(k))])) as Partial<Values>;
  };
  useUnsavedGuard(() => Object.keys(unsaved()).length > 0, `Thông tin của ${guest.fullName} vừa nhập chưa được lưu. Bỏ phần chưa lưu và đi tiếp?`);
  const fill = (values: Partial<Values>, marks: Filled["marks"], typed: Partial<Values>) => {
    const old = { ...guest, ...typed };
    const before = Object.fromEntries(Object.keys(values).filter((k) => old[k as Key] && old[k as Key] !== values[k as Key]).map((k) => [k, old[k as Key]]));
    setFilled((f) => ({ values: { ...typed, ...values }, marks: { ...f.marks, ...marks }, before: { ...f.before, ...before } }));
    setRound((r) => r + 1);
  };

  /** `keep`: đọc lại ảnh cũ thì chỉ điền ô còn trống. Ảnh mới thì thay theo ảnh, có ghi giá trị trước đó. */
  async function read(keep: boolean) {
    const typed = unsaved();
    setReading(true);
    setResult(null);
    try {
      const r = await readPapersAction(guest.id);
      if (!r.ok) {
        fill({}, {}, typed);
        setResult({ ok: false, text: r.message, warnings: [] });
        return;
      }
      const { kind, fields, check, warnings } = r.data as PaperReading;
      const now = { ...guest, ...typed };
      const read = Object.entries(fields) as [keyof typeof fields, string][];
      const name = kind === "CCCD" ? "mã QR trên CCCD" : "hộ chiếu";
      const marks = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, check.includes(k as keyof typeof fields) ? "check" : "read"])) as Filled["marks"];
      if (keep) {
        // Loại giấy tờ luôn có sẵn một giá trị mặc định, nên chỉ coi là đã nhập khi đã có số.
        const has = (k: Key) => !!(k === "idType" ? now.idNumber : now[k]);
        const empty = read.filter(([k]) => !has(k));
        // Nơi cấp chỉ là gợi ý, nên khác với chữ đã gõ là chuyện thường.
        const differ = read.filter(([k, v]) => has(k) && k !== "idIssuePlace" && words(now[k]) !== words(v)).map(([k]) => LABEL[k]);
        fill(Object.fromEntries(empty), marks(empty.map(([k]) => k)), typed);
        setResult({
          ok: true,
          text: empty.length ? `Đã điền ${empty.length} ô còn trống từ ${name}, chưa lưu. Ô đã có chữ được giữ nguyên. So lại với giấy tờ rồi bấm Lưu thông tin.` : `Ảnh không có thêm thông tin cho ô nào còn trống.`,
          warnings: [...(differ.length ? [`Ảnh ghi khác với ô đang có: ${differ.join(", ")}. Hãy so lại với giấy tờ.`] : []), ...warnings],
        });
        return;
      }
      // Đổi sang giấy tờ khác thì ngày cấp, nơi cấp, ngày hết hạn của giấy tờ cũ không còn đúng.
      const renewed = now.idNumber && now.idNumber !== fields.idNumber;
      const old = renewed ? (["idIssueDate", "idIssuePlace", "idExpiry"] as const).filter((k) => now[k] && !fields[k]) : [];
      fill({ ...Object.fromEntries(old.map((k) => [k, ""])), ...fields }, { ...Object.fromEntries(old.map((k) => [k, "check" as const])), ...marks(read.map(([k]) => k)) }, typed);
      setResult({ ok: true, text: `Đã điền từ ${name}, chưa lưu. So lại với giấy tờ${check.length ? ", nhất là các ô màu vàng," : ""} rồi bấm Lưu thông tin.`, warnings });
    } catch {
      setResult({ ok: false, text: "Không đọc được ảnh. Kiểm tra kết nối mạng rồi thử lại.", warnings: [] });
    } finally {
      setReading(false);
      // Trên điện thoại, kết quả nằm dưới ảnh nên phải cuộn tới.
      requestAnimationFrame(() => notice.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    }
  }

  return (
    <>
      <Section title="Ảnh giấy tờ" description="Chỉ quản lý và người được ủy quyền xem được. Vị trí chụp trong ảnh được xóa khi lưu. Ảnh được đọc ngay trên máy chạy app, không gửi đi đâu.">
        {photos.view}
        <ActionForm
          action={async (state, data) => {
            const next = await savePhotosAction(state, data);
            if (next?.ok) void read(false);
            return next;
          }}
          resetOnSuccess
          className="space-y-2"
        >
          <input type="hidden" name="id" value={guest.id} />
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <FileField name="front" label={guest.hasFront ? "Thay mặt trước" : "Trang hộ chiếu có ảnh, hoặc mặt trước CCCD"} accept={IMAGES} />
            <FileField name="back" label={guest.hasBack ? "Thay mặt sau" : "Trang visa, hoặc mặt sau CCCD"} accept={IMAGES} />
          </div>
          <SubmitButton variant="outline">Lưu ảnh và đọc thông tin</SubmitButton>
        </ActionForm>
        {photos.remove}
      </Section>

      <Section title="Thông tin">
        {hasPhoto && (
          <Button type="button" variant="outline" onClick={() => void read(true)} disabled={reading} className="mb-3">
            <ScanText className="size-4" aria-hidden />
            {reading ? "Đang đọc ảnh…" : "Đọc lại từ ảnh để điền ô trống"}
          </Button>
        )}
        <div ref={notice} aria-live="polite" className="scroll-mt-4">
          {reading && <p className="mb-3 text-sm text-muted-foreground">Đang đọc ảnh, có thể mất đến 20 giây…</p>}
          {result && (
            <div className={cn("mb-4 space-y-1 rounded-lg px-3 py-2 text-sm", result.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800")}>
              <p>{result.text}</p>
              {result.warnings.map((w) => (
                <p key={w} className="font-semibold">
                  {w}
                </p>
              ))}
            </div>
          )}
        </div>
        <ActionForm
          action={async (state, data) => {
            const next = await updateGuestAction(state, data);
            if (next?.ok) {
              setFilled(EMPTY);
              setResult(null);
            }
            return next;
          }}
          className="space-y-2"
        >
          <input type="hidden" name="id" value={guest.id} />
          <input type="hidden" name="version" value={guest.version} />
          <div ref={form}>
            <fieldset disabled={reading}>
              <Fields
                key={`${guest.version}-${round}`}
                values={{ ...guest, ...filled.values }}
                filled={filled}
                countryOptions={countryOptions}
                today={today}
                onPermit={(type, expiry) => fill({ ...(type && { residencePermitType: type }), residencePermitExpiry: expiry }, { residencePermitExpiry: "check" }, unsaved())}
              />
            </fieldset>
          </div>
          <SubmitButton disabled={reading}>Lưu thông tin</SubmitButton>
        </ActionForm>
      </Section>
    </>
  );
}

function Fields({
  values,
  filled,
  countryOptions,
  today,
  onPermit,
}: {
  values: Values;
  filled: Filled;
  countryOptions: React.ReactNode;
  today: string;
  onPermit: (type: string | null, expiry: string) => void;
}) {
  const [country, setCountry] = useState(values.nationality);
  const labels: Partial<Record<Key, Record<string, string>>> = { gender: GENDER, idType: ID_TYPE };
  /** Màu và ghi chú của ô vừa được điền tự động. */
  const mark = (key: Key, hint?: string) => {
    const m = filled.marks[key];
    if (!m) return { hint };
    const old = filled.before[key];
    // Tên nước chỉ dựng ở máy chủ, nên quốc tịch chỉ báo là đã đổi.
    const shown = old && (key === "nationality" ? "quốc tịch khác" : (labels[key]?.[old] ?? (isDay(old) ? formatDay(old) : old)));
    const review = key === "residencePermitExpiry" ? "So lại với dấu nhập cảnh." : key === "idIssuePlace" ? "Gợi ý theo giấy tờ, cần xem lại." : "Cần xem lại trên giấy tờ.";
    return {
      hint: [m === "check" ? review : "Vừa điền từ ảnh.", shown && `Trước đó: ${shown}.`].filter(Boolean).join(" "),
      className: m === "check" ? "[&_input]:border-amber-500 [&_input]:bg-amber-50 [&_select]:border-amber-500 [&_select]:bg-amber-50" : "[&_input]:border-emerald-600 [&_select]:border-emerald-600",
    };
  };
  return (
    <>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        <TextField name="fullName" label="Họ tên" defaultValue={values.fullName} required {...mark("fullName", "Như trên hộ chiếu hoặc CCCD.")} />
        <SelectField name="gender" label="Giới tính" defaultValue={values.gender} {...mark("gender")}>
          <option value="">Chưa rõ</option>
          {Object.entries(GENDER).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField name="dateOfBirth" label="Ngày sinh" type="date" max={today} defaultValue={values.dateOfBirth} {...mark("dateOfBirth")} />
        <SelectField name="nationality" label="Quốc tịch" value={country} onChange={(e) => setCountry(e.target.value)} required {...mark("nationality")}>
          {countryOptions}
        </SelectField>
        <SelectField name="idType" label="Loại giấy tờ" defaultValue={values.idType}>
          {Object.entries(ID_TYPE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField name="idNumber" label="Số giấy tờ" defaultValue={values.idNumber} autoComplete="off" autoCapitalize="characters" {...mark("idNumber")} />
        <TextField name="idIssueDate" label="Ngày cấp" type="date" max={today} defaultValue={values.idIssueDate} {...mark("idIssueDate", "In trên hợp đồng.")} />
        <TextField name="idIssuePlace" label="Nơi cấp" list="noi-cap" maxLength={150} defaultValue={values.idIssuePlace} autoComplete="off" {...mark("idIssuePlace", "Hộ chiếu: nước hoặc cơ quan cấp.")} />
        <IssuePlaces />
        <TextField name="idExpiry" label="Giấy tờ hết hạn" type="date" defaultValue={values.idExpiry} {...mark("idExpiry")} />
        <TextField name="permanentAddress" label="Địa chỉ thường trú" maxLength={300} defaultValue={values.permanentAddress} autoComplete="off" {...mark("permanentAddress", "Hộ chiếu không ghi địa chỉ, hãy hỏi khách.")} className={cn("sm:col-span-3", mark("permanentAddress").className)} />
        <PermitFields type={values.residencePermitType} expiry={values.residencePermitExpiry} today={today} mark={mark} />
        <TextField name="phone" label="Số điện thoại" type="tel" defaultValue={values.phone} autoComplete="off" />
        <TextField name="email" label="Email" type="email" defaultValue={values.email} autoComplete="off" />
        <TextField name="licensePlate" label="Biển số xe" defaultValue={values.licensePlate} autoComplete="off" />
      </div>
      {country && country !== "VN" && <PermitHelper country={country} today={today} onPermit={onPermit} />}
      <TextareaField name="notes" label="Ghi chú" defaultValue={values.notes} />
    </>
  );
}

const OTHER = "_khac";

/** Loại tạm trú chọn từ danh sách; loại lạ hoặc đã gõ tay từ trước thì nằm ở "Khác". */
function PermitFields({ type, expiry, today, mark }: { type: string; expiry: string; today: string; mark: (key: Key, hint?: string) => { hint?: string; className?: string } }) {
  const [kind, setKind] = useState(type && !findPermitType(type) ? OTHER : type);
  const [until, setUntil] = useState(expiry);
  const known = findPermitType(kind);
  const tooFar = known?.maxDays && isDay(until) && until > addDays(today, known.maxDays) ? `Xa hơn thời hạn ${known.max} của loại này. Kiểm tra lại dấu nhập cảnh hoặc thẻ.` : null;
  return (
    <>
      <div>
        <SelectField name="_permitKind" label="Loại tạm trú" value={kind} onChange={(e) => setKind(e.target.value)} hint={known?.max ? `Thời hạn: ${known.max}.` : "Khách nước ngoài. Theo visa, thẻ hoặc dấu nhập cảnh."}>
          <option value="">Chưa chọn</option>
          {PERMIT_GROUPS.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.types.map((t) => (
                <option key={t.label} value={t.label}>
                  {t.label}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={OTHER}>Khác, tự nhập</option>
        </SelectField>
        {kind === OTHER ? (
          <TextField name="residencePermitType" label="Ghi loại tạm trú" defaultValue={findPermitType(type) ? "" : type} maxLength={60} autoComplete="off" required />
        ) : (
          <input type="hidden" name="residencePermitType" value={kind} />
        )}
      </div>
      <div>
        <TextField name="residencePermitExpiry" label="Được tạm trú đến" type="date" value={until} onChange={(e) => setUntil(e.target.value)} {...mark("residencePermitExpiry", "Khách nước ngoài. Xem dấu nhập cảnh.")} />
        {tooFar && (
          <p role="status" className="mb-2 text-xs font-semibold text-amber-900">
            {tooFar}
          </p>
        )}
      </div>
    </>
  );
}

/** Gợi ý ngày hết hạn tạm trú từ ngày nhập cảnh. Dấu nhập cảnh mới là căn cứ đúng. */
function PermitHelper({ country, today, onPermit }: { country: string; today: string; onPermit: (type: string | null, expiry: string) => void }) {
  const [entry, setEntry] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const free = visaFreeDays(country, isDay(entry) ? entry : today);
  const text = typed ?? (free ? String(free) : "");
  const days = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  const expiry = isDay(entry) && days > 0 ? lastAllowedDay(entry, days) : null;
  return (
    <details className="mb-3 rounded-lg border px-3">
      <summary className="cursor-pointer py-3 text-sm font-medium text-primary underline-offset-4 hover:underline">Tính giúp hạn tạm trú từ ngày nhập cảnh</summary>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        <TextField name="_entry" label="Ngày nhập cảnh" type="date" max={today} value={entry} onChange={(e) => setEntry(e.target.value)} />
        <TextField
          name="_days"
          label="Số ngày được ở"
          inputMode="numeric"
          autoComplete="off"
          value={text}
          onChange={(e) => setTyped(e.target.value)}
          hint={free ? `Quốc tịch này được miễn thị thực ${free} ngày. Khách có visa thì sửa lại.` : "Không thấy trong danh sách miễn thị thực. Nhập theo visa."}
        />
        <div className="pb-3 sm:pt-6.5">
          <Button type="button" variant="outline" disabled={!expiry} onClick={() => expiry && onPermit(days === free ? VISA_FREE_LABEL : null, expiry)}>
            {expiry ? `Điền ${formatDay(expiry)}` : "Điền"}
          </Button>
        </div>
      </div>
      <p className="pb-3 text-xs text-muted-foreground">Chỉ là gợi ý, tính cả ngày nhập cảnh. Nếu dấu nhập cảnh ghi ngày khác, hãy theo dấu nhập cảnh.</p>
    </details>
  );
}

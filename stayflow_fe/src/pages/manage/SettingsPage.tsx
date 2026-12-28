import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { useSearchParams } from "react-router-dom";
import { Chips } from "@/components/filters";
import { ContractSettingsTab } from "@/features/contract-settings";
import { SystemConfig } from "@/features/system-config";
import { Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useForm } from "@/contexts/FormContext";
import { langName } from "@/features/invoice-email";
import { useAction, useApi } from "@/features/useApi";
import { api, type ApiError } from "@/services/api";
import type { Settings } from "@/types";

export default function SettingsPage() {
  const query = useApi<Settings>("/settings");
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab"), tab = asked === "system" || asked === "contract" ? asked : "general";
  return <Page form title="Cấu hình" guide={tab === "system" ? "config" : tab === "contract" ? "contractSettings" : "settings"}><div className="space-y-5">
    <Chips label="Phần cấu hình" value={tab} onChange={(t) => setParams(t === "general" ? {} : { tab: t }, { replace: true })} options={[{ value: "general", label: "Cấu hình chung" }, { value: "contract", label: "Hợp đồng và phiếu" }, { value: "system", label: "Thông số hệ thống" }]} />
    {tab === "system" ? <SystemConfig /> : tab === "contract" ? <ContractSettingsTab /> : <Loaded query={query}>{(s) => <Form key={s.version} s={s} />}</Loaded>}</div></Page>;
}

function Form({ s }: { s: Settings }) {
  const [v, setV] = useState<Values>({ ...s, electric_unit_price: s.electric_unit_price ?? "", water_unit_price: s.water_unit_price ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const open = useForm();
  const set = (p: Values) => setV((x) => ({ ...x, ...p }));
  const group = (title: string, fields: Field[], extra?: React.ReactNode) => <Panel title={title}><div className="grid grid-cols-2 gap-4">{fields.map((f) => <FieldInput key={f.name} field={f} values={v} set={set} error={errors[f.name]} />)}</div>{extra}</Panel>;
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api.put("/settings", { ...v, electric_unit_price: v.electric_unit_price || null, water_unit_price: v.water_unit_price || null, banks: undefined });
      toast.success("Đã lưu cấu hình.");
      await client.invalidateQueries();
    } catch (err) { const x = err as ApiError; setErrors({ form: x.message, ...x.fields }); } finally { setBusy(false); }
  }
  const tiers = v.odd_month_tiers as Settings["odd_month_tiers"];
  return (
    <form onSubmit={submit} className="grid gap-5 lg:grid-cols-2">
      {group("Tòa nhà", [{ name: "property_name", label: "Tên", required: true }, { name: "property_address", label: "Địa chỉ", hint: "Dùng trên hóa đơn và file khai báo lưu trú." }, { name: "contact_phone", label: "Điện thoại", half: true }, { name: "contact_zalo", label: "Số Zalo", half: true }, { name: "contact_email", label: "Email" }])}
      <div className="grid content-start gap-5">
        {group("Tài khoản nhận tiền", [{ name: "bank_bin", label: "Ngân hàng", type: "select", options: [{ value: "", label: "Chưa chọn" }, ...Object.entries(s.banks).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))] }, { name: "bank_account_no", label: "Số tài khoản", half: true }, { name: "bank_account_name", label: "Tên chủ tài khoản", half: true }], <p className="mt-3 text-sm text-muted-foreground">Sau khi lưu, mở một hóa đơn chưa thu và quét thử mã QR bằng app ngân hàng của bạn.</p>)}
        {group("Điện nước", [{ name: "electric_unit_price", label: "Giá điện mỗi kWh", type: "money", half: true }, { name: "water_unit_price", label: "Giá nước mỗi m³", type: "money", half: true }])}
      </div>
      {group("Thư báo khi có khách hỏi phòng", [{ name: "request_emails", label: "Gửi tới", placeholder: s.contact_email, hint: "Nhiều địa chỉ thì cách nhau bằng dấu phẩy, tối đa 5. Để trống thì gửi tới Email ở trên." }], <MailStatus />)}
      {group("Giờ giấc và cuối tuần", [{ name: "check_in_time", label: "Nhận phòng từ", type: "time", required: true, half: true }, { name: "check_out_time", label: "Trả phòng trước", type: "time", required: true, half: true }],
        <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">Các đêm tính giá cuối tuần</legend><div className="flex flex-wrap gap-4">{["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((name, i) => <label key={name} className="flex items-center gap-2 text-sm"><Checkbox checked={v.weekend_days.includes(i)} onCheckedChange={(c) => set({ weekend_days: c ? [...v.weekend_days, i].sort() : v.weekend_days.filter((d: number) => d !== i) })} />{name}</label>)}</div></fieldset>)}
      <Panel title="Tháng lẻ của khách dài hạn"><p className="mb-4 text-sm text-muted-foreground">Ở trọn tháng tính 100%. Vào hoặc ra giữa tháng tính theo bậc:</p>
        <ul className="space-y-3">{tiers.map((t, i) => { const change = (p: Values) => set({ odd_month_tiers: tiers.map((x, n) => (n === i ? { ...x, ...p } : x)) }); return <li key={i} className="grid grid-cols-2 gap-3"><FieldInput field={{ name: "max_nights", label: "Tới số đêm", type: "number", whole: true, min: "1", max: "30", required: true, half: true }} values={t} set={change} /><FieldInput field={{ name: "percent", label: "Tính phần trăm", type: "number", whole: true, max: "100", required: true, half: true }} values={t} set={change} /></li>; })}</ul><p className="mt-3 text-sm text-muted-foreground">Ở nhiều hơn bậc cuối thì tính 100%.</p>{errors.odd_month_tiers && <p className="mt-2 text-sm text-destructive">{errors.odd_month_tiers}</p>}</Panel>
      {group("Ảnh giấy tờ", [{ name: "id_photo_retention_months", label: "Giữ ảnh sau khi khách trả phòng (tháng)", type: "number", whole: true, min: "1", max: "120", required: true }], <Button type="button" variant="outline" className="mt-4" onClick={() => open({ title: "Xóa ảnh giấy tờ quá hạn?", description: `Xóa ảnh của khách đã trả phòng hơn ${s.id_photo_retention_months} tháng. Hồ sơ khách và lịch sử ở vẫn còn.`, action: "Xóa ảnh quá hạn", danger: true, done: "Đã xóa ảnh quá hạn.", submit: () => api.post("/files/purge") })}>Xóa ảnh quá hạn ngay</Button>)}
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-4 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6 lg:col-span-2">{errors.form && <p role="alert" className="text-sm text-destructive">{errors.form}</p>}<Button type="submit" disabled={busy}>{busy ? "Đang lưu…" : "Lưu cấu hình"}</Button></div>
    </form>
  );
}

function MailStatus() {
  const { data: m } = useApi<{ enabled: boolean; test_to: string; to: string[] }>("/settings/email");
  const test = useAction("Đã gửi thư thử. Xem hộp thư, cả mục thư rác.");
  const open = useForm();
  if (!m) return null;
  if (!m.enabled) return <p className="mt-3 text-sm text-muted-foreground">Chưa gửi được thư: máy chủ chưa có tài khoản gửi. Điền mục email trong file cấu hình rồi khởi động lại.</p>;
  return (
    <div className="mt-4 space-y-3 text-sm">
      {m.test_to ? <p className="rounded-md bg-[var(--st-dirty-bg)] p-3">Đang ở chế độ thử: mọi thư chỉ tới <b className="break-all">{m.test_to}</b>. Khi dùng thật, xóa dòng test_to trong file cấu hình.</p> : <p>{m.to.length ? <>Thư đang gửi tới <b className="break-all">{m.to.join(", ")}</b>.</> : "Chưa có địa chỉ nhận. Điền ở trên rồi lưu."}</p>}
      <Button type="button" variant="outline" disabled={test.isPending || (!m.to.length && !m.test_to)} onClick={() => test.mutate(() => api.post("/settings/email/test", {}))}>{test.isPending ? "Đang gửi…" : "Gửi thư thử"}</Button>
      <Button type="button" variant="outline" className="ml-2" disabled={!m.to.length && !m.test_to} onClick={() => open({ title: "Gửi thử thư cảm ơn", description: "Thư mẫu gửi tới địa chỉ nhận ở trên, không gửi cho khách.", initial: { lang: "vi" }, fields: [{ name: "lang", label: "Thư viết bằng", type: "select", required: true, options: ["vi", "en", "ko", "zh", "es", "ru"].map((value) => ({ value, label: langName(value) })) }], action: "Gửi thử", done: "Đã gửi thư thử. Xem hộp thư, cả mục thư rác.", submit: (v) => api.post("/settings/email/test", { kind: "THANKS", lang: v.lang }) })}>Gửi thử thư cảm ơn</Button>
    </div>
  );
}

import { IconCheck, IconClock, IconExternalLink, IconFileSpreadsheet, IconFileText, IconFileUpload, IconHome, IconNotebook, IconPrinter, IconWorld } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import type { Field, Values } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { DeclarePopup, OfficialForm, PORTAL } from "@/features/declare-popup";
import { PortalPopup } from "@/features/portal-popup";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { addDays, country, date, dateTime, today } from "@/lib/format";
import { api } from "@/services/api";
import type { Declaration, Declarations } from "@/types";

/** Hạn khai báo của khách Việt: 23:00 ngày đến; đến sau 23:00 thì 08:00 hôm sau. Khách nước ngoài: ngay khi đến. */
function deadline(d: Declaration) {
  if (d.guest.nationality !== "VN") return { text: "Khai ngay", late: true };
  const vn = new Date(new Date(d.arrived_at).getTime() + 7 * 3_600_000); // giờ Việt Nam luôn là UTC+7
  const day = vn.toISOString().slice(0, 10);
  const after = vn.getUTCHours() >= 23;
  const at = new Date(after ? `${addDays(day, 1)}T08:00:00+07:00` : `${day}T23:00:00+07:00`);
  return { text: `${after ? "08:00" : "23:00"} ngày ${date(after ? addDays(day, 1) : day)}`, late: Date.now() > at.getTime() };
}

/** Mã này do cổng của Bộ Công an cấp sau khi nhận khai báo. App chỉ lưu lại, không bao giờ tự tạo. */
const codeField: Field = { name: "ref", label: "Mã hồ sơ do Bộ Công an cấp", hint: "Chép từ cổng sau khi gửi. Chưa có thì để trống, thêm sau cũng được." };

export default function DeclarationsPage() {
  const f = useFilters();
  const state = f.get("status") || "PENDING", who = f.get("who");
  const [item, setItem] = useState<Declaration | null>(null);
  const [portal, setPortal] = useState(false);
  const query = useApi<Declarations>("/declarations", { ...f.list, status: state, who });
  const { can } = useAuth();
  const open = useForm();
  const download = useAction();
  const exportable = can("guests:declare") && can("guests:sensitive");
  const pending = state === "PENDING";
  const all = query.data?.all ?? 0, foreigners = query.data?.foreigners ?? 0;
  const range = (title: string, description: string, action: string, submit: (v: Values) => Promise<unknown>) => open({ title, description, action, submit, initial: { from: `${today().slice(0, 7)}-01`, to: today() }, fields: [{ name: "from", label: "Từ ngày", type: "date", required: true, half: true }, { name: "to", label: "Đến hết ngày", type: "date", required: true, half: true }] });
  const setCode = (d: Declaration) => open({ title: `Mã hồ sơ của ${d.guest.full_name}`, done: "Đã lưu mã hồ sơ.", initial: { ref: d.declaration_ref }, fields: [codeField], submit: (v) => api.post(`/declarations/${d.id}`, v) });
  const paper = () => open({ title: "Phiếu theo mẫu của Bộ Công an", description: "Mỗi phiếu ghi được nhiều khách, gồm mọi khách đã đến trong khoảng ngày. Phiếu mở ở tab mới, ở đó in hoặc tải file Word.", action: "Mở phiếu", initial: { form: "NA17", from: today(), to: today() },
    fields: [{ name: "form", label: "Mẫu", type: "select", options: [{ value: "NA17", label: "NA17, khách nước ngoài" }, { value: "CT14", label: "CT14, khách Việt Nam" }] }, { name: "from", label: "Từ ngày", type: "date", required: true, half: true }, { name: "to", label: "Đến hết ngày", type: "date", required: true, half: true }],
    submit: async (v) => { window.open(`/print/official-form?form=${v.form}&from=${v.from}&to=${v.to}`, "_blank", "noopener"); } });
  const declare = (d: Declaration) => { setItem(null); open({ title: `Đã khai báo cho ${d.guest.full_name}?`, description: d.missing.length ? `Hồ sơ còn thiếu ${d.missing.join(", ")}. Chỉ đánh dấu khi bạn đã khai báo xong trên cổng của Bộ Công an.` : "Chỉ đánh dấu khi bạn đã khai báo xong trên cổng của Bộ Công an.", action: "Đã khai báo", done: "Đã ghi nhận.", fields: [codeField], submit: (v) => api.post(`/declarations/${d.id}`, v) }); };
  return (
    <Page title="Khai báo lưu trú" guide="declarations" actions={exportable && <>
      <Button variant="outline" onClick={paper}><IconFileText />Phiếu NA17, CT14</Button>
      <Button variant="outline" onClick={() => range("In sổ khách lưu trú", "Bản in mở ở tab mới, gồm mọi khách đã đến trong khoảng ngày.", "In", async (v) => { window.open(`/print/register?from=${v.from}&to=${v.to}`, "_blank", "noopener"); })}><IconPrinter />In sổ khách</Button>
      <Button variant="outline" onClick={() => range("Sổ khách lưu trú", "Danh sách mọi khách đã đến trong khoảng ngày, cả đã khai và chưa khai.", "Tải Excel", (v) => api.download("/declarations/register", v))}><IconNotebook />Sổ khách lưu trú</Button></>}>
      <div className="flex flex-wrap items-center justify-between gap-3"><Chips label="Trạng thái" value={state} onChange={(v) => f.set({ status: v })} options={[{ value: "PENDING", label: "Chưa khai báo", icon: IconClock }, { value: "DECLARED", label: "Đã khai báo", icon: IconCheck }]} /><div className="flex flex-wrap items-center gap-2"><Button variant="link" asChild><a href={PORTAL} target="_blank" rel="noreferrer">Mở cổng khai báo của Bộ Công an<IconExternalLink /></a></Button>{exportable && <Button onClick={() => setPortal(true)}><IconFileUpload />File cho cổng</Button>}</div></div>
      <div className="flex flex-wrap gap-3"><Chips label="Loại khách" value={who} onChange={(v) => f.set({ who: v })} options={[{ value: "", label: `Tất cả (${all})` }, { value: "FOREIGN", label: `Nước ngoài (${foreigners})`, icon: IconWorld }, { value: "VN", label: `Việt Nam (${all - foreigners})`, icon: IconHome }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên khách, phòng, mã hồ sơ" />{exportable && <Button className="sm:ml-auto" variant="outline" disabled={download.isPending} onClick={() => download.mutate(() => api.download("/declarations/export"))}><IconFileSpreadsheet />Xuất Excel</Button>}</div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(r) => r.id} empty={who ? "Không có khách nào thuộc nhóm này." : pending ? "Mọi khách đã đến đều được khai báo." : "Chưa có khách nào được khai báo."} columns={[
        { head: "Khách", cell: (r) => <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/manage/guests/${r.guest_id}`}>{r.guest.full_name}</Link> },
        { head: "Quốc tịch", cell: (r) => country(r.guest.nationality) }, { head: "Phòng", cell: (r) => <b>{r.room_number}</b> }, { head: "Đến lúc", cell: (r) => dateTime(r.arrived_at) }, { head: "Dự kiến đi", cell: (r) => date(r.check_out) },
        ...(pending ? [
          { head: "Hạn khai", cell: (r: Declaration) => { const d = deadline(r); return <Badge tone={d.late ? "maintenance" : "dirty"}>{d.late && r.guest.nationality === "VN" ? `Quá hạn ${d.text}` : d.text}</Badge>; } },
          { head: "Còn thiếu", cell: (r: Declaration) => r.missing.length ? <span className="text-[var(--st-dirty)]">{r.missing.join(", ")}</span> : "Đủ thông tin" },
          { head: "", right: true, cell: (r: Declaration) => can("guests:declare") && <Button size="sm" variant="outline" onClick={() => setItem(r)}>Khai báo</Button> },
        ] : [{ head: "Khai lúc", cell: (r: Declaration) => dateTime(r.declared_at) }, { head: "Người khai", cell: (r: Declaration) => r.declared_by_name ?? "–" }, { head: "Mã đặt phòng", cell: (r: Declaration) => <Link className="text-primary underline-offset-4 hover:underline" to={`/manage/bookings/${r.booking_id}`}>{r.code}</Link> }, { head: "Mã hồ sơ Bộ Công an", cell: (r: Declaration) => r.declaration_ref || <span className="text-muted-foreground">Chưa ghi</span> },
          { head: "", right: true, cell: (r: Declaration) => can("guests:declare") && <span className="flex justify-end gap-2">{exportable && <OfficialForm d={r} small />}<Button size="sm" variant="outline" onClick={() => setCode(r)}>{r.declaration_ref ? "Sửa mã" : "Ghi mã"}</Button></span> }]),
      ]} /></Panel>
      {portal && <PortalPopup onClose={() => setPortal(false)} />}
      <DeclarePopup item={item} onClose={() => setItem(null)} onDeclared={declare} />
    </Page>
  );
}

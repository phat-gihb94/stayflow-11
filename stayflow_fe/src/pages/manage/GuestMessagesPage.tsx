import { useState, type FormEvent } from "react";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { ComingSoon } from "@/components/coming-soon";
import { DataTable, Loaded, Page, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { ready } from "@/data/features";
import { useAction, useApi } from "@/features/useApi";
import { placeholders } from "@/lib/labels";
import { api, type ApiError } from "@/services/api";
import type { GuestInfo, MessageTemplate } from "@/types";

export default function GuestMessagesPage() {
  if (!ready.guestMessages) return <Page title="Gửi khách" guide="guestMessages"><ComingSoon>Tin nhắn mẫu và trang thông tin riêng cho từng khách sẽ có ở đây. Link bản đồ của tòa nhà điền ở Trang giới thiệu.</ComingSoon></Page>;
  return <GuestMessages />;
}

function GuestMessages() {
  const info = useApi<GuestInfo>("/guest-info");
  const query = useApi<{ items: MessageTemplate[]; placeholders: string[] }>("/message-templates");
  const open = useForm();
  const save = (t?: MessageTemplate) => open({
    title: t ? `Sửa ${t.name}` : "Thêm tin nhắn mẫu", wide: true, done: "Đã lưu tin nhắn mẫu.", initial: t ? { ...t } : {}, submit: ({ name, body_vi, body_en }) => { const b = { name, body_vi, body_en }; return t ? api.put(`/message-templates/${t.id}`, b) : api.post("/message-templates", b); },
    fields: [{ name: "name", label: "Tên mẫu", required: true }, { name: "body_vi", label: "Tiếng Việt", type: "textarea", required: true }, { name: "body_en", label: "Tiếng Anh", type: "textarea" },
      { name: "help", label: "", type: "custom", render: () => <div className="rounded-md bg-muted p-3 text-sm"><p className="mb-2 font-medium">Chỗ điền tự động</p><ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">{query.data?.placeholders.map((p) => <li key={p}><code className="rounded bg-card px-1.5 py-0.5 text-xs">{`{${p}}`}</code> {placeholders[p]}</li>)}</ul></div> }],
  });
  return (
    <Page title="Gửi khách" guide="guestMessages" actions={<Button onClick={() => save()}>Thêm tin nhắn mẫu</Button>}>
      <Panel title="Tin nhắn mẫu" flush><Loaded query={query}>{(d) => <DataTable rows={d.items} rowKey={(t) => t.id} empty="Chưa có mẫu nào. Bấm Thêm tin nhắn mẫu để bắt đầu." columns={[
        { head: "Tên mẫu", cell: (t) => <span className="font-medium md:whitespace-nowrap">{t.name}</span> }, { head: "Nội dung", className: "w-full", cell: (t) => <span className="line-clamp-2 text-left text-muted-foreground">{t.body_vi}</span> }, { head: "Tiếng Anh", cell: (t) => (t.body_en ? "Có" : "Chưa có") },
        { head: "", right: true, cell: (t) => <span className="flex justify-end gap-1.5"><Button size="sm" variant="outline" onClick={() => save(t)}>Sửa</Button><Button size="sm" variant="ghost" onClick={() => open({ title: `Xóa mẫu ${t.name}?`, description: "Tin nhắn đã gửi cho khách không bị ảnh hưởng.", action: "Xóa mẫu", danger: true, done: "Đã xóa mẫu.", submit: () => api.del(`/message-templates/${t.id}`) })}>Xóa</Button></span> },
      ]} />}</Loaded></Panel>
      <Loaded query={info}>{(d) => <InfoForm d={d} />}</Loaded>
    </Page>
  );
}

const fields: Field[] = [
  { name: "wifi_name", label: "Tên Wi-Fi cho khách", half: true, hint: "Dùng mạng riêng cho khách, tách khỏi mạng của máy quản lý." }, { name: "wifi_password", label: "Mật khẩu Wi-Fi", half: true, hint: "Chỉ hiện cho khách sau khi nhận phòng." },
  { name: "map_url", label: "Link bản đồ", half: true, placeholder: "https://maps.app.goo.gl/..." }, { name: "emergency", label: "Liên hệ khẩn cấp", half: true, placeholder: "Quản lý 09..., cứu thương 115" },
  { name: "guide_vi", label: "Chỉ đường và nội quy, tiếng Việt", type: "textarea" }, { name: "guide_en", label: "Chỉ đường và nội quy, tiếng Anh", type: "textarea" },
];
function InfoForm({ d }: { d: GuestInfo }) {
  const [v, setV] = useState<Values>({ ...d });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const action = useAction("Đã lưu thông tin gửi khách.");
  const submit = (e: FormEvent) => { e.preventDefault(); setErrors({}); const { wifi_name, wifi_password, map_url, emergency, guide_vi, guide_en } = v; action.mutate(() => api.put("/guest-info", { wifi_name, wifi_password, map_url, emergency, guide_vi, guide_en }), { onError: (x) => setErrors((x as ApiError).fields ?? {}) }); };
  return <Panel title="Trang thông tin cho khách"><form onSubmit={submit} className="grid grid-cols-2 gap-4">{fields.map((f) => <FieldInput key={f.name} field={f} values={v} error={errors[f.name]} set={(p) => setV((x) => ({ ...x, ...p }))} />)}<div className="col-span-2 flex justify-end"><Button type="submit" disabled={action.isPending}>{action.isPending ? "Đang lưu…" : "Lưu thông tin"}</Button></div></form></Panel>;
}

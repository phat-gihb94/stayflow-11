import { IconArrowDown, IconArrowUp, IconExternalLink, IconEye, IconEyeOff, IconList, IconPlus } from "@tabler/icons-react";
import { Chips, Search } from "@/components/filters";
import type { Field } from "@/components/fields";
import { Page, PagedTable, Panel, Tag } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { api } from "@/services/api";
import type { Faq, List } from "@/types";

const fields: Field[] = [
  { name: "question_vi", label: "Câu hỏi, tiếng Việt", required: true, half: true, placeholder: "Có chỗ để xe máy không?" }, { name: "question_en", label: "Câu hỏi, tiếng Anh", half: true, placeholder: "Is there motorbike parking?" },
  { name: "answer_vi", label: "Trả lời, tiếng Việt", type: "textarea", required: true, half: true }, { name: "answer_en", label: "Trả lời, tiếng Anh", type: "textarea", half: true, hint: "Để trống thì khách nước ngoài thấy tiếng Việt." },
  { name: "is_shown", label: "Hiện cho khách", type: "checkbox" },
];
const body = ({ question_vi, question_en, answer_vi, answer_en, is_shown }: Faq) => ({ question_vi, question_en, answer_vi, answer_en, is_shown });

export default function FaqsPage() {
  const f = useFilters();
  const query = useApi<List<Faq>>("/faqs", { ...f.list, status: f.get("status") });
  const open = useForm();
  const move = useAction();
  const toggle = useAction("Đã lưu.");
  const edit = (x?: Faq) => open({ title: x ? "Sửa câu hỏi" : "Thêm câu hỏi", wide: true, fields, initial: x ?? { is_shown: true }, action: x ? "Lưu" : "Thêm", done: x ? "Đã lưu." : "Đã thêm câu hỏi.", submit: (v) => { const data = body({ question_en: "", answer_en: "", ...v } as Faq); return x ? api.put(`/faqs/${x.id}`, data) : api.post("/faqs", data); } });
  // Đang lọc thì câu liền trên màn hình không phải câu liền thật, nên khóa nút đổi chỗ.
  const filtered = Boolean(f.get("search") || f.get("status"));
  const first = (f.page - 1) * f.limit;
  return (
    <Page title="Câu hỏi hay gặp" guide="faqs" actions={<><Button variant="outline" asChild><a href="/cau-hoi-thuong-gap" target="_blank" rel="noreferrer">Xem trang<IconExternalLink /></a></Button><Button onClick={() => edit()}><IconPlus />Thêm câu hỏi</Button></>}>
      <div className="flex flex-wrap gap-3"><Chips label="Lọc câu hỏi" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả", icon: IconList }, { value: "SHOWN", label: "Đang hiện", icon: IconEye }, { value: "HIDDEN", label: "Đang ẩn", icon: IconEyeOff }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tìm câu hỏi, câu trả lời" /></div>
      <Panel flush>
        <PagedTable query={query} filters={f} rowKey={(x) => x.id} empty="Chưa có câu hỏi nào. Bấm Thêm câu hỏi để bắt đầu." columns={[
          { head: "Thứ tự", className: "w-24", cell: (x) => { const i = first + (query.data?.items.indexOf(x) ?? 0); return <span className="flex"><Button size="icon-sm" variant="ghost" aria-label={`Đưa lên: ${x.question_vi}`} disabled={filtered || i === 0 || move.isPending} onClick={() => move.mutate(() => api.post(`/faqs/${x.id}/move`, { up: true }))}><IconArrowUp /></Button><Button size="icon-sm" variant="ghost" aria-label={`Đưa xuống: ${x.question_vi}`} disabled={filtered || i === (query.data?.total ?? 0) - 1 || move.isPending} onClick={() => move.mutate(() => api.post(`/faqs/${x.id}/move`, { up: false }))}><IconArrowDown /></Button></span>; } },
          { head: "Câu hỏi và trả lời", className: "min-w-72 whitespace-normal", cell: (x) => <><p className="font-medium">{x.question_vi}</p><p className="mt-0.5 line-clamp-2 text-muted-foreground">{x.answer_vi}</p></> },
          { head: "Tiếng Anh", cell: (x) => (x.question_en && x.answer_en ? "Đủ" : <span className="text-[var(--st-dirty)]">Còn thiếu</span>) },
          { head: "Trạng thái", cell: (x) => <Tag label={x.is_shown ? "Đang hiện" : "Đang ẩn"} tone={x.is_shown ? "ready" : "neutral"} /> },
          { head: "", right: true, cell: (x) => <span className="flex justify-end gap-1"><Button size="sm" variant="ghost" aria-label={`Xóa: ${x.question_vi}`} onClick={() => open({ title: "Xóa câu hỏi này?", description: x.question_vi, action: "Xóa", danger: true, done: "Đã xóa.", submit: () => api.del(`/faqs/${x.id}`) })}>Xóa</Button><Button size="sm" variant="ghost" disabled={toggle.isPending} aria-label={`${x.is_shown ? "Ẩn" : "Hiện"}: ${x.question_vi}`} onClick={() => toggle.mutate(() => api.put(`/faqs/${x.id}`, { ...body(x), is_shown: !x.is_shown }))}>{x.is_shown ? "Ẩn" : "Hiện"}</Button><Button size="sm" variant="outline" aria-label={`Sửa: ${x.question_vi}`} onClick={() => edit(x)}>Sửa</Button></span> },
        ]} />
      </Panel>
    </Page>
  );
}

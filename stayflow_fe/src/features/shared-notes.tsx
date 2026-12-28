import { IconNote } from "@tabler/icons-react";
import { Empty, Loaded, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { dateTime } from "@/lib/format";
import { api } from "@/services/api";
import type { NoteBoard, SharedNote } from "@/types";

/** Ghi chú chung ở Tổng quan. Ai xem được Tổng quan đều đọc được. */
export function SharedNotes() {
  const query = useApi<NoteBoard>("/notes");
  const write = useAuth().can("notes:manage");
  const open = useForm();
  const finish = useAction();
  const edit = (n?: SharedNote) => open({
    title: n ? "Sửa ghi chú" : "Thêm ghi chú", description: "Mọi người dùng app đều đọc được, nên đừng ghi mật khẩu, mã cửa hay số giấy tờ của khách.", action: n ? "Lưu" : "Thêm", done: n ? "Đã lưu ghi chú." : "Đã thêm ghi chú.",
    initial: { content: n?.content ?? "" }, fields: [{ name: "content", label: "Nội dung", type: "textarea", required: true, placeholder: "Thứ Sáu thợ tới bảo dưỡng thang máy, nhớ báo khách tầng 5 và 6" }],
    submit: (v) => (n ? api.put(`/notes/${n.id}`, { content: v.content, version: n.version }) : api.post("/notes", { content: v.content })),
  });
  const remove = (n: SharedNote) => open({ title: "Xóa ghi chú này?", description: n.content, action: "Xóa", danger: true, done: "Đã xóa ghi chú.", submit: () => api.del(`/notes/${n.id}`) });
  const row = (n: SharedNote) => (
    <li key={n.id} className="px-4 py-2.5 md:px-5">
      <p className={n.done_at ? "break-words whitespace-pre-wrap text-muted-foreground line-through" : "break-words whitespace-pre-wrap"}>{n.content}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
        <span className="text-xs text-muted-foreground">{n.done_at ? `${n.done_by_name} làm xong ${dateTime(n.done_at)}` : `${n.created_by_name}, ${dateTime(n.created_at)}`}</span>
        {write && <span className="ml-auto flex gap-1">{n.done_at ? <Button size="sm" variant="ghost" disabled={finish.isPending} onClick={() => finish.mutate(() => api.post(`/notes/${n.id}/done`, { done: false }))}>Mở lại</Button> : <>
          <Button size="sm" variant="ghost" onClick={() => remove(n)}>Xóa</Button><Button size="sm" variant="ghost" onClick={() => edit(n)}>Sửa</Button>
          <Button size="sm" variant="outline" disabled={finish.isPending} onClick={() => finish.mutate(() => api.post(`/notes/${n.id}/done`, { done: true }))}>Xong</Button></>}</span>}
      </div>
    </li>
  );
  return (
    <Panel icon={IconNote} tone="teal" title={query.data?.open.length ? `Ghi chú chung (${query.data.open.length})` : "Ghi chú chung"} flush action={write && <Button size="sm" variant="outline" onClick={() => edit()}>Thêm ghi chú</Button>}>
      <Loaded query={query}>{(b) => <div className="max-h-80 overflow-y-auto border-t text-sm">
        {b.open.length ? <ul className="divide-y">{b.open.map(row)}</ul> : <Empty>{write ? "Chưa có ghi chú nào. Bấm Thêm ghi chú để nhắn cho cả nhà." : "Chưa có ghi chú nào."}</Empty>}
        {b.done.length > 0 && <details className="border-t"><summary className="cursor-pointer px-4 py-2.5 text-muted-foreground md:px-5">Đã xong gần đây ({b.done.length})</summary><ul className="divide-y border-t">{b.done.map(row)}</ul></details>}
      </div>}</Loaded>
    </Panel>
  );
}

import { IconCircleCheck, IconList, IconPencil, IconPhoto, IconPlus } from "@tabler/icons-react";
import { useNavigate } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Page, PagedTable, Panel, Tag } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { dateOf, dateTime } from "@/lib/format";
import { api } from "@/services/api";
import type { List, Post } from "@/types";

export default function PostsPage() {
  const f = useFilters();
  const query = useApi<List<Post>>("/posts", { ...f.list, status: f.get("status") });
  const live = useApi<List<Post>>("/posts", { status: "PUBLISHED", limit: 10 }).data?.total;
  const open = useForm();
  const navigate = useNavigate();
  const create = () => open({ title: "Viết bài mới", description: "Đặt tên bài trước. Bài mới là bản nháp, khách chưa thấy cho tới khi bạn bấm Đăng.", fields: [{ name: "title_vi", label: "Tên bài", required: true, placeholder: "Đi chợ gần tòa nhà" }], action: "Viết tiếp", submit: (v) => api.post<{ id: number }>("/posts", v), onDone: (r: { id: number }) => navigate(`/manage/blog/${r.id}`) });
  return (
    <Page title="Blog" guide="blog" actions={<Button onClick={create}><IconPlus />Viết bài</Button>}>
      {live === 0 && <p className="rounded-xl bg-[var(--st-occupied-bg)] px-4 py-3 text-sm text-[var(--st-occupied)]">Chưa có bài nào được đăng, nên mục Blog đang ẩn trên trang giới thiệu. Đăng bài đầu tiên thì mục này tự hiện.</p>}
      <div className="flex flex-wrap gap-3"><Chips label="Lọc bài viết" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả", icon: IconList }, { value: "PUBLISHED", label: "Đã đăng", icon: IconCircleCheck }, { value: "DRAFT", label: "Bản nháp", icon: IconPencil }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tìm tên bài, nội dung" /></div>
      <Panel flush>
        <PagedTable query={query} filters={f} rowKey={(x) => x.id} onRow={(x) => navigate(`/manage/blog/${x.id}`)} empty="Chưa có bài viết nào. Bấm Viết bài để bắt đầu." columns={[
          { head: "Bài viết", className: "min-w-64 whitespace-normal", cell: (x) => <span className="flex items-center gap-3"><Cover id={x.cover_photo_id} /><span className="min-w-0"><b className="font-medium">{x.title_vi}</b>{x.excerpt_vi && <span className="line-clamp-1 text-muted-foreground">{x.excerpt_vi}</span>}</span></span> },
          { head: "Tiếng Anh", cell: (x) => (x.title_en && x.body_en ? "Đủ" : <span className="text-[var(--st-dirty)]">Còn thiếu</span>) },
          { head: "Trạng thái", cell: (x) => <Tag label={x.is_published ? "Đã đăng" : "Bản nháp"} tone={x.is_published ? "ready" : "dirty"} /> },
          { head: "Ngày đăng", cell: (x) => (x.published_at ? dateOf(x.published_at) : "–") },
          { head: "Sửa lần cuối", cell: (x) => dateTime(x.updated_at) },
        ]} />
      </Panel>
    </Page>
  );
}

const Cover = ({ id }: { id: string | null }) => <span className="flex h-12 w-18 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">{id ? <img src={`/api/v1/post-photos/${id}`} alt="" loading="lazy" className="size-full object-cover" /> : <IconPhoto aria-hidden className="size-5" />}</span>;

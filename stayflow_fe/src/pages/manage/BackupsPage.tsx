import { IconCircleCheck, IconAlertTriangle } from "@tabler/icons-react";
import { useState } from "react";
import { Loaded, Page, PagedTable, Panel } from "@/components/page";
import { Search } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { dateTime, fileSize } from "@/lib/format";
import { api } from "@/services/api";
import type { Backups } from "@/types";

interface Manifest { created_at: string; counts: Record<string, number> }

export default function BackupsPage() {
  const f = useFilters();
  const query = useApi<Backups>("/backups", f.list);
  const create = useAction("Đã sao lưu và kiểm tra lại.");
  const other = useAction();
  const open = useForm();
  const [checked, setChecked] = useState<Record<string, string>>({});
  return (
    <Page title="Sao lưu" guide="backups" actions={<Button disabled={create.isPending} onClick={() => create.mutate(() => api.post("/backups"))}>{create.isPending ? "Đang sao lưu…" : "Sao lưu ngay"}</Button>}>
      <Loaded query={query}>{(b) => {
        const notes = [b.last_error && `Lần sao lưu gần nhất bị lỗi: ${b.last_error}`, b.stale && "Đã quá 2 ngày chưa có bản sao lưu mới.", !b.enabled && "Sao lưu tự động đang tắt trong file cấu hình.", !b.remote && "Bản sao lưu mới chỉ nằm trên máy này. Hãy đặt remote_dir trong file cấu hình để có thêm một bản ở nơi khác."].filter(Boolean) as string[];
        return <>
          {notes.length ? <ul className="space-y-2 rounded-xl bg-[var(--st-dirty-bg)] p-4 text-sm">{notes.map((n) => <li key={n} className="flex gap-2"><IconAlertTriangle className="size-5 shrink-0 text-[var(--st-dirty)]" />{n}</li>)}</ul> : <p className="flex items-center gap-2 text-sm"><IconCircleCheck className="text-[var(--st-ready)]" />Sao lưu tự động đang chạy tốt, có bản ở nơi thứ hai.</p>}
          <Search value={f.get("search")} onChange={f.search} placeholder="Ngày, ví dụ 28/12/2026" />
          <Panel flush><PagedTable query={query} filters={f} rowKey={(x) => x.name} empty="Chưa có bản sao lưu nào. Bấm Sao lưu ngay để tạo bản đầu tiên." columns={[
            { head: "Thời điểm", cell: (x) => <span className="font-medium">{dateTime(x.created_at)}<span className="block text-xs font-normal text-muted-foreground">{x.name}</span></span> }, { head: "Dung lượng", right: true, cell: (x) => fileSize(x.size) }, { head: "Kiểm tra", cell: (x) => checked[x.name] ?? <Button size="sm" variant="ghost" onClick={() => other.mutate(async () => { const m = await api.get<Manifest>(`/backups/${x.name}`); setChecked((c) => ({ ...c, [x.name]: `Mở được: ${m.counts.bookings} đặt phòng, ${m.counts.guests} khách, ${m.counts.invoices} hóa đơn` })); })}>Kiểm tra</Button> },
            { head: "", right: true, cell: (x) => <span className="flex justify-end gap-1.5"><Button size="sm" variant="outline" onClick={() => other.mutate(() => api.download(`/backups/${x.name}/download`))}>Tải về</Button><Button size="sm" variant="outline" onClick={() => open({ title: "Khôi phục dữ liệu?", description: `Toàn bộ dữ liệu hiện tại sẽ được thay bằng dữ liệu lúc ${dateTime(x.created_at)}. App tự sao lưu dữ liệu hiện tại trước khi thay. Mọi người sẽ phải đăng nhập lại.`, action: "Khôi phục", danger: true, done: "Đã khôi phục. Hãy đăng nhập lại.", fields: [{ name: "password", label: "Mật khẩu của bạn", type: "password", required: true }, { name: "confirm", label: "Gõ KHOI PHUC để xác nhận", required: true }], submit: (v) => api.post(`/backups/${x.name}/restore`, v) })}>Khôi phục</Button></span> },
          ]} /></Panel></>;
      }}</Loaded>
    </Page>
  );
}

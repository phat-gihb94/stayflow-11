import { Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { RangeFilter } from "@/components/range";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { dateTime } from "@/lib/format";
import type { AuditLog, List } from "@/types";

export default function AuditPage() {
  const f = useFilters();
  const days = { from: f.get("from"), to: f.get("to") };
  const query = useApi<List<AuditLog>>("/audit", { ...f.list, ...days });
  return (
    <Page title="Nhật ký" guide="audit">
      <div className="flex flex-wrap gap-3"><Search value={f.get("search")} onChange={f.search} placeholder="Tên người, mã, nội dung" /><RangeFilter all value={days} onChange={(d) => f.set({ ...d })} /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(a) => a.id} empty="Không có dòng nhật ký nào trong khoảng này." columns={[
        { head: "Việc đã làm", cell: (a) => <span className="font-medium">{a.summary}</span> },
        { head: "Người làm", cell: (a) => <span className="whitespace-nowrap">{a.user_name || "Hệ thống"}{a.via_grant && <Badge tone="dirty" className="ml-2">Ủy quyền</Badge>}</span> }, { head: "Lúc", right: true, cell: (a) => dateTime(a.created_at) },
      ]} /></Panel>
    </Page>
  );
}

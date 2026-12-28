import { IconCheck, IconClock } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useMaintenanceForms } from "@/features/maintenance-forms";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, money, today } from "@/lib/format";
import { assetWork, sharedArea } from "@/lib/labels";
import type { List, Maintenance } from "@/types";

export default function MaintenancePage() {
  const f = useFilters();
  const status = f.get("status") || "PENDING";
  const query = useApi<List<Maintenance>>("/maintenances", { ...f.list, status });
  const { can } = useAuth();
  const forms = useMaintenanceForms();
  const edit = can("maintenance:manage");
  return (
    <Page title="Bảo trì" guide="maintenance" actions={edit && <Button onClick={() => void forms.report()}>Báo hỏng</Button>}>
      <div className="flex flex-wrap gap-3"><Chips label="Trạng thái" value={status} onChange={(v) => f.set({ status: v })} options={[{ value: "PENDING", label: "Cần làm", icon: IconClock }, { value: "DONE", label: "Đã xong", icon: IconCheck }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Thiết bị, mô tả, phòng, khu vực chung" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(m) => m.id} empty={status === "PENDING" ? "Không có việc nào đang chờ." : "Chưa hoàn thành việc nào."} columns={[
        { head: "Thiết bị", cell: (m) => <span className="font-medium">{m.equipment}{m.description && <span className="block max-w-md text-xs font-normal text-muted-foreground">{m.description}</span>}{m.issue_kind && <span className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal">{m.status === "PENDING" && <Badge tone="maintenance">{assetWork[m.issue_kind][0].toUpperCase() + assetWork[m.issue_kind].slice(1)}</Badge>}{can("bookings:view") && <Link className="text-primary underline-offset-4 hover:underline" to={`/manage/bookings/${m.booking_id}`}>Mở đặt phòng</Link>}</span>}</span> }, { head: "Phòng", cell: (m) => <b>{m.room_number || sharedArea}</b> },
        status === "PENDING" ? { head: "Hạn", cell: (m) => (m.due_date ? <Badge tone={m.due_date < today() ? "maintenance" : "neutral"}>{date(m.due_date)}</Badge> : "–") } : { head: "Xong ngày", cell: (m) => date(m.performed_date) }, { head: "Lặp lại", cell: (m) => (m.interval_days ? `${m.interval_days} ngày` : "Không") },
        status === "PENDING" ? { head: "", right: true, cell: (m) => edit && <Button size="sm" variant="outline" onClick={() => forms.finish(m)}>Hoàn thành</Button> } : { head: "Chi phí", right: true, cell: (m) => (m.cost ? money(m.cost) : "–") },
      ]} /></Panel>
    </Page>
  );
}

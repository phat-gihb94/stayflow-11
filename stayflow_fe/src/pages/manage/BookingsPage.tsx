import { Link, useNavigate } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel, Status } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { ExportButton } from "@/features/export-button";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, money, nightsBetween } from "@/lib/format";
import { bookingStatus, bookingType } from "@/lib/labels";
import type { Booking, List } from "@/types";

export default function BookingsPage() {
  const f = useFilters();
  const { get, set, search } = f;
  const query = useApi<List<Booking>>("/bookings", { ...f.list, status: get("status") });
  const { can } = useAuth();
  const { source } = useCatalog();
  const navigate = useNavigate();
  return (
    <Page title="Đặt phòng" guide="bookings" actions={<><ExportButton url="/bookings/export" params={{ status: get("status"), search: get("search") }} />{can("bookings:create") && <Button asChild><Link to="/manage/bookings/new">Đặt phòng</Link></Button>}</>}>
      <div className="flex flex-wrap gap-3"><Chips label="Trạng thái" value={get("status")} onChange={(v) => set({ status: v })} options={[{ value: "", label: "Tất cả" }, ...["CHECKED_IN", "CONFIRMED", "CHECKED_OUT", "CANCELLED"].map((v) => ({ value: v, label: bookingStatus[v].label }))]} /><Search value={get("search")} onChange={search} placeholder="Tên khách, mã, số phòng" /></div>
      <Panel flush>
        <PagedTable query={query} filters={f} rowKey={(b) => b.id} onRow={(b) => navigate(`/manage/bookings/${b.id}`)} empty={get("search") || get("status") ? "Không có đặt phòng nào khớp." : "Chưa có đặt phòng nào. Bấm Đặt phòng để tạo mới."} columns={[
          { head: "Khách", cell: (b) => <span className="font-medium">{b.guest_name}{b.group_code && <Badge className="ml-2">Đoàn</Badge>}</span> },
          { head: "Phòng", cell: (b) => <b>{b.room_number}</b> },
          { head: "Thời gian", cell: (b) => <span className="tabular-nums">{date(b.check_in)} – {date(b.check_out)}</span> },
          { head: "Loại", cell: (b) => (b.type === "SHORT_TERM" ? `${nightsBetween(b.check_in, b.check_out)} đêm` : bookingType[b.type]) },
          { head: "Kênh", cell: (b) => source[b.source] },
          { head: "Trạng thái", cell: (b) => <Status value={b.status} map={bookingStatus} /> },
          ...(can("invoices:view") ? [{ head: "Còn nợ", right: true, cell: (b: Booking) => (b.debt ? <span className="font-medium text-destructive">{money(b.debt)}</span> : "–") }] : []),
          { head: "Mã", cell: (b) => <span className="text-muted-foreground">{b.code}</span> },
        ]} />
      </Panel>
    </Page>
  );
}

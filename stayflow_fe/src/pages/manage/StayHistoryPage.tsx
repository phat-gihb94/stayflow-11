import { IconHistory, IconHome } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Dropdown, MonthInput } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useCatalog } from "@/features/catalog";
import { ExportButton } from "@/features/export-button";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { country, date, dateTime, today } from "@/lib/format";
import { idType } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { List, Room, StayRow } from "@/types";

export default function StayHistoryPage() {
  const f = useFilters();
  const { can } = useAuth();
  const { source } = useCatalog();
  const rooms = useApi<Room[]>(can("rooms:view") ? "/rooms" : null);
  const secret = can("guests:sensitive");
  const now = f.get("now"), room = f.get("room"), month = f.get("month"), who = f.get("who");
  const filter = { search: f.get("search"), room, who, now: now || undefined, month: month && !now ? `${month}-01` : "" };
  const query = useApi<List<StayRow>>("/stay-history", { ...f.list, ...filter });
  const small = (r: StayRow) => r.kind === "VISITOR" && "text-xs text-muted-foreground"; // người đến thăm nhỏ hơn, để nhìn ra ngay khách thuê
  return (
    <Page title="Lịch sử khách" guide="history" actions={secret && can("guests:declare") && <ExportButton url="/stay-history/export" params={filter} />}>
      <div className="flex flex-wrap items-center gap-3">
        <Chips label="Thời gian" value={now} onChange={(v) => f.set({ now: v, month: "" })} options={[{ value: "", label: "Mọi lúc", icon: IconHistory }, { value: "true", label: "Đang ở", icon: IconHome }]} />
        <Dropdown aria-label="Phòng" className="w-32" value={room} onChange={(v) => f.set({ room: v })} options={[{ value: "", label: "Mọi phòng" }, ...(rooms.data ?? []).map((r) => ({ value: r.room_number, label: r.room_number }))]} />
        {!now && <span className="flex items-center gap-1"><MonthInput aria-label="Tháng" className="w-40" value={month} max={today().slice(0, 7)} onChange={(v) => f.set({ month: v })} />{month && <Button variant="ghost" size="sm" onClick={() => f.set({ month: "" })}>Mọi tháng</Button>}</span>}
        {secret && <Dropdown aria-label="Loại người" className="w-54" value={who} onChange={(v) => f.set({ who: v })} options={[{ value: "", label: "Khách và người thăm" }, { value: "GUEST", label: "Khách thuê" }, { value: "VISITOR", label: "Người đến thăm" }]} />}
        <Search value={f.get("search")} onChange={f.search} placeholder={secret ? "Tên, phòng, mã đặt, số giấy tờ" : "Tên, phòng, mã đặt"} />
      </div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(r) => `${r.kind}${r.booking_id}-${r.guest_id}-${r.from_at}-${r.full_name}`} empty={now ? "Chưa có khách nào đang ở." : "Không có lượt ở nào khớp."} columns={[
        { head: "Phòng", cell: (r) => <b className={cn(small(r))}>{r.room_number}</b> },
        { head: "Họ và tên", cell: (r) => r.kind === "VISITOR" ? <span className={cn(small(r))}>{r.full_name}<span className="block">Đến thăm {r.host_name}</span></span> : <><Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/manage/guests/${r.guest_id}`}>{r.full_name}</Link><span className="block text-xs text-muted-foreground">{country(r.nationality)}</span></> },
        ...(secret ? [{ head: "Giấy tờ", cell: (r: StayRow) => <span className={cn(small(r))}>{r.id_number || "–"}<span className="block text-xs text-muted-foreground">{idType[r.id_type]}</span></span> }] : []),
        { head: "Từ lúc", cell: (r) => <span className={cn(small(r))}>{dateTime(r.from_at)}</span> },
        { head: "Đến lúc", cell: (r) => <span className={cn(small(r))}>{r.to_at ? dateTime(r.to_at) : r.kind === "VISITOR" ? "Đang trong nhà" : <><Badge tone="occupied">Đang ở</Badge><span className="block text-xs text-muted-foreground">Hẹn trả {date(r.check_out)}</span></>}</span> },
        { head: "Số đêm", right: true, cell: (r) => r.kind === "GUEST" && r.nights },
        { head: "Đặt phòng", cell: (r) => <span className={cn(small(r))}>{can("bookings:view") ? <Link className="text-primary underline-offset-4 hover:underline" to={`/manage/bookings/${r.booking_id}`}>{r.code}</Link> : r.code}{r.kind === "GUEST" && <span className="block text-xs text-muted-foreground">{source[r.source]}</span>}</span> },
      ]} /></Panel>
    </Page>
  );
}

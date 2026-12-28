import { Link, useNavigate } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, type Column, Loaded, Page, PagedTable, Panel, Status } from "@/components/page";
import { RangeFilter } from "@/components/range";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { ExportButton } from "@/features/export-button";
import { useCatalog } from "@/features/catalog";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, money, nightsBetween, today } from "@/lib/format";
import { bookingStatus, bookingType } from "@/lib/labels";
import type { BookingRow, List } from "@/types";

const ended = ["CHECKED_OUT", "CANCELLED", "NO_SHOW"];
const empty: Record<string, string> = {
  ARRIVING: "Hôm nay không còn ai chờ nhận phòng. Khách hẹn ngày khác nằm ở Sắp đến.", UPCOMING: "Chưa có ai đặt cho những ngày tới. Bấm Đặt phòng để tạo mới.",
  CHECKED_IN: "Chưa có khách nào đang ở.", ENDED: "Không có đặt phòng nào trong khoảng này.", ALL: "Chưa có đặt phòng nào. Bấm Đặt phòng để tạo mới.",
};

export default function BookingsPage() {
  const f = useFilters();
  const { get, set } = f;
  const { can } = useAuth();
  const { source } = useCatalog();
  const navigate = useNavigate();
  const waiting = useApi<List<BookingRow>>("/bookings", { status: "ARRIVING", limit: 10 });
  const arriving = waiting.data?.total ?? 0;
  // Chưa chọn tab thì mở tab đang có việc: còn người chờ nhận phòng thì mở Nhận phòng.
  const status = get("status") || (get("search") ? "ALL" : waiting.isPending ? "" : arriving ? "ARRIVING" : "CHECKED_IN");
  const tab = ended.includes(status) ? "ENDED" : status;
  const past = tab === "ENDED" || tab === "ALL";
  const filter = { status: status === "ALL" ? "" : status, search: get("search"), from: past ? get("from") : "", to: past ? get("to") : "" };
  const query = useApi<List<BookingRow>>(status ? "/bookings" : null, { ...f.list, ...filter });
  const day = today();
  const late = (b: BookingRow) => {
    const n = b.status === "CONFIRMED" ? nightsBetween(b.check_in, day) : b.status === "CHECKED_IN" ? nightsBetween(b.check_out, day) : 0;
    return n > 0 && <Badge tone="maintenance" className="ml-2">{b.status === "CONFIRMED" ? `Trễ ${n} ngày` : `Quá ${n} ngày`}</Badge>;
  };
  const next = (b: BookingRow): [label: string, act: string] | undefined =>
    b.status === "CONFIRMED" && b.check_in <= day && can("bookings:check-in-out") ? ["Nhận phòng", "check-in"]
      : b.status === "CONFIRMED" && b.check_in > day && can("bookings:update") ? ["Khách đến sớm", "early"]
        : b.status === "CHECKED_IN" && can("bookings:check-in-out") ? ["Trả phòng", "check-out"] : undefined;
  const columns: Column<BookingRow>[] = [
    { head: "Khách", cell: (b) => <span className="font-medium">{b.guest_name}{b.group_code && <Badge className="ml-2">Đoàn</Badge>}<span className="block text-xs font-normal text-muted-foreground">{b.code}, {b.people} khách</span></span> },
    { head: "Phòng", cell: (b) => <><b>{b.room_number}</b>{b.status === "CONFIRMED" && b.check_in <= day && b.clean_status === "DIRTY" && <Badge tone="dirty" className="ml-2">Chưa dọn</Badge>}</> },
    { head: "Thời gian", cell: (b) => <span className="tabular-nums">{date(b.check_in)} – {date(b.check_out)}{late(b)}<span className="block text-xs text-muted-foreground">{b.type === "SHORT_TERM" ? `${nightsBetween(b.check_in, b.check_out)} đêm` : bookingType[b.type]}, {source[b.source]}{b.external_id && ` ${b.external_id}`}</span></span> },
    ...(past ? [{ head: "Trạng thái", cell: (b: BookingRow) => <Status value={b.status} map={bookingStatus} /> }] : []),
    ...(can("invoices:view") ? [{ head: "Tổng tiền", right: true, cell: (b: BookingRow) => money(b.billed) }, { head: "Đã trả", right: true, cell: (b: BookingRow) => money(b.paid) }, { head: "Còn nợ", right: true, cell: (b: BookingRow) => (b.debt ? <span className="font-medium text-destructive">{money(b.debt)}</span> : "–") }] : []),
    { head: "", right: true, cell: (b) => { const act = next(b); return act && <Button size="sm" variant={tab === "ARRIVING" ? "default" : "outline"} asChild><Link to={`/manage/bookings/${b.id}?do=${act[1]}`} onClick={(e) => e.stopPropagation()}>{act[0]}</Link></Button>; } },
  ];
  return (
    <Page title="Đặt phòng" guide="bookings" actions={<><ExportButton url="/bookings/export" params={filter} />{can("bookings:create") && <Button asChild><Link to="/manage/bookings/new">Đặt phòng</Link></Button>}</>}>
      <div className="flex flex-wrap gap-3">
        <Chips label="Danh sách" value={tab} onChange={(v) => set({ status: v, search: "", from: "", to: "" })} options={[{ value: "ARRIVING", label: arriving ? `Nhận phòng (${arriving})` : "Nhận phòng" }, { value: "UPCOMING", label: "Sắp đến" }, { value: "CHECKED_IN", label: "Đang ở" }, { value: "ENDED", label: "Lịch sử" }, { value: "ALL", label: "Tất cả" }]} />
        <Search value={get("search")} onChange={(search) => set({ search, status: search ? "ALL" : "" })} placeholder="Tên khách, mã, số phòng" />
        {tab === "ENDED" && can("guests:view") && <Button variant="ghost" asChild><Link to="/manage/history">Xem theo từng khách</Link></Button>}
      </div>
      {past && <div className="flex flex-wrap items-center gap-3">
        {tab === "ENDED" && <Chips label="Kết quả" value={status} onChange={(v) => set({ status: v })} options={[{ value: "ENDED", label: "Mọi kết quả" }, ...ended.map((v) => ({ value: v, label: bookingStatus[v].label }))]} />}
        <RangeFilter all value={{ from: get("from"), to: get("to") }} onChange={(d) => set({ ...d })} />
      </div>}
      <Panel flush>{status ? <PagedTable query={query} filters={f} rowKey={(b) => b.id} onRow={(b) => navigate(`/manage/bookings/${b.id}`)} empty={empty[tab] ?? "Không có đặt phòng nào khớp."} columns={columns} /> : <Loaded query={waiting}>{() => null}</Loaded>}</Panel>
    </Page>
  );
}

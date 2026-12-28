import { IconCalendar, IconClock, IconList, IconPhone, IconUsers } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Empty, Loaded, Page, Pager, Status } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, dateTime, nightsBetween } from "@/lib/format";
import { langNames, type Lang } from "@/lib/i18n";
import { bookingType, requestStatus } from "@/lib/labels";
import { api } from "@/services/api";
import type { BookingRequest, List } from "@/types";

export default function RequestsPage() {
  const f = useFilters();
  const show = f.get("status") || "OPEN";
  const query = useApi<List<BookingRequest>>("/booking-requests", { ...f.list, status: show === "ALL" ? "" : show });
  const { can } = useAuth();
  const action = useAction("Đã cập nhật yêu cầu.");
  const mark = (r: BookingRequest, status: string) => action.mutate(() => api.post(`/booking-requests/${r.id}/status`, { status }));
  const live = (r: BookingRequest) => r.status === "NEW" || r.status === "CONTACTED";
  return (
    <Page title="Yêu cầu đặt phòng" guide="requests">
      <div className="flex flex-wrap gap-3"><Chips label="Lọc yêu cầu" value={show} onChange={(v) => f.set({ status: v })} options={[{ value: "OPEN", label: "Đang chờ", icon: IconClock }, { value: "ALL", label: "Tất cả", icon: IconList }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên khách, mã đặt phòng" /></div>
      <Loaded query={query}>{({ items: rows, total }) => {
        if (!rows.length) return <div className="rounded-xl border bg-card"><Empty>{f.get("search") ? "Không có yêu cầu nào khớp." : "Chưa có yêu cầu nào đang chờ. Khách gửi từ trang giới thiệu sẽ hiện ở đây."}</Empty></div>;
        return <><ul className="grid gap-4 lg:grid-cols-2">{rows.map((r) => (
          <li key={r.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-sm md:p-5">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-base font-semibold break-words">{r.full_name}</h2><p className="text-muted-foreground">Gửi lúc {dateTime(r.created_at)}</p></div><Status value={r.status} map={requestStatus} /></div>
            <p><IconCalendar aria-hidden className="mr-1.5 inline size-4 text-[var(--st-occupied)]" /><b>{date(r.check_in)} – {date(r.check_out)}</b>, {nightsBetween(r.check_in, r.check_out)} đêm, <IconUsers aria-hidden className="mx-1 inline size-4 text-[var(--st-violet)]" />{r.guests} người, {bookingType[r.type].toLowerCase()}{r.lang !== "vi" && r.lang in langNames && <>, xem trang bằng <b>{langNames[r.lang as Lang].language}</b></>}</p>
            <p><IconPhone aria-label="Liên hệ" className="mr-1.5 inline size-4 text-[var(--st-ready)]" />{r.contact_name && <>{r.contact_name}: </>}{r.contact ? <b className="break-all select-all">{r.contact}</b> : <span className="text-muted-foreground">bạn không có quyền xem</span>}</p>
            {r.note && <p className="rounded-md bg-muted p-3 break-words whitespace-pre-wrap">{r.note}</p>}
            {r.booking_id && <Link className="text-primary underline underline-offset-4" to={`/manage/bookings/${r.booking_id}`}>Mở đặt phòng {r.booking_code}</Link>}
            {can("bookings:create") && r.status !== "CONVERTED" && (
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                {live(r) && <Button size="sm" asChild><Link to={`/manage/bookings/new?request=${r.id}`}>Tạo đặt phòng</Link></Button>}
                {r.status === "NEW" && <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => mark(r, "CONTACTED")}>Đã liên hệ</Button>}
                {live(r) ? <Button size="sm" variant="ghost" disabled={action.isPending} onClick={() => mark(r, "REJECTED")}>Bỏ qua</Button> : <Button size="sm" variant="ghost" disabled={action.isPending} onClick={() => mark(r, "NEW")}>Mở lại</Button>}
              </div>
            )}
          </li>
        ))}</ul><div className="rounded-xl border bg-card [&>nav]:border-0"><Pager filters={f} total={total} /></div></>;
      }}</Loaded>
    </Page>
  );
}

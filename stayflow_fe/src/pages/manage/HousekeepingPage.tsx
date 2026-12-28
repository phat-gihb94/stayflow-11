import { IconCheck, IconHistory, IconPackage, IconPrinter } from "@tabler/icons-react";
import { Chips, Search } from "@/components/filters";
import { Badge, Empty, Loaded, Page, PagedTable, Panel } from "@/components/page";
import { clean } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { RoomTags } from "@/features/catalog";
import { StatusButtons } from "@/features/room-actions";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, dateTime, today } from "@/lib/format";
import { api } from "@/services/api";
import type { CleaningLog, List, LostItem, Room } from "@/types";

/** Phòng có khách đến hôm nay (hoặc hẹn từ trước mà chưa tới) xếp đầu, rồi tới phòng có khách đến sớm hơn. */
const byArrival = (a: Room, b: Room) => (a.next_arrival?.check_in ?? "9").localeCompare(b.next_arrival?.check_in ?? "9") || a.position - b.position || a.floor - b.floor;

export default function HousekeepingPage() {
  const rooms = useApi<Room[]>("/rooms");
  const lost = useFilters(), logs = useFilters("log_");
  const items = useApi<List<LostItem>>("/lost-items", { ...lost.list, status: lost.get("status") });
  const cleaned = useApi<List<CleaningLog>>("/cleaning-logs", { ...logs.list, limit: 10 });
  const { can } = useAuth();
  const open = useForm();
  const done = useAction("Phòng đã sẵn sàng.");
  const edit = can("rooms:clean");
  const add = () => open({
    title: "Ghi đồ thất lạc", description: "App tự nối với khách ở phòng đó gần nhất.", done: "Đã ghi đồ thất lạc.", initial: { room_id: rooms.data?.[0]?.id, found_date: today() }, submit: (v) => api.post("/lost-items", { ...clean(v), room_id: Number(v.room_id) }),
    fields: [{ name: "room_id", label: "Phòng", type: "select", options: (rooms.data ?? []).map((r) => ({ value: String(r.id), label: r.room_number })), half: true }, { name: "found_date", label: "Ngày nhặt được", type: "date", required: true, max: today(), half: true }, { name: "description", label: "Đồ gì, để ở đâu", type: "textarea", required: true, placeholder: "Sạc điện thoại trắng, cất ở tủ lễ tân" }],
  });
  const giveBack = (x: LostItem) => open({ title: "Đã trả đồ cho khách?", description: `${x.description}, phòng ${x.room_number}.`, action: "Đã trả", done: "Đã ghi nhận trả đồ.", initial: { note: "" }, fields: [{ name: "note", label: "Ghi chú", placeholder: "Khách tự tới lấy, hoặc gửi bưu điện" }], submit: (v) => api.post(`/lost-items/${x.id}/return`, v) });
  return (
    <Page title="Dọn phòng" guide="housekeeping" actions={<><Button variant="outline" asChild><a href="/print/cleaning" target="_blank" rel="noreferrer"><IconPrinter />In</a></Button>{edit && <Button disabled={!rooms.data?.length} onClick={add}>Ghi đồ thất lạc</Button>}</>}>
      <Loaded query={rooms}>{(all) => {
        const dirty = all.filter((r) => r.clean_status === "DIRTY").sort(byArrival);
        return <section aria-label="Phòng chờ dọn" className="space-y-3">
          <h2 className="font-semibold">{dirty.length ? `${dirty.length} phòng chờ dọn` : "Phòng chờ dọn"}</h2>
          {dirty.length === 0 ? <Panel><Empty><IconCheck className="mx-auto mb-2 text-[var(--st-ready)]" />Mọi phòng đều đã dọn.</Empty></Panel> : (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{dirty.map((r) => {
              const next = r.next_arrival;
              const now = next && next.check_in <= today();
              return (
                <li key={r.id} className={`flex flex-col gap-3 rounded-xl border bg-card p-4 ${now ? "border-[var(--st-dirty)]" : ""}`}>
                  <div className="flex items-start justify-between gap-3"><div><p className="text-2xl font-semibold">{r.room_number}</p><p className="text-sm text-muted-foreground">Tầng {r.floor}, {r.room_type}</p></div>{now && <Badge tone="dirty">{next.check_in === today() ? "Khách đến hôm nay" : "Khách đã tới hẹn"}</Badge>}</div>
                  <div className="space-y-1.5"><RoomTags room={r} />{r.status_note && <p className="text-sm">{r.status_note}</p>}</div>
                  <p className="text-sm">{next ? <>Khách kế tiếp: {next.guest_name && <><b>{next.guest_name}</b>, </>}{date(next.check_in)}</> : <span className="text-muted-foreground">Chưa có khách kế tiếp</span>}</p>
                  {r.notes && <p className="text-sm text-muted-foreground">{r.notes}</p>}
                  {edit && <div className="mt-auto flex flex-wrap gap-2 *:flex-1"><StatusButtons room={r} /></div>}
                  {edit && <Button className="h-12 w-full text-base" disabled={done.isPending} onClick={() => done.mutate(() => api.post(`/rooms/${r.id}/clean`))}><IconCheck />Đã dọn xong</Button>}
                </li>);
            })}</ul>)}
        </section>;
      }}</Loaded>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Panel icon={IconPackage} tone="dirty" title="Đồ khách để quên" flush>
          <div className="flex flex-wrap gap-3 px-4 pb-3 md:px-5"><Chips label="Tình trạng" value={lost.get("status")} onChange={(v) => lost.set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "KEPT", label: "Đang giữ" }, { value: "RETURNED", label: "Đã trả" }]} /><Search value={lost.get("search")} onChange={lost.search} placeholder={can("bookings:view") || can("guests:view") ? "Đồ vật, phòng, tên khách" : "Đồ vật, phòng"} /></div>
          <PagedTable query={items} filters={lost} rowKey={(x) => x.id} faded={(x) => Boolean(x.returned_at)} empty="Chưa ghi đồ thất lạc nào." columns={[
            { head: "Đồ vật", cell: (x) => <span className="font-medium">{x.description}</span> }, { head: "Phòng", cell: (x) => <b>{x.room_number}</b> }, { head: "Ngày nhặt được", cell: (x) => date(x.found_date) },
            { head: "Khách ở gần nhất", cell: (x) => !x.guest_name ? (x.booking_code ?? "–") : <>{x.guest_name}<span className="block text-xs text-muted-foreground">{x.booking_code}</span></> },
            { head: "Tình trạng", cell: (x) => x.returned_at ? <><Badge tone="ready">Đã trả {dateTime(x.returned_at)}</Badge>{x.return_note && <span className="mt-1 block text-xs text-muted-foreground">{x.return_note}</span>}</> : <Badge tone="dirty">Đang giữ</Badge> },
            ...(edit ? [{ head: "", right: true, cell: (x: LostItem) => !x.returned_at && <Button size="sm" variant="outline" onClick={() => giveBack(x)}>Đã trả</Button> }] : []),
          ]} /></Panel>
        <Panel icon={IconHistory} tone="ready" title="Đã dọn gần đây" flush>
          <div className="px-4 pb-3 md:px-5"><Search value={logs.get("search")} onChange={logs.search} placeholder="Phòng, người dọn" /></div>
          <PagedTable query={cleaned} filters={{ ...logs, limit: 10 }} rowKey={(l) => l.id} empty="Chưa có lần dọn nào được ghi." columns={[{ head: "Phòng", cell: (l) => <b>{l.room_number}</b> }, { head: "Người dọn", cell: (l) => l.user_name ?? "–" }, { head: "Lúc", right: true, cell: (l) => dateTime(l.cleaned_at) }]} /></Panel>
      </div>
    </Page>
  );
}

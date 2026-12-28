import { IconBrush, IconCalendarPlus, IconChevronRight, IconEye, IconKey, IconLock, IconLockOpen } from "@tabler/icons-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Building, StateLegend } from "@/components/building";
import { Facts, Loaded, Page, Panel } from "@/components/page";
import { Popup } from "@/components/popup";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { roomPrice, RoomTags, useCatalog } from "@/features/catalog";
import { StatusButtons, useRoomForms } from "@/features/room-actions";
import { useAction, useApi } from "@/features/useApi";
import { date, money, today } from "@/lib/format";
import { bookingType } from "@/lib/labels";
import { api } from "@/services/api";
import { useProperty } from "@/pages/public/site";
import type { Room } from "@/types";

export default function BuildingPage() {
  const query = useApi<Room[]>("/rooms");
  const [params, setParams] = useSearchParams();
  const { roomTag, legend } = useCatalog();
  const { data: property } = useProperty();
  const id = Number(params.get("room")) || undefined;
  const select = (n?: number) => setParams(n && n !== id ? { room: String(n) } : {}, { replace: true });
  return (
    <Page title="Sơ đồ tòa nhà" guide="building">
      <Loaded query={query}>{(rooms) => {
        const room = rooms.find((r) => r.id === id);
        return (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <Panel><StateLegend items={legend(rooms)} /><div className="mx-auto mt-4 max-w-3xl"><Building sign={property?.name} rooms={rooms.map((r) => ({ ...r, tag: roomTag(r), price: roomPrice(r) }))} selected={id} onSelect={select} today={today()} /></div></Panel>
            <div className="lg:sticky lg:top-5"><Overview rooms={rooms} onSelect={select} /></div>
            {room && <Popup open onClose={() => select()} title={<span className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xl">Phòng {room.room_number}<RoomTags room={room} /></span>}><RoomPanel key={room.id} room={room} /></Popup>}
          </div>
        );
      }}</Loaded>
    </Page>
  );
}

function Overview({ rooms, onSelect }: { rooms: Room[]; onSelect: (id: number) => void }) {
  const day = today();
  const { roomTag } = useCatalog();
  const list = rooms.filter((r) => r.stay?.overdue || (r.stay && r.stay.check_out <= day) || r.next_arrival?.check_in === day || r.state === "DIRTY" || r.state === "MAINTENANCE" || r.status);
  const why = (r: Room) => [r.stay?.overdue ? "khách ở quá ngày trả" : r.stay && r.stay.check_out <= day && "khách trả hôm nay", r.next_arrival?.check_in === day && `${r.next_arrival.guest_name || "khách mới"} đến hôm nay`, r.state === "MAINTENANCE" && r.block_reason, (r.state === "DIRTY" || r.status) && [(roomTag(r).extra ?? roomTag(r)).label, r.status_note].filter(Boolean).join(": ")].filter(Boolean).join(", ");
  return (
    <Panel title="Cần để ý hôm nay" flush>
      {list.length ? <ul className="divide-y border-t text-sm">{list.map((r) => <li key={r.id}><button onClick={() => onSelect(r.id)} className="flex w-full gap-4 px-5 py-3 text-left hover:bg-muted"><b className="w-12 shrink-0">{r.room_number}</b><span className="first-letter:uppercase">{why(r)}</span></button></li>)}</ul> : <p className="border-t px-5 py-6 text-sm text-muted-foreground">Mọi phòng đều ổn. Bấm vào một phòng trên sơ đồ để xem chi tiết.</p>}
    </Panel>
  );
}

function RoomPanel({ room: r }: { room: Room }) {
  const { can } = useAuth();
  const forms = useRoomForms();
  const clean = useAction("Phòng đã sẵn sàng đón khách.");
  const other = useAction();
  const [code, setCode] = useState<string | null>(null);
  return (
    <div className="space-y-5">
      <Link to={`/manage/rooms/${r.id}`} className="flex items-center gap-3 rounded-lg outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {r.cover && <img src={`/api/v1/room-photos/${r.cover}`} alt="" className="h-16 w-24 rounded-md object-cover" />}<span className="flex items-center gap-1 text-sm font-medium text-primary">Xem ảnh, thông số, tiện ích<IconChevronRight className="size-4" /></span>
      </Link>
      {r.status && r.status_note && <p className="text-sm">{r.status.name_vi}: {r.status_note}</p>}
      {r.stay && (
        <div className="rounded-lg bg-[var(--st-occupied-bg)] p-4">
          <p className="text-lg font-semibold">{r.stay.guest_name || "Đang có khách"}</p>
          <p className="mt-1 text-sm">{bookingType[r.stay.type]}, {date(r.stay.check_in)} – {date(r.stay.check_out)}</p>
          {r.stay.price > 0 && <p className="mt-1 text-sm">Đang trả {money(r.stay.price)} {r.stay.type === "LONG_TERM" ? "mỗi tháng" : "một đêm"}</p>}
          {r.stay.overdue && <p className="mt-1 text-sm font-medium text-destructive">Đã quá ngày trả phòng</p>}
          {r.stay.debt > 0 && <p className="mt-1 text-sm font-medium">Còn nợ {money(r.stay.debt)}</p>}
          {can("bookings:view") && <Button className="mt-3" asChild><Link to={`/manage/bookings/${r.stay.id}`}>Mở đặt phòng</Link></Button>}
        </div>
      )}
      {r.block_id && <div className="rounded-lg bg-[var(--st-maintenance-bg)] p-4 text-sm"><p className="font-semibold">{r.block_reason}</p><p className="mt-1">Mở lại ngày {date(r.block_end)}</p>{can("rooms:block") && <Button size="sm" variant="outline" className="mt-3" disabled={other.isPending} onClick={() => other.mutate(() => api.del(`/blocks/${r.block_id}`))}><IconLockOpen />Mở khóa ngay</Button>}</div>}
      {r.next_arrival && <p className="text-sm">{r.next_arrival.guest_name ? "Khách kế tiếp: " : "Khách kế tiếp"}{can("bookings:view") ? <Link className="font-medium text-primary underline underline-offset-4" to={`/manage/bookings/${r.next_arrival.id}`}>{r.next_arrival.guest_name}</Link> : r.next_arrival.guest_name}{r.next_arrival.guest_name ? ", " : " "}{r.next_arrival.check_in === today() ? "đến hôm nay" : `ngày ${date(r.next_arrival.check_in)}`}</p>}
      <Facts items={[["Loại phòng", `${r.room_type}, ${r.area_m2} m²`], ["Số khách tối đa", r.max_guests], ["Giá đêm nay", `${money(r.tonight.price)}${r.tonight.label ? ` (${r.tonight.label})` : ""}`], ["Giá ngày thường", money(r.daily_price)], ["Giá cuối tuần", money(r.weekend_price)], ["Giá theo tháng", money(r.monthly_price)], ["Dọn phòng", r.clean_status === "CLEAN" ? "Đã dọn" : "Chưa dọn"]]} />
      {r.notes && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{r.notes}</p>}
      <div className="flex flex-wrap gap-2">
        {can("bookings:create") && !r.stay && !r.block_id && <Button asChild><Link to={`/manage/bookings/new?room=${r.id}`}><IconCalendarPlus />Đặt phòng này</Link></Button>}
        {can("rooms:clean") && (r.clean_status === "DIRTY" ? <Button disabled={clean.isPending} onClick={() => clean.mutate(() => api.post(`/rooms/${r.id}/clean`))}><IconBrush />Đã dọn xong</Button> : <Button variant="outline" disabled={other.isPending} onClick={() => other.mutate(() => api.post(`/rooms/${r.id}/dirty`))}><IconBrush />Cần dọn</Button>)}
        <StatusButtons room={r} />
        {can("rooms:block") && !r.block_id && <Button variant="outline" onClick={() => forms.block(r)}><IconLock />Khóa để bảo trì</Button>}
        {can("rooms:door-code") && <><Button variant="outline" onClick={() => other.mutate(async () => setCode((await api.get<{ code: string }>(`/rooms/${r.id}/door-code`)).code || "chưa đặt"))}><IconEye />{code === null ? "Xem mã cửa" : `Mã cửa: ${code}`}</Button><Button variant="outline" onClick={() => forms.doorCode(r)}><IconKey />Đổi mã</Button></>}
      </div>
    </div>
  );
}

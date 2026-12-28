import { IconBed, IconBrush, IconCalendarEvent, IconDoor, IconPhoto, IconPlus, IconTool } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Page, PagedTable, Panel } from "@/components/page";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { RoomTags } from "@/features/catalog";
import { ExportButton } from "@/features/export-button";
import { PriceEvents, useEventForm } from "@/features/price-events";
import { useRoomForms } from "@/features/room-actions";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { money, today } from "@/lib/format";
import { api } from "@/services/api";
import type { List, Room } from "@/types";

export default function RoomsPage() {
  const f = useFilters();
  const tab = f.get("view");
  const query = useApi<List<Room>>("/rooms", { ...f.list, status: f.get("status") });
  const all = useApi<Room[]>("/rooms").data ?? [];
  const addEvent = useEventForm();
  const { can } = useAuth();
  const forms = useRoomForms();
  const open = useForm();
  const edit = can("rooms:update");
  const [ids, setIds] = useState<number[]>([]);
  const chosen = ids.length ? ids : all.map((r) => r.id);
  const rates = () => open({
    title: "Đặt giá cố định", description: `Mọi phòng cùng một giá, không theo % của giá thường. Áp dụng cho ${ids.length ? `${ids.length} phòng đã chọn` : "tất cả các phòng"}.`, done: "Đã lưu giá.", initial: { from: today(), to: today(), remove: false },
    fields: [{ name: "from", label: "Từ đêm", type: "date", required: true, half: true }, { name: "to", label: "Đến hết đêm", type: "date", required: true, half: true }, { name: "remove", label: "Bỏ giá riêng trong khoảng này", type: "checkbox", hint: "Trở lại giá ngày thường và cuối tuần." }, { name: "price", label: "Giá mỗi đêm", type: "money", required: true, half: true, show: (v) => !v.remove }, { name: "label", label: "Tên dịp", half: true, placeholder: "Tết Dương lịch", show: (v) => !v.remove }],
    submit: (v) => api.post("/rates", { ...v, room_ids: chosen }),
  });
  return (
    <Page title="Phòng và giá" guide="rooms" actions={<><ExportButton url="/rooms/export" />{edit && <><Button variant="outline" onClick={rates}>Đặt giá cố định</Button><Button variant={tab ? "default" : "outline"} disabled={!all.length} onClick={() => addEvent(undefined, ids)}><IconCalendarEvent />Thêm giá sự kiện</Button>{!tab && <Button onClick={() => forms.edit()}><IconPlus />Thêm phòng</Button>}</>}</>}>
      <div className="flex"><Chips label="Phần" value={tab} onChange={(v) => f.set({ view: v })} options={[{ value: "", label: `Phòng (${all.length})`, icon: IconDoor }, { value: "events", label: "Giá sự kiện", icon: IconCalendarEvent }]} /></div>
      {tab ? <PriceEvents /> : <>
      <div className="flex flex-wrap gap-3"><Chips label="Tình trạng" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "READY", label: "Trống", icon: IconDoor }, { value: "OCCUPIED", label: "Có khách", icon: IconBed }, { value: "DIRTY", label: "Chờ dọn", icon: IconBrush }, { value: "MAINTENANCE", label: "Đang khóa", icon: IconTool }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Số phòng, loại phòng, tầng 2" /></div>
      {edit && ids.length > 0 && <p className="text-sm">Đã chọn {ids.length} phòng. <button className="text-primary underline underline-offset-4" onClick={() => setIds([])}>Bỏ chọn</button></p>}
      <Panel flush><PagedTable query={query} filters={f} rowKey={(r) => r.id} empty="Chưa có phòng nào. Bấm Thêm phòng để bắt đầu." columns={[
        { head: "Phòng", cell: (r) => <span className="flex items-center gap-3">{edit && <Checkbox aria-label={`Chọn ${r.room_number}`} checked={ids.includes(r.id)} onCheckedChange={(c) => setIds(c ? [...ids, r.id] : ids.filter((x) => x !== r.id))} />}<Link to={`/manage/rooms/${r.id}`} className="flex items-center gap-3 rounded-md font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">{r.cover ? <img src={`/api/v1/room-photos/${r.cover}`} alt="" loading="lazy" className="h-11 w-16 rounded-md object-cover" /> : <span className="flex h-11 w-16 items-center justify-center rounded-md bg-muted text-muted-foreground"><IconPhoto className="size-5" /></span>}{r.room_number}</Link></span> },
        { head: "Loại", cell: (r) => `${r.room_type}, ${r.area_m2} m², ${r.max_guests} khách` }, { head: "Trạng thái", cell: (r) => <RoomTags room={r} className="max-md:justify-end" /> },
        { head: "Ngày thường", right: true, cell: (r) => money(r.daily_price) }, { head: "Cuối tuần", right: true, cell: (r) => money(r.weekend_price) }, { head: "Theo tháng", right: true, cell: (r) => money(r.monthly_price) },
        ...(edit ? [{ head: "", right: true, cell: (r: Room) => <Button size="sm" variant="outline" onClick={() => forms.edit(r)}>Sửa</Button> }] : []),
      ]} /></Panel></>}
    </Page>
  );
}

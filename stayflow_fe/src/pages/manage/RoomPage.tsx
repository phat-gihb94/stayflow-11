import {
  IconAlignLeft, IconArmchair, IconBellRinging, IconCalendarEvent, IconCalendarPlus, IconCash, IconCategory, IconDoor, IconExternalLink, IconListCheck, IconLogin2, IconLogout, IconPhoto, IconPhotoPlus, IconRuler2, IconStairsUp, IconUsers, type Icon,
} from "@tabler/icons-react";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Chips } from "@/components/filters";
import { Album } from "@/components/album";
import { Badge, DataTable, IconChip, Loaded, Page, Panel, Status } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { RoomTags, useCatalog } from "@/features/catalog";
import { EventChange, eventDays } from "@/features/price-events";
import { StatusButtons, useRoomForms } from "@/features/room-actions";
import { RoomAssetsForm, RoomAssetsPanel } from "@/features/room-assets";
import { RoomContentForm } from "@/features/room-content";
import { RoomMaintenancePanel, RoomServicesPanel, roomServices } from "@/features/room-panels";
import { PhotoManager, useSlides } from "@/features/room-photos";
import { useStandInSlides } from "@/features/site-photos";
import { useApi } from "@/features/useApi";
import { date, dateTime, money, nightsBetween } from "@/lib/format";
import { LookupIcon } from "@/lib/icons";
import { bookingStatus, bookingType, type Tone } from "@/lib/labels";
import type { ExtraService, List, PriceEvent, PublicInfo, RoomDetail } from "@/types";

export default function RoomPage() {
  const { id } = useParams();
  const query = useApi<RoomDetail>(`/rooms/${id}`);
  return query.data ? <Detail key={query.data.id} r={query.data} /> : <Page title="Chi tiết phòng" guide="room"><Loaded query={query}>{() => null}</Loaded></Page>;
}

function Detail({ r }: { r: RoomDetail }) {
  const { can } = useAuth();
  const forms = useRoomForms();
  const [params, setParams] = useSearchParams();
  const edit = can("rooms:update");
  const tab = edit ? (params.get("tab") ?? "") : "";
  const [opened, setOpened] = useState([tab]);
  const go = (t: string) => { setOpened((x) => (x.includes(t) ? x : [...x, t])); setParams(t ? { tab: t } : {}, { replace: true }); };
  return (
    <Page title={`Phòng ${r.room_number}`} guide="room" actions={<>
      {r.is_public && <Button variant="outline" asChild><a href={`/phong/${r.room_number.toLowerCase()}`} target="_blank" rel="noreferrer">Trang khách xem<IconExternalLink /></a></Button>}
      {edit && <Button variant="outline" onClick={() => forms.edit(r)}>Sửa giá, loại phòng</Button>}
      {can("bookings:create") && !r.stay && !r.block_id && <Button asChild><Link to={`/manage/bookings/new?room=${r.id}`}><IconCalendarPlus />Đặt phòng này</Link></Button>}</>}>
      {edit && <div className="flex"><Chips label="Phần của phòng" value={tab} onChange={go} options={[{ value: "", label: "Tổng quan", icon: IconDoor }, { value: "photos", label: `Ảnh (${r.photos.length})`, icon: IconPhoto }, { value: "assets", label: "Tài sản", icon: IconListCheck }, { value: "content", label: "Thông số, tiện ích, SEO", icon: IconArmchair }]} /></div>}
      {/* Giữ các phần đang sửa khi chuyển tab, để không mất chữ gõ dở. */}
      {tab === "" && <Overview r={r} onTab={edit ? go : undefined} />}
      {edit && opened.includes("photos") && <div hidden={tab !== "photos"}><PhotoManager room={r} /></div>}
      {edit && opened.includes("assets") && <div hidden={tab !== "assets"}><RoomAssetsForm room={r} /></div>}
      {edit && opened.includes("content") && <div hidden={tab !== "content"}><RoomContentForm room={r} canCatalog={can("settings:manage")} /></div>}
    </Page>
  );
}

function Gallery({ r, onAdd }: { r: RoomDetail; onAdd?: () => void }) {
  const own = useSlides(r);
  const samples = useStandInSlides(r.id, `Phòng ${r.room_number}`);
  const slides = own.length ? own : samples;
  return (
    <div className="space-y-3">
      <Album slides={slides} more={`Xem ${slides.length} ảnh`} />
      {!own.length && <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-[var(--st-dirty-bg)] px-4 py-3 text-sm"><IconPhoto aria-hidden className="size-5 text-[var(--st-dirty)]" /><span className="min-w-48 flex-1">Chưa có ảnh thật. Khách đang thấy ảnh minh họa này.</span>{onAdd && <Button size="sm" onClick={onAdd}><IconPhotoPlus />Tải ảnh phòng</Button>}</p>}
    </div>
  );
}

/** Những mục khách cần biết mà phòng này còn để trống, mỗi mục bấm là tới chỗ điền. */
function Missing({ r, services, rules, onTab }: { r: RoomDetail; services?: number; rules?: boolean; onTab: (tab: string) => void }) {
  const { can } = useAuth();
  const items = [
    !r.photos.length && { icon: IconPhotoPlus, text: "Ảnh phòng", go: () => onTab("photos") },
    !r.specs.length && { icon: IconRuler2, text: "Thông số", go: () => onTab("content") },
    !r.amenities.length && { icon: IconArmchair, text: "Tiện ích", go: () => onTab("content") },
    !r.description_vi && { icon: IconAlignLeft, text: "Mô tả", go: () => onTab("content") },
    services === 0 && can("inventory:manage") && { icon: IconBellRinging, text: "Dịch vụ đang bật", to: "/manage/services" },
    rules === false && can("settings:manage") && { icon: IconListCheck, text: "Nội quy", to: "/manage/site" },
  ].filter((x) => !!x);
  if (!items.length) return null;
  return <Panel icon={IconListCheck} tone="dirty" title={`Còn thiếu ${items.length} mục cho khách xem`}><div className="flex flex-wrap gap-2">{items.map((x) => "to" in x ? <Button key={x.text} variant="outline" asChild><Link to={x.to!}><x.icon />{x.text}</Link></Button> : <Button key={x.text} variant="outline" onClick={x.go}><x.icon />{x.text}</Button>)}</div></Panel>;
}

function Overview({ r, onTab }: { r: RoomDetail; onTab?: (tab: string) => void }) {
  const catalog = useCatalog();
  const { can } = useAuth();
  const navigate = useNavigate();
  const specs = catalog.of("SPEC").flatMap((s) => { const x = r.specs.find((y) => y.lookup_id === s.id); return x ? [{ ...s, value: x.value_vi }] : []; });
  const amenities = catalog.amenities.map(({ group, items }) => ({ group, items: items.filter((a) => r.amenities.includes(a.id)) })).filter((g) => g.items.length);
  const all = useApi<ExtraService[]>(can("bookings:view") ? "/services" : null).data;
  const services = all && roomServices(all, r.id);
  const { data: p } = useApi<PublicInfo>("/public/property");
  const rules = p?.site.house_rules_vi.split("\n").map((x) => x.trim()).filter(Boolean);
  const events = useApi<List<PriceEvent>>("/price-events", { status: "UPCOMING", page: 1, limit: 100 }).data?.items.filter((e) => e.room_ids.includes(r.id)) ?? [];
  const facts: { icon: Icon; tone: Tone; label: string; value: string }[] = [
    { icon: IconCategory, tone: "violet", label: "Loại phòng", value: r.room_type }, { icon: IconRuler2, tone: "teal", label: "Diện tích", value: `${r.area_m2} m²` },
    { icon: IconUsers, tone: "occupied", label: "Khách tối đa", value: `${r.max_guests} người` }, { icon: IconStairsUp, tone: "neutral", label: "Vị trí", value: `Tầng ${r.floor}` },
  ];
  const fill = onTab && <Button size="sm" variant="outline" onClick={() => onTab("content")}>Sửa</Button>;
  return (
    <>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Gallery r={r} onAdd={onTab && (() => onTab("photos"))} />
        <div className="grid min-w-0 gap-5">
          <Panel icon={IconDoor} tone="occupied" title="Tình trạng" action={<RoomTags room={r} />}>
            <div className="space-y-3 text-sm">
              {r.stay && <p>{r.stay.guest_name || "Đang có khách"}, {date(r.stay.check_in)} – {date(r.stay.check_out)}{r.stay.overdue && <span className="font-medium text-destructive">, đã quá ngày trả</span>}. {can("bookings:view") && <Link className="font-medium text-primary underline underline-offset-4" to={`/manage/bookings/${r.stay.id}`}>Mở đặt phòng</Link>}</p>}
              {r.block_id && <p>{r.block_reason}, mở lại ngày {date(r.block_end)}</p>}
              {r.status && <p>{r.status_note || r.status.name_vi}<span className="block text-xs text-muted-foreground">Đặt lúc {dateTime(r.status_at)}</span></p>}
              {!r.stay && !r.block_id && !r.status && <p className="text-muted-foreground">{r.clean_status === "CLEAN" ? "Sẵn sàng đón khách." : "Khách trước đã trả phòng, phòng chưa dọn."}</p>}
              <div className="flex flex-wrap gap-2"><StatusButtons room={r} /></div>
            </div>
          </Panel>
          <Panel icon={IconCash} tone="ready" title="Giá">
            <dl className="divide-y text-sm *:flex *:justify-between *:gap-4 *:py-2 *:first:pt-0 *:last:pb-0">
              {([["Ngày thường", `${money(r.daily_price)} / đêm`], ["Cuối tuần", `${money(r.weekend_price)} / đêm`], ["Theo tháng", `${money(r.monthly_price)} / tháng`]] as const).map(([k, x]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium tabular-nums">{x}</dd></div>)}
              {events.slice(0, 3).map((e) => <div key={`e${e.id}`}><dt className="min-w-0 text-muted-foreground">{e.name}<span className="block text-xs">{eventDays(e)}</span></dt><dd><EventChange e={e} /></dd></div>)}
              <div><dt className="text-muted-foreground">Trang giới thiệu</dt><dd>{r.is_public ? <Badge tone="ready">Đang hiện</Badge> : <Badge>Đang ẩn</Badge>}</dd></div>
            </dl>
            {events.length > 3 && <Link to="/manage/rooms?view=events" className="mt-3 block text-sm text-primary underline-offset-4 hover:underline">Xem cả {events.length} sự kiện</Link>}
            {r.notes && <p className="mt-4 border-t pt-3 text-sm whitespace-pre-wrap"><span className="text-muted-foreground">Ghi chú nội bộ: </span>{r.notes}</p>}
          </Panel>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">{facts.map((x) => <li key={x.label} className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4"><IconChip icon={x.icon} tone={x.tone} /><span className="min-w-0"><span className="block text-xs text-muted-foreground">{x.label}</span><b className="block truncate">{x.value}</b></span></li>)}</ul>
      {onTab && <Missing r={r} services={services?.length} rules={rules && rules.length > 0} onTab={onTab} />}
      {specs.length > 0 && <Panel icon={IconRuler2} tone="teal" title="Thông số" action={fill}>
        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{specs.map((s) => <div key={s.id} className="flex min-w-0 gap-3"><LookupIcon name={s.icon} className="mt-0.5 size-5 shrink-0 text-primary" /><div className="min-w-0"><dt className="text-muted-foreground">{s.name_vi}</dt><dd className="font-medium break-words">{s.value} {s.unit}</dd></div></div>)}</dl>
      </Panel>}
      {amenities.length > 0 && <Panel icon={IconArmchair} tone="violet" title="Tiện ích" action={fill}>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{amenities.map(({ group, items }) => <section key={group.id}><h3 className="mb-2 text-sm font-semibold">{group.name_vi}</h3><ul className="space-y-2 text-sm">{items.map((a) => <li key={a.id} className="flex items-center gap-3"><LookupIcon name={a.icon} className="size-5 shrink-0 text-muted-foreground" />{a.name_vi}</li>)}</ul></section>)}</div>
      </Panel>}
      <div className="grid gap-5 lg:grid-cols-2">
        {all && <RoomServicesPanel room={r.id} all={all} />}
        {p && <Panel icon={IconListCheck} tone="occupied" title="Giờ giấc và nội quy" action={can("settings:manage") && <Button size="sm" variant="outline" asChild><Link to="/manage/site">Sửa</Link></Button>}><p className="flex flex-wrap gap-2"><Badge tone="ready"><IconLogin2 className="size-3.5" />Nhận phòng từ {p.check_in_time}</Badge><Badge tone="dirty"><IconLogout className="size-3.5" />Trả phòng trước {p.check_out_time}</Badge></p>{rules?.length ? <ol className="mt-4 list-inside list-decimal space-y-2 text-sm">{rules.map((x) => <li key={x}>{x}</li>)}</ol> : <p className="mt-4 text-sm text-muted-foreground">Chưa viết nội quy.</p>}</Panel>}
      </div>
      <RoomAssetsPanel room={r.id} onEdit={onTab && (() => onTab("assets"))} />
      {(r.description_vi || r.description_en) && <Panel icon={IconAlignLeft} tone="teal" title="Mô tả cho khách" action={fill}><div className="grid gap-6 text-sm leading-relaxed lg:grid-cols-2">{r.description_vi && <p className="max-w-prose whitespace-pre-wrap">{r.description_vi}</p>}{r.description_en && <p lang="en" className="max-w-prose whitespace-pre-wrap text-muted-foreground">{r.description_en}</p>}</div></Panel>}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {can("bookings:view") && <Panel icon={IconCalendarEvent} tone="violet" title="Đang ở và sắp tới" flush><DataTable rows={r.bookings ?? []} rowKey={(b) => b.id} onRow={(b) => navigate(`/manage/bookings/${b.id}`)} empty="Chưa có ai đặt phòng này." columns={[
          { head: "Khách", cell: (b) => <span className="font-medium">{b.guest_name}</span> }, { head: "Thời gian", cell: (b) => <span className="tabular-nums">{date(b.check_in)} – {date(b.check_out)}</span> },
          { head: "Loại", cell: (b) => (b.type === "SHORT_TERM" ? `${nightsBetween(b.check_in, b.check_out)} đêm` : bookingType[b.type]) }, { head: "Trạng thái", cell: (b) => <Status value={b.status} map={bookingStatus} /> }]} /></Panel>}
        {can("maintenance:view") && <RoomMaintenancePanel r={r} />}
      </div>
    </>
  );
}

import { IconBellRinging, IconLock, IconPlus, IconTool } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Badge, Empty, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useMaintenanceForms } from "@/features/maintenance-forms";
import { useServiceForm } from "@/features/service-form";
import { date, money, today } from "@/lib/format";
import { LookupIcon } from "@/lib/icons";
import type { ExtraService, RoomDetail } from "@/types";

const applies = (s: ExtraService, room: number) => !s.room_ids.length || s.room_ids.includes(room);
export const roomServices = (all: ExtraService[], room: number) => all.filter((s) => s.is_active && applies(s, room));

function ServiceRow({ s, onEdit }: { s: ExtraService; onEdit?: () => void }) {
  const inside = <>
    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--st-teal-bg)] text-[var(--st-teal)]"><LookupIcon name={s.icon} className="size-5" /></span>
    <span className="min-w-0 flex-1"><span className="block font-medium">{s.name_vi}</span><span className="block text-xs text-muted-foreground">{s.is_public ? "Khách xem được" : "Khách không thấy"}{s.provider && `, ${s.provider} cung cấp`}</span></span>
    <span className="shrink-0 text-right"><b className="block font-semibold tabular-nums">{s.price ? money(s.price) : "Miễn phí"}</b>{s.price > 0 && <span className="block text-xs text-muted-foreground">mỗi {s.unit}</span>}</span>
  </>;
  const row = "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm";
  return onEdit ? <button type="button" onClick={onEdit} aria-label={`Sửa ${s.name_vi}`} className={`${row} outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50`}>{inside}</button> : <div className={row}>{inside}</div>;
}

/** Dịch vụ dùng được ở phòng này, chia theo cách tính tiền. Bấm vào một dịch vụ để sửa. */
export function RoomServicesPanel({ room, all }: { room: number; all: ExtraService[] }) {
  const edit = useAuth().can("inventory:manage");
  const open = useServiceForm();
  const on = roomServices(all, room);
  const off = all.filter((s) => !s.is_active && applies(s, room));
  const groups = [{ title: "Khách gọi khi cần", items: on.filter((s) => s.billing === "USE") }, { title: "Thu hằng tháng, khách ở dài hạn", items: on.filter((s) => s.billing === "MONTHLY") }].filter((g) => g.items.length);
  return (
    <Panel icon={IconBellRinging} tone="violet" title="Dịch vụ của phòng" action={edit && <Button size="sm" variant="outline" onClick={() => void open()}><IconPlus />Thêm</Button>}>
      {groups.length ? <div className="space-y-5">{groups.map((g) => <section key={g.title}><h3 className="mb-1 text-sm font-semibold">{g.title}</h3><ul className="-mx-2">{g.items.map((s) => <li key={s.id}><ServiceRow s={s} onEdit={edit ? () => void open(s) : undefined} /></li>)}</ul></section>)}</div>
        : <p className="text-sm text-muted-foreground">Chưa bật dịch vụ nào cho phòng này.</p>}
      {edit && off.length > 0 && <section className="mt-5 border-t pt-4"><h3 className="text-sm font-semibold">Chưa bật</h3><p className="mb-3 text-xs text-muted-foreground">Bấm vào rồi điền giá để dùng.</p><div className="flex flex-wrap gap-2">{off.map((s) => <Button key={s.id} size="sm" variant="outline" className="border-dashed" onClick={() => void open({ ...s, is_active: true })}><LookupIcon name={s.icon} className="size-4" />{s.name_vi}</Button>)}</div></section>}
    </Panel>
  );
}

/** Việc sửa chữa của phòng: đang khóa, đang chờ, đã xong kèm chi phí. Báo hỏng và hoàn thành ngay tại đây. */
export function RoomMaintenancePanel({ r }: { r: RoomDetail }) {
  const edit = useAuth().can("maintenance:manage");
  const forms = useMaintenanceForms();
  const list = r.maintenances ?? [];
  const day = today();
  const report = edit && <Button size="sm" variant="outline" onClick={() => void forms.report(r)}><IconPlus />Báo hỏng</Button>;
  return (
    <Panel icon={IconTool} tone="maintenance" title="Sửa chữa, bảo dưỡng" flush action={report}>
      {r.block_id && <p className="mx-4 mb-3 flex items-start gap-3 rounded-lg bg-[var(--st-maintenance-bg)] px-4 py-3 text-sm md:mx-5"><IconLock aria-hidden className="size-5 shrink-0 text-[var(--st-maintenance)]" /><span>Phòng đang khóa: {r.block_reason}. Mở lại ngày {date(r.block_end)}.</span></p>}
      {list.length ? <ul className="divide-y border-t text-sm">{list.map((m) => <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 md:px-5">
        <span className="min-w-40 flex-1 font-medium">{m.equipment}{(m.description || m.interval_days) && <span className="block text-xs font-normal text-muted-foreground">{[m.description, m.interval_days && `Lặp lại sau ${m.interval_days} ngày`].filter(Boolean).join(". ")}</span>}</span>
        {m.cost > 0 && <span className="tabular-nums">{money(m.cost)}</span>}
        {m.status === "DONE" ? <Badge tone="ready">Xong {date(m.performed_date)}</Badge> : <><Badge tone={m.due_date && m.due_date < day ? "maintenance" : "dirty"}>{m.due_date ? `${m.due_date < day ? "Quá hạn" : "Hẹn"} ${date(m.due_date)}` : "Đang chờ"}</Badge>{edit && <Button size="sm" variant="outline" onClick={() => forms.finish(m)}>Hoàn thành</Button>}</>}
      </li>)}</ul> : <Empty>Phòng {r.room_number} chưa có việc sửa chữa nào. Việc báo hỏng cho phòng này sẽ hiện ở đây.</Empty>}
      <p className="border-t px-4 py-3 text-sm md:px-5"><Link className="text-primary underline-offset-4 hover:underline" to="/manage/maintenance">Xem việc của mọi phòng</Link></p>
    </Panel>
  );
}

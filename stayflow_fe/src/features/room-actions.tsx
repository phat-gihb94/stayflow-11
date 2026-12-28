import { IconBrush, IconTags } from "@tabler/icons-react";
import { Tag } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { colorTone, useCatalog } from "@/features/catalog";
import { useAction } from "@/features/useApi";
import { addDays, today } from "@/lib/format";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import type { Lookup, Room } from "@/types";

export function useRoomForms() {
  const open = useForm();
  const { roomTypes, statuses } = useCatalog();
  return {
    block: (r: Room) => open({
      title: `Khóa phòng ${r.room_number} để bảo trì`, description: "Phòng bị khóa sẽ không đặt được trong khoảng ngày này.", action: "Khóa phòng", done: "Đã khóa phòng.",
      fields: [{ name: "from", label: "Từ ngày", type: "date", required: true, half: true }, { name: "to", label: "Mở lại ngày", type: "date", required: true, half: true, hint: "Ngày này đã nhận khách được." }, { name: "reason", label: "Lý do", required: true, placeholder: "Sửa ống nước, sơn lại, phun thuốc" }],
      initial: { from: today(), to: addDays(today(), 1) }, submit: (v) => api.post("/blocks", { ...v, room_id: r.id }),
    }),
    doorCode: (r: Room) => open({
      title: `Đổi mã cửa phòng ${r.room_number}`, description: "Nên đổi mã sau mỗi lần khách trả phòng.", done: "Đã lưu mã cửa.",
      fields: [{ name: "code", label: "Mã mới", required: true }], submit: (v) => api.put(`/rooms/${r.id}/door-code`, v),
    }),
    status: (r: Room) => open({
      title: `Đổi tình trạng phòng ${r.room_number}`, description: "Tình trạng này để nhân viên biết với nhau, không khóa đặt phòng.", action: "Đổi tình trạng", done: "Đã đổi tình trạng.",
      initial: { status_id: r.status?.id ?? null, note: r.status_note }, submit: (v) => api.post(`/rooms/${r.id}/status`, { status_id: v.status_id, note: v.status_id === null ? "" : v.note }),
      fields: [
        { name: "status_id", label: "Tình trạng", type: "custom", render: (v, set) => <StatusPicker value={v.status_id as number | null} items={statuses} onChange={(status_id) => set({ status_id })} /> },
        { name: "note", label: "Ghi chú", type: "textarea", placeholder: "Đang chờ thợ mang bóng đèn tới", show: (v) => v.status_id !== null },
      ],
    }),
    edit: (r?: Room) => open({
      title: r ? `Sửa phòng ${r.room_number}` : "Thêm phòng", done: "Đã lưu phòng.",
      fields: [
        ...(r ? [] : [{ name: "room_number", label: "Số phòng", required: true, placeholder: "P603" }, { name: "floor", label: "Tầng", type: "number" as const, whole: true, required: true, half: true }, { name: "position", label: "Vị trí trên tầng", type: "number" as const, whole: true, required: true, half: true, hint: "1 là phòng ngoài cùng bên trái." }]),
        { name: "room_type", label: "Loại phòng", type: "select", options: roomTypes(r?.room_type), required: true, hint: "Thêm loại mới ở Danh mục." }, { name: "area_m2", label: "Diện tích (m²)", type: "number", whole: true, required: true, half: true }, { name: "max_guests", label: "Số khách tối đa", type: "number", whole: true, required: true, half: true },
        { name: "daily_price", label: "Giá ngày thường", type: "money", required: true, half: true }, { name: "weekend_price", label: "Giá đêm cuối tuần", type: "money", required: true, half: true },
        { name: "monthly_price", label: "Giá theo tháng", type: "money", required: true }, { name: "notes", label: "Ghi chú nội bộ", type: "textarea" },
      ],
      initial: r ? { ...r } : { room_type: roomTypes()[0]?.value ?? "", area_m2: 25, max_guests: 2 }, submit: (v) => (r ? api.put(`/rooms/${r.id}`, v) : api.post("/rooms", v)),
    }),
  };
}

function StatusPicker({ value, items, onChange }: { value: number | null; items: Lookup[]; onChange: (id: number | null) => void }) {
  const row = (id: number | null, label: React.ReactNode, note?: string) => (
    <label key={id ?? 0} className={cn("flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-focus-visible:ring-inset", value === id ? "bg-accent" : "hover:bg-muted/60")}>
      <input type="radio" name="status" checked={value === id} onChange={() => onChange(id)} className="size-4 shrink-0 accent-[var(--primary)] outline-none" />
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">{label}{note && <span className="text-xs text-muted-foreground">{note}</span>}</span>
    </label>);
  return (
    <fieldset><legend className="mb-1.5 text-sm font-medium">Tình trạng</legend>
      <div className="divide-y overflow-hidden rounded-lg border">
        {row(null, "Không đặt, theo đặt phòng và dọn phòng")}
        {items.map((l) => row(l.id, <Tag label={l.name_vi} tone={colorTone[l.color]} />, [l.warn_check_in && "Hỏi lại khi nhận phòng", l.clear_on_clean && "Tự bỏ khi dọn xong"].filter(Boolean).join(". ")))}
      </div>
    </fieldset>
  );
}

/** Nút đổi tình trạng. Phòng chờ dọn thì có thêm nút một chạm nếu danh mục còn tình trạng đang dọn. */
export function StatusButtons({ room: r, className }: { room: Room; className?: string }) {
  const { can } = useAuth();
  const { cleaning } = useCatalog();
  const forms = useRoomForms();
  const start = useAction("Đã ghi nhận bắt đầu dọn.");
  if (!can("rooms:clean")) return null;
  return <>
    {r.clean_status === "DIRTY" && r.status?.id !== cleaning?.id && <Button variant="outline" className={className} disabled={start.isPending} onClick={() => (cleaning ? start.mutate(() => api.post(`/rooms/${r.id}/status`, { status_id: cleaning.id, note: "" })) : forms.status(r))}><IconBrush />Bắt đầu dọn</Button>}
    <Button variant="outline" className={className} onClick={() => forms.status(r)}><IconTags />Đổi tình trạng</Button>
  </>;
}

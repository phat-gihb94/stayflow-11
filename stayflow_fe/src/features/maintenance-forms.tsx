import { clean, type Field } from "@/components/fields";
import { useForm } from "@/contexts/FormContext";
import { today } from "@/lib/format";
import { sharedArea } from "@/lib/labels";
import { api } from "@/services/api";
import type { Maintenance, Room } from "@/types";

/** Form báo hỏng và hoàn thành, dùng ở màn Bảo trì và ở từng phòng. */
export function useMaintenanceForms() {
  const open = useForm();
  return {
    report: async (room?: Pick<Room, "id" | "room_number">) => {
      const rooms = room ? [] : await api.get<Room[]>("/rooms");
      const pick: Field[] = room ? [] : [{ name: "room_id", label: "Phòng", type: "select", options: [...rooms.map((r) => ({ value: String(r.id), label: r.room_number })), { value: "0", label: sharedArea }] }];
      open({ title: room ? `Báo hỏng, bảo dưỡng phòng ${room.room_number}` : "Báo hỏng, bảo dưỡng", done: "Đã ghi việc bảo trì.", initial: { room_id: room?.id ?? rooms[0]?.id }, submit: (v) => api.post("/maintenances", { ...clean(v), room_id: Number(v.room_id) || null }),
        fields: [...pick, { name: "equipment", label: "Thiết bị", required: true, placeholder: "Máy lạnh, vòi nước, đèn hành lang" }, { name: "description", label: "Mô tả", type: "textarea" }, { name: "due_date", label: "Cần xong trước ngày", type: "date", half: true }, { name: "interval_days", label: "Lặp lại sau (ngày)", type: "number", min: "1", half: true, hint: "Ví dụ 90 cho vệ sinh máy lạnh." }] });
    },
    finish: (m: Pick<Maintenance, "id" | "equipment" | "room_id">) => open({ title: `Hoàn thành: ${m.equipment}`, description: m.room_id ? "Chi phí được ghi vào sổ chi của phòng này." : "Chi phí được ghi vào sổ chi, không tính cho phòng nào.", action: "Hoàn thành", done: "Đã hoàn thành.", initial: { date: today() }, fields: [{ name: "date", label: "Ngày làm xong", type: "date", required: true, half: true }, { name: "cost", label: "Chi phí", type: "money", half: true }], submit: (v) => api.post(`/maintenances/${m.id}/finish`, clean(v)) }),
  };
}

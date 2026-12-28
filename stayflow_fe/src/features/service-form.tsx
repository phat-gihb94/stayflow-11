import { useQueryClient } from "@tanstack/react-query";
import type { Values } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { useForm } from "@/contexts/FormContext";
import { iconField } from "@/features/icon-field";
import { api, ApiError } from "@/services/api";
import type { ExtraService, Room } from "@/types";

const billing = { MONTHLY: "Phí hằng tháng, cộng vào mỗi phiếu tháng", USE: "Dùng lần nào tính lần đó" };

/** Mở form thêm hoặc sửa một dịch vụ. */
export function useServiceForm() {
  const open = useForm();
  const client = useQueryClient();
  return async (s?: ExtraService) => {
    const rooms = await client.fetchQuery({ queryKey: ["/rooms", undefined], queryFn: () => api.get<Room[]>("/rooms") });
    const monthly = (v: Values) => v.billing === "MONTHLY";
    open({
      title: s ? `Sửa ${s.name_vi}` : "Thêm dịch vụ", done: "Đã lưu dịch vụ.", initial: { billing: "USE", count_by: "ITEM", unit: "lần", room_ids: [], is_active: true, is_public: true, auto_add: false, ...s, ...(s && !s.price && { price: "", is_active: true }), scope: s?.room_ids.length ? "SOME" : "ALL" },
      submit: (v) => { const b = { name_vi: v.name_vi, name_en: v.name_en ?? "", unit: v.unit, price: v.price || 0, provider: v.provider ?? "", is_active: v.is_active, is_public: v.is_public, billing: v.billing, count_by: v.count_by, auto_add: v.auto_add, room_ids: v.scope === "SOME" ? v.room_ids : [], icon: v.icon ?? "" };
        if (v.scope === "SOME" && !v.room_ids.length) return Promise.reject(new ApiError("Hãy chọn ít nhất một phòng, hoặc chọn Mọi phòng.", "INVALID", 400));
        return s ? api.put(`/services/${s.id}`, b) : api.post("/services", b); },
      fields: [{ name: "name_vi", label: "Tên dịch vụ", required: true, half: true }, { name: "name_en", label: "Tên tiếng Anh", half: true },
        { name: "billing", label: "Cách tính tiền", type: "select", options: Object.entries(billing).map(([value, label]) => ({ value, label })) },
        { name: "price", label: "Giá", type: "money", required: true, half: true }, { name: "unit", label: "Tính theo", required: true, placeholder: "kg, lượt, xe", half: true },
        { name: "count_by", label: "Số lượng gợi ý", type: "select", options: [{ value: "ROOM", label: "Một lần cho cả phòng" }, { value: "PERSON", label: "Theo số người ở" }, { value: "ITEM", label: "Tự nhập, ví dụ số xe" }], show: monthly },
        { name: "auto_add", label: "Tự điền khi tạo đặt phòng theo tháng", type: "checkbox", show: monthly },
        { name: "scope", label: "Áp dụng cho", type: "select", options: [{ value: "ALL", label: "Mọi phòng" }, { value: "SOME", label: "Chỉ một số phòng" }] },
        { name: "room_ids", label: "Phòng", type: "custom", show: (v) => v.scope === "SOME", render: (v, set) => <fieldset><legend className="mb-2 text-sm font-medium">Phòng được dùng</legend><div className="flex flex-wrap gap-2">{rooms.map((r) => { const on = v.room_ids.includes(r.id); return <Button key={r.id} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => set({ room_ids: on ? v.room_ids.filter((x: number) => x !== r.id) : [...v.room_ids, r.id] })}>{r.room_number}</Button>; })}</div></fieldset> },
        iconField(false),
        { name: "provider", label: "Bên cung cấp", hint: "Thuê xe máy, tour: nên ghi bên có giấy phép và để họ tự giao xe, thu giấy tờ." }, { name: "is_active", label: "Đang dùng", type: "checkbox" }, { name: "is_public", label: "Hiện trên trang thông tin cho khách", type: "checkbox" }],
    });
  };
}

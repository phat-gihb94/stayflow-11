import { useQueryClient } from "@tanstack/react-query";
import type { Field, Values } from "@/components/fields";
import { Dropdown } from "@/components/pickers";
import { Label } from "@/components/ui/label";
import { useForm } from "@/contexts/FormContext";
import { uploadIdPhotos } from "@/features/id-photos";
import { ReadPhotos } from "@/features/read-photos";
import { idType, options } from "@/lib/labels";
import { api } from "@/services/api";
import type { KnownVisitor, List, StayRow } from "@/types";

/** Mở form ghi người đến thăm. Mở từ trang đặt phòng thì đã biết khách được thăm. */
export function useVisitorForm() {
  const open = useForm();
  const client = useQueryClient();
  const get = <T,>(url: string) => client.fetchQuery({ queryKey: [url, undefined], queryFn: () => api.get<T>(url) });
  return async (host?: { id: number; room: string; name: string }) => {
    const [known, staying] = await Promise.all([get<KnownVisitor[]>("/visitors/known"), host ? null : get<List<StayRow>>("/stay-history?now=true&who=GUEST&limit=100")]);
    const hosts = new Map((staying?.items ?? []).map((r) => [String(r.booking_id), `${r.room_number}, ${r.host_name}`]));
    const fields: Field[] = [
      ...(host ? [] : [{ name: "booking_id", label: "Đến thăm phòng", type: "select" as const, required: true, options: [...hosts].map(([value, label]) => ({ value, label })) }]),
      ...(known.length ? [{ name: "known", label: "", type: "custom" as const, render: (v: Values, set: (p: Values) => void) => <div><Label className="mb-1.5">Người từng đến</Label><Dropdown aria-label="Người từng đến" placeholder="Chọn để khỏi nhập lại" value={v.known ?? ""} options={known.map((k, i) => ({ value: String(i), label: `${k.full_name}, ${k.id_number}` }))} onChange={(i) => set({ known: i, ...known[Number(i)] })} /></div> }] : []),
      { name: "id_type", label: "Loại giấy tờ", type: "select", options: options(idType) },
      { name: "photos", label: "", type: "custom", render: (v, set) => <div className="space-y-3"><ReadPhotos values={v} set={set} only={["id_type", "full_name", "id_number"]} /></div> },
      { name: "full_name", label: "Họ và tên", required: true },
      { name: "id_number", label: "Số giấy tờ", required: true, half: true }, { name: "phone", label: "Số điện thoại", half: true },
      { name: "notes", label: "Ghi chú", placeholder: "Quan hệ với khách, biển số xe" },
    ];
    open({
      title: "Ghi người đến thăm", description: host ? `Đến thăm ${host.name}, phòng ${host.room}. Giờ vào là lúc bấm lưu.` : "Giờ vào là lúc bấm lưu. Chỉ chọn được phòng đang có khách.", action: "Ghi vào sổ", done: "Đã ghi người đến thăm.", initial: { id_type: "CCCD", booking_id: host ? String(host.id) : "" }, fields,
      submit: async (v) => {
        const id = await api.post<number>("/visitors", { booking_id: Number(v.booking_id), full_name: v.full_name, id_type: v.id_type, id_number: v.id_number, phone: v.phone ?? "", notes: v.notes ?? "" });
        await uploadIdPhotos(id, v, "/visitors");
      },
    });
  };
}

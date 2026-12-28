import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { Dropdown } from "@/components/pickers";
import { clean, type Field, type Values } from "@/components/fields";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useCatalog } from "@/features/catalog";
import { FeeRows, feesBody, servicesOf } from "@/features/fees";
import { guestBody, guestFields, newGuest } from "@/features/guest-form";
import { uploadIdPhotos } from "@/features/id-photos";
import { addDays, date, money, today } from "@/lib/format";
import { chargeType, depositType, method, options } from "@/lib/labels";
import { GuestPicker } from "@/pages/manage/NewBookingPage";
import { api } from "@/services/api";
import { MeterPhotoPair, uploadMeterPhotos } from "@/features/meter-photos";
import type { BookingDetail, ExtraService, Product, Room } from "@/types";

const meter = (note: string): Field[] => [
  { name: "electric", label: "Số điện", type: "number", required: true, half: true, hint: note }, { name: "water", label: "Số nước", type: "number", required: true, half: true },
];
const payMethods = options(method, "DEPOSIT");

/** Đổi mã cửa sau khi nhận hoặc trả phòng. Lỗi ở đây không được làm hỏng bước chính đã xong, nên chỉ báo để làm lại. */
export async function setDoorCode(roomId: number, code: unknown) {
  const value = String(code ?? "").trim();
  if (!value) return;
  await api.put(`/rooms/${roomId}/door-code`, { code: value }).catch((e: Error) => toast.error(`Chưa lưu được mã cửa: ${e.message} Hãy đổi lại ở Sơ đồ tòa nhà.`, { duration: 15_000 }));
}

export function useBookingForms(b: BookingDetail) {
  const { source } = useCatalog();
  const open = useForm();
  const client = useQueryClient();
  const { can } = useAuth();
  const navigate = useNavigate();
  const url = `/bookings/${b.id}`;
  const long = b.type === "LONG_TERM";
  const last = b.readings.at(-1);
  const held = b.money?.deposit_held ?? 0;
  const checkIn = () => open({
      title: "Nhận phòng", description: long ? "Ghi số điện nước đang hiện trên đồng hồ. Phiếu tiền tháng đầu được lập ngay." : `Xác nhận ${b.guest_name} đã nhận phòng ${b.room_number}. Nhớ kiểm tra giấy tờ của tất cả khách.`, action: "Nhận phòng", done: "Đã nhận phòng. Nhớ khai báo lưu trú cho khách.",
      initial: { deposit: Math.max(b.deposit_required - held, 0) || "", deposit_method: "TRANSFER" },
      fields: [...(long ? [...meter("Đọc trên đồng hồ của phòng"), { name: "deposit", label: "Tiền cọc nhận hôm nay", type: "money", half: true, hint: held ? `Đã nhận trước ${money(held)}` : undefined }, { name: "deposit_method", label: "Cách trả", type: "select", options: options(method, "DEPOSIT", "OTA"), half: true }, ...(can("invoices:create") ? [{ name: "photos", label: "Ảnh đồng hồ", type: "custom", render: (v: Values, set: (patch: Values) => void) => <MeterPhotoPair value={v.photos} onChange={(photos) => set({ photos })} /> }] : [])] as Field[] : []), ...(can("rooms:door-code") ? [{ name: "door_code", label: "Mã cửa mới", hint: "Đặt mã riêng cho khách này. Để trống nếu giữ mã cũ." }] : [])],
      submit: async (v, confirm) => { const r = await api.post(`${url}/check-in`, { confirm, ...(long && { electric: v.electric, water: v.water, ...(v.deposit && { deposit: { amount: v.deposit, method: v.deposit_method } }) }) }); if (Object.values(v.photos ?? {}).some(Boolean)) { const now = await api.get<BookingDetail>(url).catch(() => null); await uploadMeterPhotos(now?.readings.filter((x) => x.kind === "MOVE_IN").at(-1)?.id, v.photos, `Phòng ${b.room_number}`); } await setDoorCode(b.room_id, v.door_code); return r; },
    });
  return {
    checkIn,
    charge: async () => {
      const get = <T,>(url: string) => client.fetchQuery({ queryKey: [url, undefined], queryFn: () => api.get<T[]>(url) }).catch((): T[] => []);
      const services = servicesOf(await get<ExtraService>("/services"), "USE", b.room_id);
      // Đồ uống, đồ ăn bán từ kho: chọn ở đây thì vừa tính tiền vừa trừ kho.
      const goods = can("inventory:manage") ? (await get<Product>("/products")).filter((p) => p.is_active && p.sale_price > 0 && p.stock > 0) : [];
      const choices = [...services.map((s) => ({ value: `s${s.id}`, label: `${s.name_vi}, ${money(s.price)} / ${s.unit}`, set: { type: "SERVICE", description: `${s.name_vi} (${s.unit})`, unit_price: s.price } })), ...goods.map((p) => ({ value: `p${p.id}`, label: `${p.name}, ${money(p.sale_price)} / ${p.unit}, còn ${p.stock}`, set: { type: "EXTRA", description: p.name, unit_price: p.sale_price } }))];
      const own = (v: Values) => !String(v.pick ?? "").startsWith("p");
      open({
        title: "Thêm khoản", description: long ? "Khoản này nằm chờ và vào phiếu kế tiếp." : "Khoản này cộng ngay vào hóa đơn.", done: "Đã thêm khoản.", initial: { type: "EXTRA", quantity: 1, pick: "" },
        fields: [...(choices.length ? [{ name: "pick", label: "Dịch vụ và hàng trong kho", type: "custom" as const, render: (v: Values, set: (p: Values) => void) => <div className="space-y-2"><span className="text-sm font-medium">Dịch vụ và hàng trong kho</span><Dropdown aria-label="Dịch vụ và hàng trong kho" value={v.pick ?? ""} onChange={(id) => set({ pick: id, ...choices.find((c) => c.value === id)?.set })} options={[{ value: "", label: "Tự nhập" }, ...choices]} /></div> }] : []),
          { name: "type", label: "Loại", type: "select", options: options(chargeType), show: own }, { name: "description", label: "Nội dung", required: true, placeholder: "Vỡ ly, mất chìa khóa", show: own }, { name: "quantity", label: "Số lượng", type: "number", whole: true, min: "1", required: true, half: true }, { name: "unit_price", label: "Đơn giá", type: "money", required: true, half: true, show: own }],
        submit: (v) => (own(v) ? api.post(`${url}/charges`, { type: v.type, description: v.description, quantity: v.quantity, unit_price: v.unit_price }) : api.post(`/products/${String(v.pick).slice(1)}/stock`, { type: "SALE", quantity: v.quantity, booking_id: b.id })),
      });
    },
    /** Khách tới trước ngày hẹn: dời ngày nhận về hôm nay rồi mở luôn phiếu nhận phòng. */
    early: () => open({
      title: "Khách đến sớm", description: `Đang hẹn nhận ngày ${date(b.check_in)}. Ngày nhận chuyển thành hôm nay, ${long ? "tiền tháng đầu tính lại theo ngày mới" : "các đêm thêm vào tính theo giá niêm yết"}. Giữ nguyên ngày trả nếu khách ở lâu hơn.`, action: "Chuyển sang hôm nay", done: "Đã đổi ngày nhận thành hôm nay.",
      initial: { check_out: b.check_out }, fields: [{ name: "check_out", label: "Ngày trả", type: "date", required: true, min: addDays(today(), 1) }],
      submit: (v, confirm) => api.post(`${url}/dates`, { ...v, check_in: today(), confirm }), onDone: () => { if (can("bookings:check-in-out")) checkIn(); },
    }),
    externalId: () => open({
      title: `Mã trên ${source[b.source]}`, description: b.group_code ? "Cả đoàn dùng chung mã này." : undefined, done: "Đã lưu mã.", initial: { external_id: b.external_id },
      fields: [{ name: "external_id", label: "Mã đặt phòng trên kênh" }], submit: (v) => api.put(`${url}/external-id`, { external_id: v.external_id, version: b.version }),
    }),
    dates: () => b.status === "CONFIRMED" ? open({
      title: "Đổi ngày nhận, ngày trả", description: "Đêm nào giữ lại thì giữ giá cũ, đêm thêm vào tính theo giá niêm yết.", done: "Đã đổi ngày.", initial: { check_in: b.check_in, check_out: b.check_out },
      fields: [{ name: "check_in", label: "Ngày nhận", type: "date", required: true, half: true }, { name: "check_out", label: "Ngày trả", type: "date", required: true, half: true }, { name: "notes", label: "Ghi chú" }], submit: (v, confirm) => api.post(`${url}/dates`, { ...v, confirm }),
    }) : open({
      title: "Đổi ngày trả phòng", description: `Đang hẹn trả ${date(b.check_out)}. Chọn ngày sau để gia hạn, ngày trước để trả sớm.`, done: "Đã đổi ngày trả.",
      initial: { check_out: addDays(b.check_out, 1) }, fields: [{ name: "check_out", label: "Ngày trả mới", type: "date", required: true, min: addDays(b.check_in, 1) }, { name: "notes", label: "Ghi chú" }], submit: (v, confirm) => api.post(`${url}/dates`, { ...v, confirm }),
    }),
    move: async () => {
      const rooms = await api.get<Room[]>("/rooms");
      const meters = long && b.status === "CHECKED_IN";
      open({
        title: "Chuyển phòng", description: `Đang ở phòng ${b.room_number}. Giá giữ nguyên như đã thỏa thuận.`, action: "Chuyển phòng", done: "Đã chuyển phòng.", initial: { room_id: "" },
        fields: [{ name: "room_id", label: "Sang phòng", type: "select", required: true, options: [{ value: "", label: "Chọn phòng" }, ...rooms.filter((r) => r.id !== b.room_id).map((r) => ({ value: String(r.id), label: `${r.room_number}${r.stay ? " (đang có khách)" : ""}` }))] },
          ...(meters ? ([{ name: "old_electric", label: "Phòng cũ: số điện cuối", type: "number", required: true, half: true }, { name: "old_water", label: "Phòng cũ: số nước cuối", type: "number", required: true, half: true }, { name: "new_electric", label: "Phòng mới: số điện đầu", type: "number", required: true, half: true }, { name: "new_water", label: "Phòng mới: số nước đầu", type: "number", required: true, half: true }] as Field[]) : []),
          { name: "notes", label: "Lý do" }],
        submit: (v) => api.post(`${url}/move`, { ...clean(v), room_id: Number(v.room_id) }),
      });
    },
    meter: () => open({
      title: "Thay đồng hồ điện nước", description: "Ghi số cuối của đồng hồ cũ và số đầu của đồng hồ mới. Cái nào không thay thì nhập hai số giống nhau.", done: "Đã ghi thay đồng hồ.", initial: { old_electric: last?.electric, old_water: last?.water },
      fields: [{ name: "old_electric", label: "Điện, đồng hồ cũ", type: "number", required: true, half: true }, { name: "new_electric", label: "Điện, đồng hồ mới", type: "number", required: true, half: true }, { name: "old_water", label: "Nước, đồng hồ cũ", type: "number", required: true, half: true }, { name: "new_water", label: "Nước, đồng hồ mới", type: "number", required: true, half: true }],
      submit: (v) => api.post(`${url}/meter`, v),
    }),
    fees: () => open({
      title: "Phí hằng tháng", description: "Tự cộng vào mỗi phiếu tháng của khách này, bắt đầu từ phiếu lập kế tiếp.", done: "Đã lưu phí.", initial: { fees: b.fees.map(({ name, amount, quantity }) => ({ name, amount, quantity })) },
      fields: [{ name: "fees", label: "Phí hằng tháng", type: "custom", render: (v, set) => <FeeRows value={v.fees} onChange={(fees) => set({ fees })} room={b.room_id} people={b.guests.length || 1} /> }],
      submit: (v) => api.put(`${url}/fees`, { fees: feesBody(v.fees) }),
    }),
    deposit: () => open({
      title: "Ghi tiền cọc", description: `Đang giữ ${money(held)}, cần ${money(b.deposit_required)}.`, done: "Đã ghi tiền cọc.", initial: { type: "RECEIVED", method: "TRANSFER", date: today(), amount: Math.max(b.deposit_required - held, 0) || "" },
      fields: [{ name: "type", label: "Loại", type: "select", options: options(depositType, "APPLIED") }, { name: "amount", label: "Số tiền", type: "money", required: true, half: true }, { name: "method", label: "Cách trả", type: "select", options: options(method, "DEPOSIT", "OTA"), half: true }, { name: "date", label: "Ngày", type: "date", required: true, max: today() }, { name: "notes", label: "Ghi chú" }],
      submit: (v) => api.post(`${url}/deposits`, v),
    }),
    depositSlip: () => {
      const left = Math.max(b.deposit_required - held, 0);
      open({
        title: "Phiếu chuyển tiền cọc", description: `Còn thiếu ${money(left)}. Phiếu có mã QR đúng số tiền để khách quét. Tiền về rồi bạn mới bấm Ghi tiền cọc.`, action: "Mở phiếu", initial: { amount: left },
        fields: [{ name: "amount", label: "Khách chuyển lần này", type: "money", required: true, hint: `Tối đa ${money(left)}.` }],
        submit: async (v) => { await api.get("/papers/deposit", { id: b.id, amount: v.amount }); window.open(`/print/deposit-slip/${b.id}?amount=${v.amount}`, "_blank"); },
      });
    },
    guest: () => open({
      title: "Thêm khách ở cùng", done: "Đã thêm khách.", initial: { ...newGuest, mode: "new" },
      fields: [{ name: "mode", label: "Khách", type: "select", options: [{ value: "new", label: "Khách mới" }, { value: "old", label: "Khách đã có hồ sơ" }] },
        { name: "guest", label: "", type: "custom", show: (v) => v.mode === "old", render: (v, set) => <GuestPicker picked={v.picked ?? null} onPick={(g) => set({ picked: g })} /> },
        ...guestFields.map((f): Field => ({ ...f, show: (v: Values) => v.mode === "new" && (!f.show || f.show(v)) }))],
      submit: async ({ mode, picked, ...v }) => {
        if (mode === "old" && !picked) return Promise.reject(Object.assign(new Error("Hãy chọn khách."), { fields: { guest: "Hãy chọn khách." } }));
        const id = await api.post<number>(`${url}/guests`, mode === "old" ? { guest_id: picked.id } : { guest: guestBody(v) });
        if (mode === "new") await uploadIdPhotos(id, v);
      },
    }),
    thanks: () => open({
      title: "Gửi thư cảm ơn?", description: b.thanked_at ? "Khách đã nhận thư này rồi. Gửi nữa thì khách nhận thêm một thư giống vậy." : `${b.guest_name} nhận thư cảm ơn kèm link đánh giá, viết bằng tiếng của khách.`,
      action: "Gửi thư", done: "Đã gửi thư cảm ơn.", submit: () => api.post(`${url}/thanks`),
    }),
    cancel: () => {
      const paid = (b.money?.invoices.filter((i) => i.status !== "VOID").reduce((a, i) => a + i.paid, 0) ?? 0) + held;
      open({
        title: "Hủy đặt phòng", description: paid ? `Khách đã trả ${money(paid)}. Phần không hoàn lại được giữ và tính vào doanh thu.` : "Phòng sẽ trống trở lại trong khoảng ngày này.", action: "Hủy đặt phòng", danger: true, done: "Đã hủy đặt phòng.", initial: { refund: "", method: "TRANSFER", no_show: false },
        fields: [{ name: "reason", label: "Lý do", required: true }, ...(paid ? ([{ name: "refund", label: "Hoàn lại cho khách", type: "money", half: true }, { name: "method", label: "Cách hoàn", type: "select", options: payMethods, half: true }] as Field[]) : []), { name: "no_show", label: "Khách không tới", type: "checkbox" }],
        submit: (v) => api.post(`${url}/cancel`, clean(v)), onDone: () => navigate("/manage/bookings"),
      });
    },
  };
}

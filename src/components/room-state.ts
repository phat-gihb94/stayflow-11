import type { RoomState } from "@/server/overview";

/** Màu dùng chung cho hai ngôi nhà ở Tổng quan và Phòng và giá. */
export const ROOM_STATE: Record<RoomState, { label: string; card: string; dot: string }> = {
  READY: { label: "Trống, sạch", card: "border-emerald-300 bg-emerald-50", dot: "bg-emerald-600" },
  OCCUPIED: { label: "Đang ở", card: "border-sky-300 bg-sky-50", dot: "bg-sky-600" },
  DIRTY: { label: "Chờ dọn", card: "border-amber-300 bg-amber-50", dot: "bg-amber-500" },
  MAINTENANCE: { label: "Đang khóa", card: "border-red-300 bg-red-50", dot: "bg-red-600" },
};

/** Phòng trống nhưng đã có khách đặt trước, chỉ dùng ở Tổng quan. */
export const RESERVED = { label: "Đã đặt trước", card: "border-violet-400 bg-violet-100", dot: "bg-violet-700" };

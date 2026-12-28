import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Tag } from "@/components/page";
import { priceText } from "@/lib/format";
import type { Labels, Tone } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { api } from "@/services/api";
import type { Lookup, LookupKind, Room } from "@/types";

export const colorTone: Record<Lookup["color"], Tone> = { "": "neutral", green: "ready", blue: "occupied", amber: "dirty", red: "maintenance", violet: "violet", teal: "teal", gray: "neutral" };
const stateTone: Record<Room["state"], Tone> = { READY: "ready", OCCUPIED: "occupied", DIRTY: "dirty", MAINTENANCE: "maintenance" };

export interface RoomTag { label: string; tone: Tone; note?: string; extra?: { label: string; tone: Tone } }
type Stated = Pick<Room, "state" | "status" | "status_note"> & Partial<Pick<Room, "reserved">>;

/** Giá hiện cạnh phòng: khách đang ở thì là giá khách đang trả, phòng trống thì là giá đêm nay. */
export function roomPrice(r: Pick<Room, "stay" | "tonight">) {
  const price = r.stay ? r.stay.price : r.tonight.price;
  return price ? { text: priceText(price), unit: r.stay?.type === "LONG_TERM" ? "/tháng" : "/đêm" } : undefined;
}

function build(all: Lookup[]) {
  const of = (kind: LookupKind) => all.filter((l) => l.kind === kind);
  const names = (kind: LookupKind): Record<string, string> => Object.fromEntries(of(kind).map((l) => [l.code, l.name_vi]));
  const on = (kind: LookupKind) => of(kind).filter((l) => l.is_active);
  // Mục đã tắt không chọn mới được, nhưng dòng cũ đang dùng nó thì vẫn phải thấy.
  const choices = (kind: LookupKind, value: "code" | "name_vi", current?: string) => of(kind).filter((l) => l.is_active || l[value] === current).map((l) => ({ value: l[value], label: l.name_vi }));
  const tag = (l: Lookup) => ({ label: l.name_vi, tone: colorTone[l.color] });
  const statuses = of("ROOM_STATUS");
  const states: Labels = Object.fromEntries(statuses.map((l) => [l.code, tag(l)]));

  const roomTag = (r: Stated): RoomTag => {
    if (r.reserved) {
      const rest = roomTag({ ...r, reserved: false });
      return { ...(states.RESERVED ?? { label: "Đã đặt trước", tone: "violet" }), note: rest.note, extra: r.status || r.state === "DIRTY" ? { label: rest.label, tone: rest.tone } : undefined };
    }
    const base = states[r.state] ?? { label: "", tone: stateTone[r.state] };
    if (!r.status) return base;
    const note = r.status_note || undefined;
    return r.state === "READY" || r.state === "DIRTY" ? { ...tag(r.status), note } : { ...base, note, extra: tag(r.status) };
  };
  return {
    all, of,
    source: names("SOURCE"), expense: names("EXPENSE"), states,
    sources: (current?: string) => choices("SOURCE", "code", current), expenses: (current?: string) => choices("EXPENSE", "code", current),
    purposes: (current?: string) => choices("PURPOSE", "name_vi", current), roomTypes: (current?: string) => choices("ROOM_TYPE", "name_vi", current),
    /** Các tình trạng nhân viên đặt tay được. Tình trạng hệ thống tự suy ra nên không nằm ở đây. */
    statuses: statuses.filter((l) => !l.is_system && l.is_active), cleaning: statuses.find((l) => l.code === "CLEANING" && l.is_active),
    specs: on("SPEC"), photoTags: on("PHOTO_TAG"),
    amenities: of("AMENITY_GROUP").map((group) => ({ group, items: of("AMENITY").filter((a) => a.parent_id === group.id) })),
    roomTag,
    /** Chú giải kèm số phòng: luôn có các tình trạng chính, tình trạng đặt tay chỉ hiện khi có phòng. Phòng mang hai nhãn thì đếm ở cả hai. */
    legend: (rooms: Stated[]) => {
      const count = (label: string) => rooms.map(roomTag).filter((t) => t.label === label || t.extra?.label === label).length;
      return statuses.filter((l) => l.is_system || count(l.name_vi) > 0).map((l) => ({ ...tag(l), count: count(l.name_vi) }));
    },
  };
}

/** Danh mục trong database: tình trạng phòng, tiện ích, thông số, kênh đặt, loại chi... Cần đăng nhập. */
export function useCatalog() {
  const { data } = useQuery({ queryKey: ["/lookups", undefined], queryFn: () => api.get<Lookup[]>("/lookups"), staleTime: 10 * 60_000 });
  return useMemo(() => build(data ?? []), [data]);
}

/** Nhãn tình trạng của một phòng. Phòng có khách hoặc đang khóa mà còn được đặt tình trạng tay thì có hai nhãn. */
export function RoomTags({ room, className }: { room: Stated; className?: string }) {
  const { roomTag } = useCatalog();
  const t = roomTag(room);
  return <span className={cn("inline-flex max-w-full flex-wrap items-center gap-1.5", className)}><Tag label={t.label} tone={t.tone} />{t.extra && <Tag {...t.extra} />}</span>;
}

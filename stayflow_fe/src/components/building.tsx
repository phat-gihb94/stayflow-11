import { IconTool } from "@tabler/icons-react";
import type { ReactNode } from "react";
import day from "@/assets/building/day.webp";
import dayLit from "@/assets/building/day-lit.webp";
import night from "@/assets/building/night.webp";
import nightLit from "@/assets/building/night-lit.webp";
import { shortDate } from "@/lib/format";
import type { Tone } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { Room } from "@/types";

type MapRoom = Pick<Room, "id" | "room_number" | "floor" | "position" | "state"> & Partial<Pick<Room, "stay" | "next_arrival" | "reserved">> & { tag?: { label: string; tone: Tone }; price?: { text: string; unit: string } };

/*
 * Bốn ảnh cùng một tòa nhà, khớp nhau từng điểm ảnh: ngày, ngày có đèn, tối, tối có đèn.
 * Ảnh được cắt thành mái, các tầng và tầng trệt, rồi xếp lại theo số tầng và số phòng trong database.
 * Các số dưới đây là tọa độ cắt trong ảnh, đổi ảnh thì phải đo lại.
 */
const IMG = { w: 1024, h: 1536 };
const ROOF = [70, 236]; // bỏ bớt trời và mặt đường để cả tòa nhà vừa một màn hình
const FLOORS = [[236, 437], [437, 632], [632, 828], [828, 1024], [1024, 1216]];
const GROUND = [1216, 1500];
const BAY = { left: [125, 461], right: [551, 885], extra: [461, 885] }; // ban công trái, ban công phải, đoạn lặp lại khi tầng có hơn hai phòng

/** Trên máy tính, ảnh được ép thấp tối đa còn chừng này chiều cao để thấy hết các tầng mà không phải cuộn. */
const SQUASH = 0.72;

/** Mặt tiền tòa nhà. Phòng có khách thì sáng đèn, bấm vào ban công để xem phòng. */
export function Building({ rooms, selected, onSelect, today, sign }: { rooms: MapRoom[]; selected?: number; onSelect: (id: number) => void; today?: string; sign?: string }) {
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => b - a);
  const lowest = floors.at(-1);
  const upper = floors.slice(0, -1);
  const count = (f?: number) => rooms.filter((r) => r.floor === f).length;
  const columns = Math.max(2, count(lowest) + 1, ...upper.map(count));
  const extra = BAY.extra[1] - BAY.extra[0];
  const width = IMG.w + (columns - 2) * extra;
  // Ít tầng thì bỏ bớt tầng trên của ảnh, nhiều tầng thì lặp lại tầng giữa.
  const source = upper.map((_, i) => FLOORS[upper.length <= FLOORS.length ? FLOORS.length - upper.length + i : i < 2 ? i : i >= upper.length - 2 ? FLOORS.length - upper.length + i : 2]);
  const rows = [{ floor: undefined as number | undefined, y: ROOF }, ...upper.map((floor, i) => ({ floor, y: source[i] })), { floor: lowest, y: GROUND }];
  const tall = rows.map(({ y }) => y[1] - y[0]);
  const height = tall.reduce((a, h) => a + h, 0);
  const place = (list: MapRoom[], first: number) => list.map((r, i) => {
    const from = i + first, to = i === list.length - 1 ? columns - 1 : from; // phòng cuối chiếm luôn phần còn lại của tầng
    const x = (c: number) => (c === 0 ? BAY.left : [BAY.right[0] + (c - 1) * extra, BAY.right[1] + (c - 1) * extra]);
    return { room: r, x: [x(from)[0], x(to)[1]] };
  });
  const shape = { "--shape": `${width} / ${height}`, "--full": `${(height / width) * 100}cqw`, "--fit": width / height / SQUASH } as React.CSSProperties;
  return (
    <div className="@container"><div role="group" aria-label={`Tòa nhà ${floors.length} tầng, ${rooms.length} phòng`} style={shape}
      className="@container relative mx-auto aspect-(--shape) overflow-hidden rounded-xl select-none [--room:max(28rem,100dvh-14.5rem)] lg:aspect-auto lg:h-[min(var(--full),var(--room))] lg:w-[min(100%,calc(var(--room)*var(--fit)))]">
      {rows.map(({ floor, y }, i) => {
        const top = tall.slice(0, i).reduce((a, h) => a + h, 0), h = tall[i], ground = i === rows.length - 1;
        const list = floor === undefined ? [] : rooms.filter((r) => r.floor === floor).sort((a, b) => a.position - b.position);
        return (
          <div key={floor ?? "mái"} className="absolute inset-x-0" style={{ top: pct(top, height), height: pct(h, height) }}>
            <Strip y={y} columns={columns} width={width} />
            {ground && <Strip y={y} columns={columns} width={width} lit clip={[0, 506]} />}
            {i === 0 && sign && <p aria-hidden className="absolute text-center font-bold tracking-[0.14em] text-[#1d4a3c] uppercase dark:text-[#ffd98a]" style={{ left: pct(BAY.left[0], width), right: pct(width - (BAY.right[1] + (columns - 2) * extra), width), top: "52%", fontSize: "clamp(.7rem, 4cqw, 1.6rem)", lineHeight: 1.2 }}>{sign}</p>}
            {floor !== undefined && <span aria-hidden className="absolute left-[1.2%] rounded bg-black/45 px-1 text-[0.7rem] font-semibold text-white tabular-nums" style={{ top: ground ? "25%" : "38%" }}>T{floor}</span>}
            {place(list, ground ? 1 : 0).map(({ room, x }) => (
              <Bay key={room.id} room={room} y={y} columns={columns} width={width} x={x} ground={ground} selected={selected === room.id} onSelect={onSelect} today={today} />
            ))}
          </div>
        );
      })}
    </div></div>
  );
}

const pct = (a: number, b: number) => `${(a / b) * 100}%`;

/** Một dải ngang cắt từ ảnh. clip giới hạn vùng hiện, dùng để bật đèn riêng một phòng. */
function Strip({ y, columns, width, lit, clip, className }: { y: number[]; columns: number; width: number; lit?: boolean; clip?: number[]; className?: string }) {
  // Vẽ dư 3 điểm ảnh xuống dưới để hai dải không hở đường kẻ khi thu phóng.
  const h = y[1] - y[0] + 3, step = BAY.extra[1] - BAY.extra[0];
  // [vị trí đặt, đoạn cắt trong ảnh]
  const parts: [number, number, number][] = [[0, 0, BAY.right[1]], ...Array.from({ length: columns - 2 }, (_, i): [number, number, number] => [BAY.right[1] + i * step, BAY.extra[0], BAY.extra[1]]), [BAY.right[1] + (columns - 2) * step, BAY.right[1], IMG.w]];
  return (
    <svg aria-hidden viewBox={`0 0 ${width} ${h}`} preserveAspectRatio="none" className={cn("absolute inset-x-0 top-0 w-full", className)} style={{ height: pct(h, h - 3), clipPath: clip && `inset(0 ${pct(width - clip[1], width)} 0 ${pct(clip[0], width)})` }}>
      {parts.map(([at, a, b]) => (
        <svg key={at} x={at} y="0" width={b - a + 0.5} height={h} viewBox={`${a} ${y[0]} ${b - a + 0.5} ${h}`} preserveAspectRatio="none">
          <image href={lit ? dayLit : day} width={IMG.w} height={IMG.h} className="dark:hidden" />
          <image href={lit ? nightLit : night} width={IMG.w} height={IMG.h} className="hidden dark:inline" />
        </svg>
      ))}
    </svg>
  );
}

function Bay({ room: r, x, y, columns, width, ground, selected, onSelect, today }: { room: MapRoom; x: number[]; y: number[]; columns: number; width: number; ground: boolean; selected: boolean; onSelect: (id: number) => void; today?: string }) {
  const tone = `var(--st-${r.tag?.tone ?? "neutral"})`;
  const arrives = today && r.next_arrival?.check_in === today;
  const label = r.stay?.overdue ? "Quá ngày trả" : (r.tag?.label ?? "");
  const broken = r.state === "MAINTENANCE";
  const next = r.next_arrival, who = next?.guest_name ? `: ${next.guest_name}` : "";
  return (
    <>
      {r.state === "OCCUPIED" && <Strip y={y} columns={columns} width={width} lit clip={x} />}
      <button type="button" aria-pressed={selected} onClick={() => onSelect(r.id)}
        aria-label={[`Phòng ${r.room_number}`, r.tag?.label, r.stay?.guest_name, r.stay?.overdue && "quá ngày trả", arrives ? "có khách đến hôm nay" : r.reserved && next && `khách đến ${shortDate(next.check_in)}`, r.price && `giá ${r.price.text}${r.price.unit}`].filter(Boolean).join(", ")}
        className={cn("group absolute flex flex-col items-start gap-1 rounded-[3px] p-[1cqw] outline-none", broken && "bg-black/45", selected ? "ring-[3px] ring-[var(--on)]" : "hover:ring-2 hover:ring-white", "focus-visible:ring-[3px] focus-visible:ring-ring")}
        style={{ "--on": tone, left: pct(x[0], width), width: pct(x[1] - x[0], width), top: ground ? "9%" : "7%", bottom: ground ? "21%" : "9%" } as React.CSSProperties}>
        <span className="flex max-w-full items-center gap-1.5 rounded-md bg-card px-1.5 py-0.5 text-card-foreground shadow-sm @md:px-2 @md:py-1">
          <b className="text-[0.72rem] leading-tight @md:text-[0.82rem]">{r.room_number}</b>
          <span className="size-2 shrink-0 rounded-full bg-[var(--on)]" />
          <span className="truncate text-[0.75rem] leading-tight font-medium text-[var(--on)] @max-md:hidden">{label}</span>
        </span>
        <span className="mt-auto flex w-full items-end gap-1 text-[0.68rem] leading-tight font-medium *:rounded-md *:px-1.5 *:py-0.5 @md:text-[0.72rem]">
          {arrives ? <span className="min-w-0 truncate bg-[#f0b94f] font-semibold text-[#2b2208]"><span className="@md:hidden">Đến</span><span className="@max-md:hidden">Hôm nay{who}</span></span>
            : r.stay?.guest_name ? <span className="min-w-0 truncate bg-card/90 text-card-foreground @max-md:hidden">{r.stay.guest_name}</span>
              : r.reserved && next && <span className="min-w-0 truncate bg-[var(--on)] text-card">{shortDate(next.check_in)}<span className="@max-md:hidden">{who}</span></span>}
          {r.price && !broken && <span className="ml-auto shrink-0 bg-card/90 text-card-foreground tabular-nums"><b className="font-semibold">{r.price.text}</b><span className="@max-md:hidden">{r.price.unit}</span></span>}
        </span>
        {broken && <IconTool aria-hidden className="absolute top-1/2 left-1/2 size-[8cqw] max-w-10 -translate-x-1/2 -translate-y-[20%] text-white/85" />}
      </button>
    </>
  );
}

export function StateLegend({ items }: { items: { label: string; tone: Tone; count?: number }[] }): ReactNode {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
      {items.map((s) => <li key={s.label} className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: `var(--st-${s.tone})` }} />{s.label}{s.count !== undefined && <b className="tabular-nums">{s.count}</b>}</li>)}
    </ul>
  );
}

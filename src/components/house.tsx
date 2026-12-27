import { cn } from "@/lib/utils";

type HouseRoom = { id: number; floor: number; roomNumber: string };

/** Ngôi nhà nhìn từ phía trước: tầng cao nhất ở trên, tầng 1 ở dưới cùng. `children` vẽ từng phòng. Đặt chiều cao tối thiểu qua `className` thì các tầng tự chia đều. */
export function House<R extends HouseRoom>({ rooms, children, label = "Các phòng theo tầng", className }: { rooms: R[]; children: (room: R) => React.ReactNode; label?: string; className?: string }) {
  const floors = [...Map.groupBy(rooms, (r) => r.floor)].sort(([a], [b]) => b - a);
  const lowest = floors.at(-1)?.[0];
  return (
    <section aria-label={label} className={cn("flex flex-col", className)}>
      <svg viewBox="0 0 400 44" preserveAspectRatio="none" className="block h-8 w-full shrink-0 text-primary/80" aria-hidden>
        <path d="M200 0 400 38v6H0v-6Z" fill="currentColor" />
      </svg>
      <ol className="flex flex-1 flex-col border-x-4 border-primary/25 bg-card">
        {floors.map(([floor, list]) => (
          <li key={floor} className="flex flex-1 items-stretch gap-2 border-b-3 border-primary/25 px-2 py-1">
            <span className="flex w-7 shrink-0 flex-col items-center justify-center text-xs leading-tight text-muted-foreground">
              Tầng
              <strong className="text-base text-foreground">{floor}</strong>
            </span>
            <ul className="grid min-w-0 flex-1 grid-cols-2 gap-2">
              {[...list]
                .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber))
                .map((r) => (
                  <li key={r.id} className="flex min-w-0">
                    {children(r)}
                  </li>
                ))}
              {floor === lowest && list.length % 2 === 1 && <Entrance />}
            </ul>
          </li>
        ))}
      </ol>
      <div className="h-2 shrink-0 rounded-b-md bg-primary/25" aria-hidden />
    </section>
  );
}

const Entrance = () => (
  <li className="flex items-end justify-center gap-0.5 rounded-lg bg-muted/60 pt-2" aria-hidden>
    {[0, 1].map((i) => (
      <span key={i} className={cn("flex h-12 w-6 items-center border-2 border-b-0 border-primary/40 bg-card", i === 0 ? "justify-end rounded-tl-md pr-1" : "justify-start rounded-tr-md pl-1")}>
        <span className="size-1 rounded-full bg-primary/60" />
      </span>
    ))}
  </li>
);

import Link from "next/link";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; active: boolean; count?: number };
type Props = { items: Item[]; label?: string };

const Count = ({ n }: { n?: number }) => !!n && <span className="rounded-full bg-red-100 px-1.5 text-xs font-semibold text-red-900 tabular-nums">{n}</span>;

export function Tabs({ items, label = "Lọc danh sách" }: Props) {
  return (
    <nav aria-label={label} className="mb-4 flex overflow-x-auto overflow-y-hidden border-b [scrollbar-width:none] sm:gap-1">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2.5 sm:px-3 text-sm font-medium",
            t.active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
          <Count n={t.count} />
        </Link>
      ))}
    </nav>
  );
}

/** Lọc cấp hai, nằm dưới các tab. */
export function Chips({ items, label = "Lọc danh sách" }: Props) {
  return (
    <nav aria-label={label} className="mb-4 flex flex-wrap gap-2">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium",
            t.active ? "border-primary bg-primary/10 text-primary" : "bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
          <Count n={t.count} />
        </Link>
      ))}
    </nav>
  );
}

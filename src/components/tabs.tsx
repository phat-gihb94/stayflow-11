import Link from "next/link";
import { cn } from "@/lib/utils";

export function Tabs({ items }: { items: { href: string; label: string; active: boolean; count?: number }[] }) {
  return (
    <nav aria-label="Lọc danh sách" className="mb-4 flex gap-1 overflow-x-auto border-b">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className={cn(
            "flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium",
            t.active ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
          {!!t.count && <span className="rounded-full bg-red-100 px-1.5 text-xs font-semibold text-red-900 tabular-nums">{t.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

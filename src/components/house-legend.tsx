"use client";

import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

type Item = { key: string; label: string; count: number; /** Trống thì vẽ dấu tam giác. */ dot?: string };

/**
 * Chú thích dưới ngôi nhà. Bấm một mục thì các phòng khác mờ đi, bấm lại thì bỏ.
 * Mỗi phòng ghi các nhãn của mình ở `data-tags`, phần làm mờ nằm trong globals.css.
 */
export function HouseLegend({ items, children }: { items: Item[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  // Phòng cuối cùng của mục đang chọn vừa đổi trạng thái thì tự bỏ chọn.
  const active = items.some((i) => i.key === picked && i.count > 0) ? picked : null;
  return (
    <div data-highlight={active ?? undefined}>
      {children}
      <ul className="mt-1.5 flex flex-wrap justify-center gap-y-1 text-xs text-muted-foreground" aria-label="Bấm để làm nổi các phòng cùng trạng thái">
        {items.map((i) => (
          <li key={i.key}>
            <button
              type="button"
              disabled={i.count === 0}
              aria-pressed={active === i.key}
              onClick={() => setPicked(active === i.key ? null : i.key)}
              className={cn("flex min-h-7 items-center gap-1 rounded-full border border-transparent px-1.5 not-disabled:hover:border-border not-disabled:hover:bg-card not-disabled:hover:text-foreground", active === i.key && "border-primary! bg-primary/10 font-medium text-primary")}
            >
              {i.dot ? <span className={cn("size-2 rounded-full", i.dot)} aria-hidden /> : <TriangleAlert className="size-3.5 text-red-800" aria-hidden />}
              {i.label} ({i.count})
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

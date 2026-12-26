import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { formatMonth, shiftMonth } from "@/lib/rent";

/** `href` là đường dẫn đã có sẵn dấu ? hoặc &, chỉ còn thiếu tháng. */
export function MonthNav({ month, href }: { month: string; href: string }) {
  const arrow = buttonVariants({ variant: "outline", size: "icon" });
  return (
    <div className="mb-4 flex items-center gap-2">
      <Link href={`${href}${shiftMonth(month, -1)}`} className={arrow} aria-label="Tháng trước">
        <ChevronLeft className="size-4" aria-hidden />
      </Link>
      <p className="min-w-28 text-center font-semibold tabular-nums">Tháng {formatMonth(month)}</p>
      <Link href={`${href}${shiftMonth(month, 1)}`} className={arrow} aria-label="Tháng sau">
        <ChevronRight className="size-4" aria-hidden />
      </Link>
    </div>
  );
}

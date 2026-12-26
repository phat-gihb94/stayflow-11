import { TriangleAlert } from "lucide-react";
import { formatVnd } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { TaxState } from "@/server/reports";

export function TaxNotice({ tax }: { tax: TaxState }) {
  if (tax.level === "ok") return null;
  const over = tax.level === "over";
  return (
    <p className={cn("my-4 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", over ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-950")}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Doanh thu năm {tax.year} là {formatVnd(tax.income.total)}, {over ? "đã vượt" : "gần tới"} ngưỡng {formatVnd(tax.threshold)}. {over ? "Hãy hỏi cơ quan thuế về việc kê khai và hóa đơn điện tử." : "Nên hỏi cơ quan thuế trước khi vượt."}
      </span>
    </p>
  );
}

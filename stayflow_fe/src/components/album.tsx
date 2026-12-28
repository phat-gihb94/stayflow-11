import { IconPhoto } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { Lightbox, type LightboxText, type Slide } from "@/components/lightbox";
import { cn } from "@/lib/utils";

/** Album: một ảnh lớn và bốn ảnh nhỏ, bấm ảnh nào mở to ảnh đó. Điện thoại chỉ hiện ảnh đầu, số ảnh còn lại ghi trên nút. */
export function Album({ slides, more, label, text, className }: { slides: Slide[]; more: string; label?: ReactNode; text?: LightboxText; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const n = slides.length, shown = slides.slice(0, n >= 5 ? 5 : n >= 3 ? 3 : n);
  if (!n) return null;
  return (
    <div className={cn("relative", className)}>
      <div className={cn("grid gap-2 overflow-hidden rounded-2xl", n >= 5 ? "md:aspect-[2/1] md:grid-cols-4 md:grid-rows-2" : n >= 3 ? "md:aspect-[2/1] md:grid-cols-3 md:grid-rows-2" : n === 2 && "md:grid-cols-2")}>
        {shown.map((s, i) => (
          <button key={s.src} type="button" onClick={() => setAt(i)} aria-label={`${text?.enlarge ?? "Phóng to"}: ${s.alt}`} className={cn("group relative min-h-0 cursor-zoom-in overflow-hidden bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset max-md:aspect-[4/3]", i === 0 && n >= 3 && "md:col-span-2 md:row-span-2", i > 0 && "max-md:hidden", n < 3 && "aspect-[3/2]")}>
            <img src={i === 0 ? s.src : (s.small ?? s.src)} alt={s.alt} fetchPriority={i === 0 ? "high" : undefined} className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none" />
            {s.badge && <span className="absolute top-3 left-3 rounded-md bg-black/65 px-2 py-0.5 text-xs text-white">{s.badge}</span>}
          </button>))}
      </div>
      <button type="button" onClick={() => setAt(0)} className="absolute right-4 bottom-4 flex h-9 items-center gap-2 rounded-md bg-background px-3 text-sm font-medium text-foreground shadow-md outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring"><IconPhoto className="size-4" />{more}</button>
      {label}
      <Lightbox slides={slides} at={at} onAt={setAt} text={text} />
    </div>
  );
}

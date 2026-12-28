import { IconSearch, type Icon } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Ô tìm kiếm đợi ngừng gõ rồi mới gọi API. */
export function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  // Bộ lọc bị đổi từ nơi khác (bấm link, nút quay lại) thì ô tìm phải theo.
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); setText(value); }
  return <div className="relative w-full sm:w-72"><IconSearch className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground" /><Input type="search" className="bg-card pl-9" value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)} /></div>;
}

export function Chips({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: { value: string; label: string; icon?: Icon }[]; label: string }) {
  return <div role="group" aria-label={label} className="flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1">{options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", value === o.value ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>{o.icon && <o.icon aria-hidden className={cn("size-4", value === o.value && "text-primary")} />}{o.label}</button>)}</div>;
}

// Dropdown, chọn ngày, chọn tháng, chọn giờ. Dùng thay cho <select> và <input type="date"> của trình duyệt,
// vì mỗi máy hiện một kiểu (máy đặt tiếng Anh - Mỹ hiện tháng trước ngày).
import { IconCalendar, IconCheck, IconChevronDown, IconChevronLeft, IconChevronRight, IconClock, IconSearch } from "@tabler/icons-react";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDays, addMonths, date, monthStart, today, weekday } from "@/lib/format";
import { currentLang, say, type Lang, type Vars } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// Trang công khai có nhiều thứ tiếng, nên lịch cũng phải đổi theo.
const L = (vi: string, en: string, vars?: Vars) => say(currentLang(), vi, en, vars);

const box = "flex h-9 w-full min-w-0 items-center gap-2 rounded-md border border-input bg-card text-left text-base shadow-xs outline-none transition-[color,box-shadow] md:text-sm dark:bg-input/30 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50";
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

export interface Option { value: string; label: string }
interface FieldProps { id?: string; required?: boolean; disabled?: boolean; className?: string; "aria-label"?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }

/** Danh sách chọn. Từ 10 lựa chọn trở lên thì có ô tìm, gõ không dấu cũng ra. */
export function Dropdown({ value, onChange, options, placeholder = L("Chọn", "Choose"), icon, required, className, ...props }: FieldProps & { value: string; onChange: (v: string) => void; options: Option[]; placeholder?: string; icon?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const uid = useId();
  const search = options.length >= 10;
  const shown = text ? options.filter((o) => plain(o.label).includes(plain(text))) : options;
  const current = options.find((o) => o.value === value);
  const go = (i: number) => {
    const n = Math.max(0, Math.min(i, shown.length - 1));
    setAt(n);
    list.current?.children[n]?.scrollIntoView({ block: "nearest" });
  };
  const toggle = (o: boolean) => { setOpen(o); if (o) { setText(""); setAt(Math.max(0, options.findIndex((x) => x.value === value))); } };
  const pick = (o?: Option) => { if (o) { onChange(o.value); setOpen(false); } };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(shown.length - 1);
    else if (e.key === "Enter" || (e.key === " " && !search)) pick(shown[at]);
    else if (!search && e.key.length === 1) { const i = shown.findIndex((o) => plain(o.label).startsWith(plain(e.key))); if (i >= 0) go(i); return; }
    else return;
    e.preventDefault();
  };
  return (
    <Popover open={open} onOpenChange={toggle} modal>
      <div className={cn("relative min-w-0", className)}>
        <PopoverTrigger asChild>
          <button type="button" role="combobox" aria-expanded={open} aria-controls={`${uid}-list`} aria-haspopup="listbox" aria-required={required} className={cn(box, "px-3")} {...props}
            onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); toggle(true); } }}>
            {icon}<span className={cn("min-w-0 flex-1 truncate", !current?.value && !current?.label && "text-muted-foreground")}>{current?.label ?? placeholder}</span>
            <IconChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
          </button>
        </PopoverTrigger>
        {/* Để trình duyệt vẫn nhắc khi bỏ trống ô bắt buộc. */}
        {required && <input tabIndex={-1} aria-hidden required value={value} onChange={() => {}} className="pointer-events-none absolute inset-x-0 bottom-0 h-px opacity-0" />}
      </div>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-44 p-1" onKeyDown={keys} onOpenAutoFocus={(e) => { if (!search) { e.preventDefault(); list.current?.focus(); } requestAnimationFrame(() => list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" })); }}>
        {search && (
          <label className="mb-1 flex items-center gap-2 border-b px-2 pb-1"><IconSearch className="size-4 shrink-0 text-muted-foreground" />
            <input autoFocus value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} placeholder={L("Tìm", "Search")} aria-label={L("Tìm trong danh sách", "Search the list")} aria-controls={`${uid}-list`} aria-activedescendant={`${uid}-${at}`} className="h-8 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm" />
          </label>
        )}
        <ul ref={list} id={`${uid}-list`} role="listbox" tabIndex={-1} aria-activedescendant={`${uid}-${at}`} className="max-h-64 overflow-y-auto outline-none">
          {shown.map((o, i) => (
            <li key={o.value} id={`${uid}-${i}`} role="option" aria-selected={o.value === value} onClick={() => pick(o)} onPointerMove={() => i !== at && setAt(i)}
              className={cn("flex min-h-9 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm", i === at && "bg-accent text-accent-foreground", o.value === value && "font-medium")}>
              <span className="min-w-0 flex-1">{o.label}</span>{o.value === value && <IconCheck aria-hidden className="size-4 shrink-0 text-primary" />}
            </li>
          ))}
          {!shown.length && <li className="px-2 py-3 text-sm text-muted-foreground">{L("Không có mục nào khớp.", "No match.")}</li>}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Gõ "28/12/2026" hoặc "28122026". Trả "" khi ngày không có thật, ví dụ 31/02. */
function parseVN(text: string) {
  const m = /^(\d{1,2})\D?(\d{1,2})\D?(\d{4})$/.exec(text.trim());
  if (!m) return "";
  const d = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d ? d : "";
}
const show = (v: string) => (v ? date(v) : "");

/** Chọn ngày. Giá trị là "YYYY-MM-DD", không dính giờ, nên máy đặt múi giờ nào cũng ra cùng một ngày. */
export function DateInput({ value, onChange, min, max, required, className, ...props }: FieldProps & { value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const problem = (d: string) => (!d ? L("Nhập ngày theo kiểu ngày/tháng/năm, ví dụ 28/12/2026.", "Enter the date as day/month/year, for example 28/12/2026.") : min && d < min ? L("Chọn từ ngày {date} trở đi.", "Choose {date} or later.", { date: date(min) }) : max && d > max ? L("Chọn tới ngày {date}.", "Choose {date} or earlier.", { date: date(max) }) : "");
  const type = (text: string) => {
    // Tự thêm dấu / khi đang gõ tới, không thêm khi đang xóa lùi.
    const t = text.length > (draft ?? show(value)).length ? text.replace(/^(\d{2})$/, "$1/").replace(/^(\d{2}\/\d{2})$/, "$1/") : text;
    setDraft(t);
    const d = parseVN(t);
    input.current?.setCustomValidity(t ? problem(d) : "");
    if (!t) onChange("");
    else if (!problem(d)) onChange(d);
  };
  const pick = (d: string) => { input.current?.setCustomValidity(""); setDraft(null); setOpen(false); onChange(d); };
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <div className={cn("relative min-w-0", className)}>
        <input ref={input} inputMode="numeric" autoComplete="off" placeholder={L("ngày/tháng/năm", "day/month/year")} maxLength={10} required={required} className={cn(box, "pr-10 pl-3 tabular-nums placeholder:text-muted-foreground")} {...props} aria-invalid={props["aria-invalid"] || (draft !== null && draft.length >= 10 && problem(parseVN(draft)) !== "") || undefined}
          value={draft ?? show(value)} onChange={(e) => type(e.target.value)} onBlur={() => { if (draft !== null && (!draft || !problem(parseVN(draft)))) setDraft(null); }}
          onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); } }} />
        <PopoverTrigger asChild><button type="button" disabled={props.disabled} aria-label={L("Mở lịch", "Open calendar")} className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"><IconCalendar className="size-4" /></button></PopoverTrigger>
      </div>
      <PopoverContent align="end" className="w-auto p-3" onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[data-day][tabindex='0']")?.focus(); }}>
        <Calendar value={value} min={min} max={max} onPick={pick} />
      </PopoverContent>
    </Popover>
  );
}

const months = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1).padStart(2, "0"), label: `Tháng ${i + 1}` }));

function Calendar({ value, min, max, onPick }: { value: string; min?: string; max?: string; onPick: (d: string) => void }) {
  const now = today();
  const clamp = (d: string) => (min && d < min ? min : max && d > max ? max : d);
  const [focus, setFocus] = useState(() => clamp(value || now));
  const grid = useRef<HTMLDivElement>(null);
  const first = monthStart(focus);
  const start = addDays(first, -((weekday(first) + 6) % 7)); // tuần bắt đầu từ thứ Hai
  const off = (d: string) => Boolean((min && d < min) || (max && d > max));
  const move = (d: string) => { setFocus(clamp(d)); requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus()); };
  const keys = (e: KeyboardEvent) => {
    const to = { ArrowLeft: () => addDays(focus, -1), ArrowRight: () => addDays(focus, 1), ArrowUp: () => addDays(focus, -7), ArrowDown: () => addDays(focus, 7), PageUp: () => addMonths(focus, -1), PageDown: () => addMonths(focus, 1) }[e.key];
    if (to) { e.preventDefault(); move(to()); }
  };
  const year = Number(focus.slice(0, 4));
  const years = Array.from({ length: (max ? Number(max.slice(0, 4)) : Number(now.slice(0, 4)) + 10) - (min ? Number(min.slice(0, 4)) : 1920) + 1 }, (_, i) => String((max ? Number(max.slice(0, 4)) : Number(now.slice(0, 4)) + 10) - i));
  const jump = (y: string, m: string) => { const d = addMonths(`${y}-${m}-01`, 0); setFocus(clamp(d)); };
  return (
    <div className="w-72">
      <div className="mb-2 flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={L("Tháng trước", "Previous month")} disabled={Boolean(min && first <= min)} onClick={() => setFocus(clamp(addMonths(first, -1)))}><IconChevronLeft /></Button>
        <Dropdown aria-label={L("Tháng", "Month")} className="min-w-0 flex-1" value={focus.slice(5, 7)} onChange={(m) => jump(String(year), m)} options={monthNames(currentLang())} />
        <Dropdown aria-label={L("Năm", "Year")} className="w-[5.5rem]" value={String(year)} onChange={(y) => jump(y, focus.slice(5, 7))} options={years.map((y) => ({ value: y, label: y }))} />
        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={L("Tháng sau", "Next month")} disabled={Boolean(max && addMonths(first, 1) > max)} onClick={() => setFocus(clamp(addMonths(first, 1)))}><IconChevronRight /></Button>
      </div>
      <div className="grid grid-cols-7 text-center text-xs text-muted-foreground" aria-hidden>{weekdays(currentLang()).map((d) => <span key={d} className="py-1">{d}</span>)}</div>
      <div ref={grid} role="group" aria-label={L("Lịch", "Calendar")} className="grid grid-cols-7" onKeyDown={keys}>
        {Array.from({ length: 42 }, (_, i) => addDays(start, i)).map((d) => (
          <button key={d} type="button" data-day={d} tabIndex={d === focus ? 0 : -1} disabled={off(d)} aria-label={date(d)} aria-pressed={d === value} aria-current={d === now ? "date" : undefined} onClick={() => onPick(d)}
            className={cn("flex h-9 items-center justify-center rounded-md text-sm tabular-nums outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-30",
              d.slice(0, 7) !== focus.slice(0, 7) && "text-muted-foreground/60", d === now && "font-bold text-primary", d === value && "bg-primary font-semibold text-primary-foreground hover:bg-primary")}>
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
      <Button type="button" variant="ghost" size="sm" className="mt-2 w-full" disabled={off(now)} onClick={() => onPick(now)}>{L("Hôm nay", "Today")}, {date(now)}</Button>
    </div>
  );
}

/** Chọn tháng. Giá trị là "YYYY-MM". */
export function MonthInput({ value, onChange, min, max, required, className, ...props }: FieldProps & { value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(() => Number((value || today()).slice(0, 4)));
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setYear(Number((value || today()).slice(0, 4))); }} modal>
      <PopoverTrigger asChild>
        <button type="button" aria-required={required} aria-haspopup="dialog" className={cn(box, "px-3 tabular-nums", className)} {...props}><span className={cn("flex-1", !value && "text-muted-foreground")}>{value ? `Tháng ${value.slice(5)}/${value.slice(0, 4)}` : "Chọn tháng"}</span><IconCalendar className="size-4 text-muted-foreground" /></button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <div className="mb-2 flex items-center justify-between"><Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Năm trước" disabled={Boolean(min && String(year) <= min.slice(0, 4))} onClick={() => setYear(year - 1)}><IconChevronLeft /></Button><b className="tabular-nums">{year}</b><Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Năm sau" disabled={Boolean(max && String(year) >= max.slice(0, 4))} onClick={() => setYear(year + 1)}><IconChevronRight /></Button></div>
        <div className="grid grid-cols-3 gap-1">{months.map((m) => { const v = `${year}-${m.value}`; return <Button key={v} type="button" size="sm" variant={v === value ? "default" : "ghost"} aria-pressed={v === value} disabled={Boolean((min && v < min.slice(0, 7)) || (max && v > max.slice(0, 7)))} className={cn(v === today().slice(0, 7) && v !== value && "font-bold text-primary")} onClick={() => { onChange(v); setOpen(false); }}>{m.label}</Button>; })}</div>
      </PopoverContent>
    </Popover>
  );
}

const monthNames = (l: Lang) => (l === "vi" ? months : months.map((m, i) => ({ value: m.value, label: new Intl.DateTimeFormat(l, { month: "long", timeZone: "UTC" }).format(Date.UTC(2024, i, 1)) })));
const weekdays = (l: Lang) => (l === "vi" ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] : Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(l, { weekday: l === "ko" || l === "zh" ? "narrow" : "short", timeZone: "UTC" }).format(Date.UTC(2024, 0, i + 1))));
const halfHours = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/** Chọn giờ kiểu 24 giờ, mỗi nấc 30 phút. Giá trị là "HH:mm", theo giờ Việt Nam. */
export function TimeInput({ value, ...props }: FieldProps & { value: string; onChange: (v: string) => void }) {
  const all = value && !halfHours.includes(value) ? [...halfHours, value].sort() : halfHours;
  return <Dropdown {...props} value={value} icon={<IconClock aria-hidden className="size-4 text-muted-foreground" />} options={all.map((t) => ({ value: t, label: t }))} />;
}

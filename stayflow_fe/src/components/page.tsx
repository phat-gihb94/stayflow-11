import { IconAlertCircle, IconBook2, IconChevronLeft, IconChevronRight, IconInbox, type Icon } from "@tabler/icons-react";
import { useEffect, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Popup } from "@/components/popup";
import { Skeleton } from "@/components/ui/skeleton";
import { Dropdown } from "@/components/pickers";
import { guides, type GuideKey } from "@/data/guides";
import { navOf } from "@/data/nav";
import { RefreshButton } from "@/features/refresh-button";
import { PAGE_SIZES, type Filters } from "@/hooks/useFilters";
import { num } from "@/lib/format";
import type { Tone } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { List } from "@/types";

export function GuideBody({ id }: { id: GuideKey }) {
  const g = guides[id];
  return (
    <div className="space-y-5 text-sm leading-relaxed">
      <p>{g.intro}</p>
      <ol className="space-y-3">{g.steps.map((s, i) => <li key={s} className="flex gap-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{i + 1}</span><span>{s}</span></li>)}</ol>
      {g.notes && <div className="rounded-md bg-muted p-4"><p className="mb-2 font-semibold">Cần nhớ</p><ul className="list-disc space-y-1.5 pl-4">{g.notes.map((n) => <li key={n}>{n}</li>)}</ul></div>}
      {g.links && <ul className="space-y-1.5">{g.links.map((l) => <li key={l.href}><a className="text-primary underline underline-offset-4" href={l.href} target="_blank" rel="noreferrer">{l.label}</a></li>)}</ul>}
    </div>
  );
}

/** Đầu trang. guide là bắt buộc: màn nào cũng phải có hướng dẫn. form: màn chỉ để nhập liệu, không có nút Tải lại để khỏi đè lên chữ đang gõ. */
export function Page({ title, guide, form, actions, children }: { title: string; guide: GuideKey; form?: boolean; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} | Quản lý`; }, [title]);
  const at = navOf(useLocation().pathname);
  return (
    <div className="flex flex-col gap-5 p-4 md:p-6">
      <header className="no-print flex flex-wrap items-center gap-x-3 gap-y-3">
        <h1 className="mr-auto flex min-w-0 items-center gap-3 text-xl font-semibold tracking-tight md:text-2xl">{at && <IconChip icon={at.icon} tone={at.tone} />}{title}</h1>
        {!form && <RefreshButton />}
        <Popup title={guides[guide].title} hint="Cách dùng màn hình này" trigger={<Button variant="outline"><IconBook2 />Hướng dẫn</Button>}><GuideBody id={guide} /></Popup>
        {actions}
      </header>
      {children}
    </div>
  );
}

/** Hình trong ô màu, để nhận ra nhanh bằng mắt. Chữ đi kèm vẫn phải nói đủ nghĩa. */
export const IconChip = ({ icon: Shape, tone = "neutral", small }: { icon: Icon; tone?: Tone; small?: boolean }) => <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-lg", small ? "size-8 [&_svg]:size-4.5" : "size-9 [&_svg]:size-5", tones[tone])}><Shape /></span>;

export function Panel({ title, icon, tone, action, children, className, flush }: { icon?: Icon; tone?: Tone; title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card text-card-foreground", className)}>
      {title && <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 md:px-5"><h2 className="flex items-center gap-2.5 font-semibold">{icon && <IconChip small icon={icon} tone={tone} />}{title}</h2>{action}</div>}
      <div className={flush ? "pt-3" : "p-4 md:p-5"}>{children}</div>
    </section>
  );
}

const tones: Record<Tone, string> = {
  ready: "bg-[var(--st-ready-bg)] text-[var(--st-ready)]", occupied: "bg-[var(--st-occupied-bg)] text-[var(--st-occupied)]", dirty: "bg-[var(--st-dirty-bg)] text-[var(--st-dirty)]",
  maintenance: "bg-[var(--st-maintenance-bg)] text-[var(--st-maintenance)]", violet: "bg-[var(--st-violet-bg)] text-[var(--st-violet)]", teal: "bg-[var(--st-teal-bg)] text-[var(--st-teal)]", neutral: "bg-muted text-muted-foreground",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}
export function Status({ value, map }: { value: string; map: Record<string, { label: string; tone: Tone }> }) {
  return <Tag {...(map[value] ?? { label: value, tone: "neutral" as const })} />;
}
export const Tag = ({ label, tone }: { label: string; tone: Tone }) => <Badge tone={tone} className="max-w-full"><span className="size-1.5 shrink-0 rounded-full bg-current" /><span className="truncate">{label}</span></Badge>;

export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-muted-foreground"><IconInbox aria-hidden className="size-8 opacity-50" /><p className="max-w-sm">{children}</p>{action}</div>
);

/** Hiện khung chờ, lỗi kèm nút thử lại, hoặc nội dung. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  if (query.isError) return <Empty action={<Button variant="outline" onClick={() => query.refetch()}>Thử lại</Button>}><IconAlertCircle className="mr-1.5 inline size-4 text-destructive" />{query.error.message}</Empty>;
  return <div className="space-y-3 p-4" aria-label="Đang tải"><Skeleton className="h-8 w-1/3" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
}

/** Số trang cần vẽ: đầu, cuối, trang đang xem và hai trang kề bên. 0 là dấu ba chấm. */
export function pageNumbers(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const near = [page - 1, page, page + 1].filter((n) => n > 1 && n < pages);
  const out = [1, ...(near[0] > 2 ? [0] : []), ...near];
  return [...out, ...(near[near.length - 1] < pages - 1 ? [0] : []), pages];
}

/** Thanh dưới danh sách: đang xem dòng nào trong tổng số bao nhiêu, số dòng mỗi trang, và các trang để bấm. */
export function Pager({ filters: f, total }: { filters: Filters; total: number }) {
  const pages = Math.max(1, Math.ceil(total / f.limit));
  const { page, limit, set } = f;
  const go = (n: number) => set({ page: n > 1 ? String(n) : "" });
  // Xóa dòng cuối của trang cuối thì lùi về trang còn dữ liệu.
  useEffect(() => { if (page > pages) set({ page: pages > 1 ? String(pages) : "" }); }, [page, pages, set]);
  if (!total) return null;
  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t px-4 py-3 text-sm md:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-muted-foreground">
        <span>Dòng <b className="text-foreground tabular-nums">{num((page - 1) * limit + 1)}–{num(Math.min(page * limit, total))}</b> trong <b className="text-foreground tabular-nums">{num(total)}</b></span>
        {total > PAGE_SIZES[0] && <span className="flex items-center gap-2"><Dropdown aria-label="Số dòng mỗi trang" className="h-8 w-20" value={String(limit)} onChange={(v) => set({ limit: v === String(PAGE_SIZES[0]) ? "" : v })} options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))} />dòng mỗi trang</span>}
      </div>
      {pages > 1 && <div className="flex items-center gap-1">
        <Button size="icon" variant="ghost" className="size-8" aria-label="Trang trước" disabled={page <= 1} onClick={() => go(page - 1)}><IconChevronLeft /></Button>
        {pageNumbers(page, pages).map((n, i) => (n ? <Button key={n} size="sm" variant={n === page ? "default" : "ghost"} className="h-8 min-w-8 px-2 tabular-nums" aria-label={`Trang ${n}`} aria-current={n === page ? "page" : undefined} onClick={() => go(n)}>{n}</Button> : <span key={`gap${i}`} aria-hidden className="px-1 text-muted-foreground">…</span>))}
        <Button size="icon" variant="ghost" className="size-8" aria-label="Trang sau" disabled={page >= pages} onClick={() => go(page + 1)}><IconChevronRight /></Button>
      </div>}
    </nav>
  );
}

/** Bảng có phân trang từ máy chủ. Khi đang tải trang mới thì mờ đi, không nhảy khung. */
export function PagedTable<T>({ query, filters, empty, ...table }: { query: Pick<UseQueryResult<List<T>>, "data"> & Partial<UseQueryResult<List<T>>>; filters: Filters } & Omit<TableProps<T>, "rows">) {
  return <Loaded query={query as UseQueryResult<List<T>>}>{(d) => <div className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}><DataTable {...table} rows={d.items} empty={filters.get("search") ? `Không có dòng nào khớp với “${filters.get("search")}”.` : empty} /><Pager filters={filters} total={d.total} /></div>}</Loaded>;
}

export interface Column<T> { head: string; cell: (row: T) => ReactNode; right?: boolean; className?: string }
/** faded: chỉ cho dòng đã khép lại, không sửa nữa (hóa đơn hủy, đồ đã trả). Dòng đang tắt mà vẫn sửa được thì dùng nhãn trạng thái, đừng làm mờ. */
export interface TableProps<T> { rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string | number; onRow?: (r: T) => void; empty: ReactNode; faded?: (r: T) => boolean }
/** Bảng cho máy tính; trên điện thoại mỗi dòng thành một thẻ có nhãn. */
export function DataTable<T>({ rows, columns, rowKey, onRow, empty, faded }: TableProps<T>) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  const open = (r: T) => (onRow ? { onClick: () => onRow(r), tabIndex: 0, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" && e.target === e.currentTarget) onRow(r); } } : {});
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground">{columns.map((c) => <th key={c.head} className={cn("px-3 py-2.5 font-medium whitespace-nowrap first:pl-5 last:pr-5", c.right && "text-right")}>{c.head}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={rowKey(r)} {...open(r)} className={cn("border-b last:border-0", onRow && "cursor-pointer outline-none hover:bg-muted/60 focus-visible:bg-muted", faded?.(r) && "opacity-55")}>{columns.map((c) => <td key={c.head} className={cn("px-3 py-2.5 align-middle first:pl-5 last:pr-5", c.right && "text-right tabular-nums whitespace-nowrap", c.className)}>{c.cell(r)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <ul className="divide-y md:hidden">{rows.map((r) => (
        <li key={rowKey(r)} {...open(r)} className={cn("space-y-1.5 px-4 py-3 text-sm", onRow && "active:bg-muted", faded?.(r) && "opacity-55")}>
          {columns.map((c, i) => i === 0 ? <div key={c.head} className="font-medium">{c.cell(r)}</div> : <div key={c.head} className="flex items-start justify-between gap-4">{c.head && <span className="shrink-0 text-muted-foreground">{c.head}</span>}<span className={cn("min-w-0 text-right", !c.head && "ml-auto")}>{c.cell(r)}</span></div>)}
        </li>))}
      </ul>
    </>
  );
}

export function Facts({ items }: { items: [string, ReactNode][] }) {
  return <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">{items.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-muted-foreground">{k}</dt><dd className="mt-0.5 font-medium break-words">{v || "–"}</dd></div>)}</dl>;
}

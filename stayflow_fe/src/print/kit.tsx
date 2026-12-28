import { IconPrinter, IconX } from "@tabler/icons-react";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "@/features/useApi";
import { dateTime, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PublicInfo } from "@/types";

// Bộ khung chung cho mọi chứng từ in. Trên màn hình tờ giấy co theo bề ngang (container query); khi in thì đúng khổ @page.

export type Size = "A4" | "A4 landscape" | "A5 landscape";
const sizes: Record<Size, { w: string; h: string; m: string }> = { A4: { w: "210mm", h: "297mm", m: "12mm 16mm 14mm" }, "A4 landscape": { w: "297mm", h: "210mm", m: "12mm 12mm 14mm" }, "A5 landscape": { w: "210mm", h: "148mm", m: "8mm 14mm" } };
const css = (s: string) => `"${s.replace(/["\\\n\r]/g, " ")}"`;

export function Paper({ size = "A4", margin, className, children, ref }: { size?: Size; margin?: string; className?: string; children: ReactNode; ref?: React.Ref<HTMLDivElement> }) {
  const s = sizes[size];
  return <div ref={ref} className={cn("sheet", className)} style={{ "--sheet-w": s.w, "--sheet-h": s.h, "--sheet-m": margin ?? s.m } as CSSProperties}>{children}</div>;
}

const button = "inline-flex h-10 items-center gap-1.5 rounded-md px-3.5 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-white";
/** Nút phụ trên thanh xanh của trang in. */
export const toolButton = `${button} hover:bg-white/15 disabled:opacity-60`;

/** Trang xem trước: bàn xám, thanh nút, tờ giấy. foot hiện ở lề dưới mỗi trang cùng số trang. */
export function PrintPage({ title, size = "A4", margin, foot = "", back = "/manage", tools, note, children, ref }: { ref?: React.Ref<HTMLDivElement>; title: string; size?: Size; /** Giấy theo mẫu nhà nước: lề riêng, không in tên app và số trang ở chân trang. */ margin?: string; foot?: string; back?: string; tools?: ReactNode; note?: ReactNode; children: ReactNode }) {
  const navigate = useNavigate();
  const { data: p } = useProperty();
  useEffect(() => { document.title = title; }, [title]); // cũng là tên file khi lưu PDF
  const pages = size !== "A5 landscape" && !margin;
  return (
    <div className="desk">
      <style>{`@media print { @page { size: ${size}; margin: ${margin ?? sizes[size].m};${pages ? ` @bottom-left { content: ${css([p?.name, foot].filter(Boolean).join(" · "))}; } @bottom-right { content: counter(page) " / " counter(pages); }` : ""} } }`}</style>
      <div className="no-print sticky top-0 z-10 bg-[#17483a] text-white shadow">
        <div className="mx-auto flex max-w-[297mm] flex-wrap items-center gap-2 px-3 py-2">
          <p className="mr-auto min-w-0 flex-1 truncate font-semibold">{title}</p>
          {tools}
          <button className={cn(button, "bg-white text-[#17483a] hover:bg-[#e8efec]")} onClick={() => void document.fonts.ready.then(() => window.print())}><IconPrinter className="size-4.5" />In / lưu PDF</button>
          {/* Tab mở từ app thì đóng được; mở thẳng bằng đường dẫn thì quay về app. */}
          <button className={cn(button, "hover:bg-white/15")} onClick={() => { window.close(); setTimeout(() => navigate(back), 150); }}><IconX className="size-4.5" />Đóng</button>
        </div>
      </div>
      {note && <div role="note" className="no-print mx-auto mt-4 w-[min(100%-1.5rem,210mm)] rounded-md border border-[#d9b25f] bg-[#fff6df] px-4 py-3 text-sm text-[#5c4308]">{note}</div>}
      <Paper ref={ref} size={size} margin={margin}>{children}</Paper>
    </div>
  );
}

export const splitLines = (text?: string) => (text ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
export const useProperty = () => useApi<PublicInfo>("/public/property");

const grey = "text-[#55645e]";
export const Bi = ({ vi, en }: { vi: ReactNode; en?: string }) => <>{vi}{en && <span className={cn("font-normal", grey)}> / {en}</span>}</>;

/** Logo riêng nếu đã tải lên ở Cấu hình, chưa có thì dùng hình ngôi nhà của app. */
const Logo = ({ className }: { className: string }) => {
  const id = useProperty().data?.logo_id;
  return id ? <img src={`/api/v1/public/site-photos/${id}`} alt="" className={cn("w-auto max-w-40 shrink-0 object-contain", className)} /> : <House className={className} />;
};
const House = ({ className }: { className?: string }) => <svg viewBox="0 0 32 32" className={cn("shrink-0", className)} aria-hidden><rect width="32" height="32" rx="4" fill="#17483a" /><path d="M10 27V7h12v20" fill="#f4f7f5" /><path d="M12.500 10h3v4h-3zM16.500 10h3v4h-3zM12.500 16h3v4h-3z" fill="#17483a" /><path d="M16.500 16h3v4h-3z" fill="#e0a63a" /><path d="M14 22.500h4V27h-4z" fill="#17483a" /></svg>;

/** Đầu thư: tên và liên hệ của tòa nhà bên trái, số và ngày chứng từ bên phải. */
export function Letterhead({ property, meta = [] }: { property?: { name: string; address: string; phone: string; email?: string }; meta?: [string, ReactNode][] }) {
  const { data } = useProperty();
  const p = property ?? data;
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 @lg:flex-nowrap">
      <div className="flex items-start gap-3">
        <Logo className="h-11" />
        <div className="min-w-0"><p className="text-[17px] leading-tight font-bold">{p?.name}</p>{p?.address && <p className="mt-1 text-xs">{p.address}</p>}<p className="mt-0.5 text-xs">{[p?.phone && `ĐT: ${p.phone}`, data?.email && `Email: ${data.email}`].filter(Boolean).join("   ")}</p></div>
      </div>
      {meta.length > 0 && <dl className="grid shrink-0 grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-xs">{meta.map(([k, v]) => <div key={k} className="contents"><dt className={grey}>{k}</dt><dd className="text-right font-semibold tabular-nums">{v}</dd></div>)}</dl>}
    </header>
  );
}

// Kiểu chứng từ tiền gửi khách (phiếu báo tiền, quyết toán): chỉ hai cỡ chữ, 24px cho tên phiếu và số tiền chính, 13px cho mọi thứ còn lại.
const big = "text-2xl leading-tight font-bold tracking-tight tabular-nums";

/** Tên phiếu bên trái, nơi lập bên phải. */
export function SheetHead({ vi, en, property }: { vi: string; en: string; property?: { name: string; address: string; phone: string } }) {
  const { data } = useProperty();
  const p = property ?? data;
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
      <div><h1 className={big}>{vi}</h1><p className={grey}>{en}</p></div>
      <div className="flex max-w-80 items-start gap-3"><Logo className="h-10" /><div className="min-w-0"><p className="font-bold">{p?.name}</p>{p?.address && <p>{p.address}</p>}{p?.phone && <p>{p.phone}</p>}{data?.email && <p className="break-words">{data.email}</p>}</div></div>
    </header>
  );
}

export type InfoRow = [string, string, string];
export const InfoGrid = ({ children }: { children: ReactNode }) => <div className="mt-6 grid gap-x-8 gap-y-1.5 @lg:grid-cols-[1.15fr_1fr]">{children}</div>;
export const Info = ({ rows }: { rows: InfoRow[] }) => <dl className="grid content-start grid-cols-[9.5rem_1fr] gap-x-3 gap-y-1.5">{rows.map(([vi, en, v]) => <div key={vi} className="contents"><dt className={grey}>{vi} / {en}</dt><dd className="font-medium break-words tabular-nums">{v}</dd></div>)}</dl>;
/** Điều người đọc cần nhất, thường là số tiền phải trả. */
export const Headline = ({ text, vi, en }: { text: string; vi?: string; en: string }) => <div className="mt-7"><p className={big}>{text}</p><p>{vi} <span className={grey}>{en}</span></p></div>;
export const SubHead = ({ vi, en }: { vi: string; en: string }) => <h2 className="font-bold">{vi} <span className={cn("font-normal", grey)}>{en}</span></h2>;

/** Tên chứng từ. center chỉ dùng cho hợp đồng. */
export const Title = ({ vi, en, sub, center }: { vi: string; en?: string; sub?: ReactNode; center?: boolean }) => (
  <div className={cn("mt-6", center && "mt-5 text-center")}><h1 className={cn("leading-tight font-bold tracking-tight", center ? "text-[22px]" : "text-[28px]")}>{vi}</h1>{en && <p className={cn("text-sm", grey)}>{en}</p>}{sub && <p className="mt-1 text-[13px]">{sub}</p>}</div>
);

export interface StripCell { vi: string; en: string; value: ReactNode; sub?: ReactNode }
/** Dải thông tin chính dưới tên chứng từ. Ô cuối tô đậm là điều người đọc cần nhất: số phải trả hoặc số phòng. */
export const Strip = ({ cells, main }: { cells: StripCell[]; main: StripCell }) => (
  <dl className="keep mt-4 grid grid-cols-2 overflow-hidden rounded-md border border-[#b9c7c1] @lg:grid-cols-[1.1fr_1.1fr_.85fr_1.4fr]">
    {[...cells, main].map((c, i) => { const strong = i === cells.length; return (
      <div key={c.vi} className={cn("min-w-0 border-[#b9c7c1] px-3.5 py-3", strong ? "bg-[#17483a] text-white" : "@lg:border-r", i < 2 && "border-b @lg:border-b-0", i % 2 === 0 && "border-r")}>
        <dt className={cn("text-[11px]", strong ? "text-[#c9dcd4]" : grey)}>{c.vi} <span className="opacity-80">{c.en}</span></dt>
        <dd className={cn("mt-1 leading-tight font-bold tabular-nums", strong ? "text-[22px] whitespace-nowrap" : "text-[17px]")}>{c.value}</dd>
        {c.sub && <dd className={cn("mt-1 text-[11px]", strong ? "text-[#c9dcd4]" : grey)}>{c.sub}</dd>}
      </div>); })}
  </dl>
);
const longDay = new Intl.DateTimeFormat("vi-VN", { weekday: "long", timeZone: "UTC" });
/** "2026-12-31" → "Thứ Năm" */
export const dayName = (d: string) => longDay.format(new Date(`${d}T00:00:00Z`));

/** Ô có dòng kẻ dưới, đủ cao để viết tay khi còn trống. */
export const Fields = ({ items }: { items: Fact[] }) => (
  <dl className="grid grid-cols-2 gap-x-5 gap-y-2 @lg:grid-cols-4">{items.map(([vi, en, v]) => <div key={vi} className="flex min-w-0 flex-col border-b border-[#8b9a94] pb-1"><dt className={cn("text-[11px] leading-snug", grey)}>{vi} <span className="opacity-80">{en}</span></dt><dd className="mt-auto min-h-6 pt-0.5 font-semibold break-words">{v}</dd></div>)}</dl>
);

export const Heading = ({ vi, en, children }: { vi: string; en?: string; children?: ReactNode }) => <h2 className="mt-6 mb-2 flex items-baseline justify-between gap-4 text-[15px] font-bold"><span>{vi}{en && <span className={cn("ml-1.5 text-xs font-normal", grey)}>{en}</span>}</span>{children}</h2>;
export const Stamp = ({ children }: { children: ReactNode }) => <p className="keep mt-4 border-2 border-[#b23b2a] px-3 py-1.5 text-center font-bold text-[#b23b2a]">{children}</p>;

/** Dòng chấm để điền tay. */
export const Blank = ({ w = "38mm" }: { w?: string }) => <span className="inline-block max-w-full border-b border-dotted border-[#14201c] align-baseline leading-[1.05]" style={{ width: w }}>&nbsp;</span>;

/** [nhãn Việt, nhãn Anh, giá trị]. Giá trị trống thành dòng chấm. */
export type Fact = [string, string, ReactNode];
export const Facts = ({ items, cols = 2, className }: { items: Fact[]; cols?: 2 | 3 | 4; className?: string }) => (
  <dl className={cn("keep grid grid-cols-2 gap-x-6 gap-y-2.5", cols === 4 && "@lg:grid-cols-4", cols === 3 && "@lg:grid-cols-3", className)}>
    {items.map(([vi, en, v]) => <div key={vi} className="min-w-0"><dt className={cn("text-[11px]", grey)}>{vi} <span className="opacity-80">{en}</span></dt><dd className="mt-0.5 font-semibold break-words">{v || <Blank w="100%" />}</dd></div>)}
  </dl>
);

export interface Col { vi: string; en?: string; right?: boolean; center?: boolean; w?: string }
const align = (c: Col) => cn("px-1.5 first:pl-0 last:pr-0", c.right && "text-right tabular-nums whitespace-nowrap", c.center && "text-center");
/** Bảng kẻ ngang, tiêu đề lặp lại ở mỗi trang. foot là dòng tổng, chỉ in một lần ở cuối. */
export function Table({ cols, rows, foot, empty = "Không có", dense, minWidth, lined, even }: { cols: Col[]; rows: ReactNode[][]; foot?: ReactNode[]; empty?: string; dense?: boolean; minWidth?: string; lined?: boolean; /** Tiêu đề cùng cỡ chữ với nội dung. */ even?: boolean }) {
  return (
    <div className="scroller"><table className={cn("w-full border-collapse", dense ? "text-[11px]" : "text-[13px]", lined && "[&_td]:border-x [&_th]:border-x [&_td]:first:pl-1.5 [&_th]:first:pl-1.5 [&_td]:last:pr-1.5 [&_th]:last:pr-1.5")} style={{ minWidth }}>
      <colgroup>{cols.map((c) => <col key={c.vi} style={{ width: c.w }} />)}</colgroup>
      <thead><tr className={cn("border-t-2 border-b border-t-[#17483a] border-b-[#b9c7c1] text-left", !even && "text-[11px]")}>{cols.map((c) => <th key={c.vi} className={cn(align(c), "py-1.5 align-bottom leading-tight font-semibold whitespace-normal", !even && "first:pl-1.5 last:pr-1.5")}>{c.vi}{c.en && <span className={cn("block font-normal", grey)}>{c.en}</span>}</th>)}</tr></thead>
      <tbody>
        {rows.length ? rows.map((r, i) => <tr key={i} className="border-b border-[#d6deda]">{r.map((x, n) => <td key={n} className={cn(align(cols[n]), !even && "first:pl-1.5 last:pr-1.5", dense ? "py-1.5" : "py-2")}>{x}</td>)}</tr>) : <tr className="border-b border-[#d6deda]"><td colSpan={cols.length} className={cn("py-3 text-center", grey)}>{empty}</td></tr>}
        {foot && rows.length > 0 && <tr className="border-b border-[#17483a] font-bold">{foot.map((x, n) => <td key={n} className={cn(align(cols[n]), "py-1.5", !even && "first:pl-1.5 last:pr-1.5")}>{x}</td>)}</tr>}
      </tbody>
    </table></div>
  );
}

/** Khối tổng tiền. Dòng cuối nổi bằng nét đậm và đường kẻ, không bằng cỡ chữ. */
export const Totals = ({ rows, className }: { rows: [string, string, number][]; className?: string }) => (
  <dl className={cn("keep w-full space-y-1.5 text-[13px] @md:w-80", className)}>{rows.map(([vi, en, n], i) => <div key={vi} className={cn("flex items-baseline justify-between gap-4", i === rows.length - 1 && "border-t-2 border-[#17483a] pt-2 font-bold")}><dt>{vi} <span className={cn("font-normal", grey)}>{en}</span></dt><dd className="whitespace-nowrap tabular-nums">{money(n)}</dd></div>)}</dl>
);

/** Ô ký tên: [Việt, Anh, tên in sẵn]. */
export const Signatures = ({ people, day, gap = "20mm", even }: { people: [string, string, string?][]; day?: boolean; gap?: string; even?: boolean }) => (
  <div className="keep mt-6">
    {day && <p className="mb-2 text-right text-[13px]">Ngày <Blank w="8mm" /> tháng <Blank w="8mm" /> năm <Blank w="12mm" /></p>}
    <div className="grid gap-6 text-center" style={{ gridTemplateColumns: `repeat(${people.length}, 1fr)` }}>{people.map(([vi, en, name]) => <div key={vi}><p className="font-bold">{vi}</p><p className={cn(!even && "text-[11px]", grey)}>{en ? `${en}` : "(Ký, ghi rõ họ tên)"}</p><p className="font-semibold" style={{ paddingTop: gap }}>{name || " "}</p></div>)}</div>
  </div>
);

export const Printed = () => <p className={cn("mt-5 text-[11px]", grey)}>In lúc {dateTime(new Date().toISOString())}</p>;

const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
/** Ngày Việt Nam (YYYY-MM-DD) của một mốc giờ. */
export const dayOf = (ts: string) => local.format(new Date(ts));

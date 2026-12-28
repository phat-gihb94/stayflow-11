import { Fragment, type ReactNode } from "react";
import { photoName } from "@/lib/paste";

/** Chữ đậm hoặc link trong một dòng. */
export const token = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/;
/** Chỉ nhận link http(s), mail, điện thoại và link trong trang; link kiểu khác hiện thành chữ thường. */
export const safe = (url: string) => /^(https?:\/\/|mailto:|tel:|\/(?!\/))/i.test(url);

function inline(text: string): ReactNode {
  return text.split(token).map((x, i) => {
    if (i % 2 === 0) return <Fragment key={i}>{x}</Fragment>;
    if (x.startsWith("**")) return <strong key={i} className="font-semibold">{x.slice(2, -2)}</strong>;
    const [, label, url] = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(x)!;
    return safe(url) ? <a key={i} href={url} {...(url.startsWith("http") && { target: "_blank", rel: "noreferrer" })} className="font-medium text-primary underline underline-offset-4">{label}</a> : <Fragment key={i}>{label}</Fragment>;
  });
}

export const BULLET = /^[-*•●▪‣–] +/, NUMBER = /^(\d+)[.)] +/;
/** Mỗi khối cách nhau một dòng trống. Tiêu đề và ảnh thì một dòng là một khối. */
export function blocks(text: string) {
  const out: string[][] = [];
  let open = false;
  const kindOf = (l: string) => (BULLET.test(l) ? "-" : NUMBER.test(l) ? "1" : l.startsWith("> ") ? ">" : "p");
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const l = raw.trim();
    if (!l) { open = false; continue; }
    if (/^#{2,3} |^!\[/.test(l) || photoName.test(l)) { out.push([l]); open = false; continue; }
    const last = out[out.length - 1];
    if (open && kindOf(last[0]) === kindOf(l)) last.push(l); else out.push([l]);
    open = true;
  }
  return out;
}

export interface Picture { id: string; small_id: string; width: number; height: number }
const h2 = "pt-6 text-2xl leading-snug font-bold tracking-[-0.01em] text-balance @2xl:text-[1.75rem]";
export const PHOTO = /^!\[([^\]]*)\]\(photo:([0-9a-f-]{36})\)$/i;

/** Ảnh nhỏ cho điện thoại, ảnh lớn cho màn hình rộng. Có sẵn kích thước nên chữ không nhảy khi ảnh hiện ra. */
export const Photo = ({ p, url, alt, eager, className }: { p: Picture; url: (id: string) => string; alt: string; eager?: boolean; className?: string }) => (
  <img src={url(p.id)} srcSet={p.width > SMALL ? `${url(p.small_id)} ${Math.round(p.width * Math.min(1, SMALL / Math.max(p.width, p.height)))}w, ${url(p.id)} ${p.width}w` : undefined} sizes="(min-width: 46rem) 44rem, 92vw" alt={alt} width={p.width} height={p.height} loading={eager ? "eager" : "lazy"} decoding="async" className={className} />
);
/** Cạnh dài của bản nhỏ, cùng số với smallPhoto ở service/room_details.go. */
const SMALL = 720;

/** Bài viết soạn trong quản lý. Dựng từng thẻ một, không chèn HTML của người viết, nên không chạy được mã lạ.
 *  missing: người viết thấy gì ở chỗ thiếu ảnh. Không truyền thì bỏ qua, khách không thấy ô trống. */
export function Article({ text, photo, photos = [], missing }: { text: string; photo: (id: string) => string; photos?: Picture[]; missing?: (line: string, name: string) => ReactNode }) {
  return (
    <div className="@container"><div className="space-y-5 text-[1.075rem] leading-[1.8] break-words">{blocks(text).map((b, i) => {
      const l = b[0];
      const img = PHOTO.exec(l);
      if (img) { const p = photos.find((x) => x.id === img[2]); const look = "mx-auto h-auto max-h-[80vh] max-w-full rounded-2xl bg-muted object-contain"; return <figure key={i} className="py-3">{p ? <Photo p={p} url={photo} alt={img[1]} className={look} /> : <img src={photo(img[2])} alt={img[1]} loading="lazy" className={look} />}{img[1] && <figcaption className="mt-3 text-center text-sm leading-relaxed text-muted-foreground">{img[1]}</figcaption>}</figure>; }
      if (l.startsWith("![") || photoName.test(l)) return missing ? <Fragment key={i}>{missing(l, /^!\[([^\]]*)/.exec(l)?.[1] ?? l)}</Fragment> : null;
      if (l.startsWith("### ")) return <h3 key={i} className="pt-3 text-xl leading-snug font-semibold">{inline(l.slice(4))}</h3>;
      if (l.startsWith("## ")) return <h2 key={i} className={h2}>{inline(l.slice(3))}</h2>;
      if (BULLET.test(l)) return <ul key={i} className="list-disc space-y-2 pl-6 marker:text-primary">{b.map((x, j) => <li key={j} className="pl-1">{inline(x.replace(BULLET, ""))}</li>)}</ul>;
      // Một dòng đánh số đứng riêng là tên mục ("1. Kiểm tra hồ sơ"), không phải danh sách.
      if (NUMBER.test(l) && b.length === 1 && l.length < 140) return <h2 key={i} className={h2}>{inline(l.replace(/\*\*/g, ""))}</h2>;
      if (NUMBER.test(l)) return <ol key={i} start={Number(NUMBER.exec(l)![1])} className="list-decimal space-y-2 pl-7 marker:font-semibold marker:text-primary">{b.map((x, j) => <li key={j} className="pl-1">{inline(x.replace(NUMBER, ""))}</li>)}</ol>;
      if (l.startsWith("> ")) return <blockquote key={i} className="rounded-2xl bg-accent px-6 py-5 text-lg text-accent-foreground">{b.map((x, j) => <p key={j}>{inline(x.slice(2))}</p>)}</blockquote>;
      return <div key={i} className="space-y-3">{b.map((x, j) => <p key={j}>{inline(x)}</p>)}</div>;
    })}</div></div>
  );
}

/** Đầu bài và nội dung, dùng chung cho trang khách và khung xem trước để hai nơi luôn giống nhau. */
export function PostView({ title, excerpt, date, cover, body, photo, photos, missing, noCover }: { title: ReactNode; excerpt?: string; date?: ReactNode; cover?: Picture | null; body: string; photo: (id: string) => string; photos?: Picture[]; missing?: (line: string, name: string) => ReactNode; noCover?: ReactNode }) {
  return (
    <div className="@container">
      <h1 className="text-[1.9rem] leading-[1.2] font-bold tracking-[-0.02em] text-balance @2xl:text-[2.75rem] @2xl:leading-[1.15]">{title}</h1>
      {date && <div className="mt-4 text-muted-foreground tabular-nums">{date}</div>}
      {excerpt && <p className="mt-6 text-lg leading-relaxed font-medium @2xl:text-xl">{excerpt}</p>}
      {/* Ảnh bìa đã nằm trong bài thì không hiện hai lần. */}
      {cover && !body.includes(cover.id) ? <Photo p={cover} url={photo} alt={typeof title === "string" ? title : ""} eager className="mt-8 aspect-[3/2] w-full rounded-2xl bg-muted object-cover" /> : noCover}
      <div className="mt-8"><Article text={body} photo={photo} photos={photos} missing={missing} /></div>
    </div>
  );
}

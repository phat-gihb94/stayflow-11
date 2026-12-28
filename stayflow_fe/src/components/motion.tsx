import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Hiện dần khi cuộn tới. Nội dung đã nằm trong màn hình lúc mở trang thì để nguyên, máy chọn giảm chuyển động cũng vậy.
 * kind="photo": ảnh mở ra từ giữa. delay tính bằng mili giây, để các mục cạnh nhau hiện lần lượt.
 */
export function Reveal({ as: Tag = "div", kind = "text", delay = 0, className, children }: { as?: "div" | "li" | "section"; kind?: "text" | "photo"; delay?: number; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || calm() || el.getBoundingClientRect().top < innerHeight * 0.92) return;
    el.dataset.reveal = "wait";
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.reveal = "in"; o.disconnect(); } }, { rootMargin: "0px 0px -8% 0px" });
    o.observe(el);
    return () => { o.disconnect(); delete el.dataset.reveal; };
  }, []);
  return <Tag ref={ref as never} data-kind={kind} style={{ "--delay": `${delay}ms` } as CSSProperties} className={className}>{children}</Tag>;
}

export interface Scene { src: string; srcSet?: string; mobile?: string; alt: string }

const round = "flex size-11 items-center justify-center rounded-full border border-white/60 bg-black/35 text-white outline-none backdrop-blur-sm transition-colors hover:bg-white hover:text-[#12202f] focus-visible:ring-[3px] focus-visible:ring-white active:scale-95 [&_svg]:size-5";
const Arrows = ({ go, prev, next }: { go: (step: number) => void; prev: string; next: string }) => <><button type="button" aria-label={prev} className={round} onClick={() => go(-1)}><IconChevronLeft /></button><button type="button" aria-label={next} className={round} onClick={() => go(1)}><IconChevronRight /></button></>;
const Shot = ({ s, sizes, first = true, eager, className, onLoad }: { s: Scene; sizes?: string; first?: boolean; eager?: boolean; className?: string; onLoad?: () => void }) => <img src={s.src} srcSet={s.srcSet} sizes={s.srcSet && sizes} alt={s.alt} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? (first ? "high" : "low") : undefined} draggable={false} onLoad={onLoad} className={cn("size-full object-cover", className)} />;

/** Rê chuột vào thì ảnh tự đổi, rời chuột thì đứng lại. Điện thoại và bàn phím: chạm hoặc bấm để xem ảnh tiếp. */
export function HoverPhotos({ scenes, sizes, label }: { scenes: Scene[]; sizes?: string; label: string }) {
  const [at, setAt] = useState(0);
  const [on, setOn] = useState(false);
  const [used, setUsed] = useState(false); // các ảnh sau chỉ tải khi có người xem tới
  const many = scenes.length > 1;
  const step = () => setAt((i) => (i + 1) % scenes.length);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(step, 1500);
    return () => clearInterval(t);
  });
  return (
    <div className="absolute inset-0">
      {scenes.map((s, i) => (i === 0 || used) && <div key={s.src} aria-hidden={i !== at} className={cn("absolute inset-0 transition-opacity duration-500", i === at ? "opacity-100" : "opacity-0")}><Shot s={s} sizes={sizes} eager={i > 0} first={false} /></div>)}
      {many && <button type="button" aria-label={label} className="absolute inset-0 cursor-pointer rounded-[inherit] outline-none focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-inset"
        onPointerEnter={(e) => { if (e.pointerType !== "mouse") return; setUsed(true); if (!calm()) { step(); setOn(true); } }} onPointerLeave={() => setOn(false)} onFocus={() => setUsed(true)} onClick={() => { setUsed(true); step(); }} />}
      {many && <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center gap-1.5">{scenes.map((s, i) => <i key={s.src} className={cn("size-2 rounded-full bg-white shadow-[0_0_4px_rgb(0_0_0/.5)] transition-opacity duration-300", i !== at && "opacity-50")} />)}</span>}
    </div>
  );
}

/** Bấm lùi, tới hoặc vuốt ngang để xem ảnh. */
export function Slider({ scenes, sizes, eager, controls, text }: { scenes: Scene[]; sizes?: string; eager?: boolean; controls?: string; text: { prev: string; next: string } }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (step: number) => { const el = track.current; if (el) el.scrollTo({ left: ((at + step + scenes.length) % scenes.length) * el.clientWidth, behavior: calm() ? "auto" : "smooth" }); };
  return (
    <div className="absolute inset-0">
      <div ref={track} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))} className="flex size-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
        {scenes.map((s, i) => <div key={s.src} className="h-full w-full shrink-0 snap-start snap-always"><Shot s={s} sizes={sizes} eager={eager && i === 0} /></div>)}
      </div>
      {scenes.length > 1 && <div className={cn("absolute flex items-center gap-2", controls ?? "right-4 bottom-4")}><span className="mr-1 rounded-full bg-black/35 px-3 py-1 text-sm font-medium text-white tabular-nums backdrop-blur-sm">{at + 1} / {scenes.length}</span><Arrows go={go} {...text} /></div>}
    </div>
  );
}

/**
 * Ảnh lớn đầu trang. Các ảnh sau xếp thành thẻ nhỏ, tới lượt ảnh nào thì thẻ đó mở ra thành cả khung.
 * Tự đổi hết một vòng rồi đứng lại; rê chuột vào thẻ, hoặc khách đã tự bấm, thì cũng thôi tự đổi.
 * Trả về hai mảnh rời vì ảnh nằm dưới cùng còn thẻ nằm theo bố cục của trang.
 */
export function useHeroPhotos(scenes: Scene[], text: { prev: string; next: string; photo: (n: number) => string }, note?: string, seconds = 4.5) {
  const box = useRef<HTMLDivElement>(null), deck = useRef<HTMLDivElement>(null);
  const [{ now, last, from, dir }, setState] = useState({ now: 0, last: -1, from: "", dir: 1 });
  const [ready, setReady] = useState(false);
  const [auto, setAuto] = useState(() => !calm());
  const [held, setHeld] = useState(false);
  const n = scenes.length, many = n > 1;
  const order = scenes.map((_, i) => (now + 1 + i) % n).slice(0, n - 1);
  function open(i: number, d: number) {
    const cards = [...(deck.current?.children ?? [])].filter((x) => x.clientWidth), card = cards.find((x) => x.getAttribute("data-photo") === String(i)) ?? cards.at(-1);
    const b = box.current?.getBoundingClientRect(), r = card?.getBoundingClientRect();
    setState({ now: i, last: now, dir: d, from: b && r ? `inset(${r.top - b.top}px ${b.right - r.right}px ${b.bottom - r.bottom}px ${r.left - b.left}px round 1rem)` : "inset(50%)" });
  }
  const go = (d: number) => { setAuto(false); open((now + d + n) % n, d); };
  useEffect(() => {
    if (!many || !ready || !auto || held) return;
    const t = setInterval(() => {
      const b = box.current?.getBoundingClientRect();
      if (document.hidden || !b || b.bottom < innerHeight * 0.3) return;
      if (now === n - 1) setAuto(false);
      open((now + 1) % n, 1);
    }, seconds * 1000);
    return () => clearInterval(t);
  });
  const backdrop = (
    <div ref={box} className="absolute inset-0 overflow-hidden">
      {scenes.map((s, i) => (i === 0 || ready) && (
        <picture key={s.src} style={{ "--from": from } as CSSProperties} className={cn("absolute inset-0", i === now ? cn("z-[2]", last >= 0 && "hero-open") : i === last ? "z-[1]" : "invisible")}>
          {s.mobile && <source media="(max-width: 767px)" srcSet={s.mobile} />}
          <Shot s={s} sizes="100vw" eager first={i === 0} onLoad={i === 0 ? () => setReady(true) : undefined} />
        </picture>))}
    </div>);
  const controls = many && ready && (
    <div onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} className="flex flex-col items-end gap-4 text-white max-md:w-full max-md:flex-row-reverse max-md:items-end max-md:justify-between">
      <div ref={deck} className="flex gap-3">
        {order.map((i, k) => (
          <button key={`${now}-${i}`} type="button" tabIndex={-1} data-photo={i} aria-label={text.photo(i + 1)} onClick={() => { setAuto(false); open(i, 1); }} style={{ "--shift": `${dir * 100}%`, "--k": k } as CSSProperties}
            className={cn("hero-card h-20 w-15 overflow-hidden rounded-xl border-2 border-white/80 shadow-[0_12px_30px_-8px_rgb(0_0_0/.6)] transition-[translate,border-color] duration-300 hover:-translate-y-1.5 hover:border-white md:h-40 md:w-28 md:rounded-2xl", k > 1 && "max-lg:hidden")}>
            <img src={scenes[i].mobile ?? scenes[i].src} srcSet={scenes[i].srcSet} sizes={scenes[i].srcSet && "112px"} alt="" draggable={false} className="size-full object-cover" />
          </button>))}
      </div>
      <div className="flex gap-2.5 max-md:flex-col md:items-center">{note && <span className="w-fit rounded-md bg-black/60 px-2 py-0.5 text-xs md:mr-2">{note}</span>}<div className="flex items-center gap-2.5"><span className="mr-1.5 text-lg font-semibold tabular-nums drop-shadow">{now + 1}<span className="font-normal opacity-75"> / {n}</span></span><Arrows go={go} prev={text.prev} next={text.next} /></div></div>
    </div>);
  return { backdrop, controls };
}

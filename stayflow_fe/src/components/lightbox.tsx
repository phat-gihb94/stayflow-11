import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import { Dialog as Radix } from "radix-ui";
import { useRef } from "react";

export interface Slide { src: string; alt: string; caption?: string; small?: string; badge?: string }
export interface LightboxText { close: string; prev: string; next: string; enlarge: string }
const vi: LightboxText = { close: "Đóng", prev: "Ảnh trước", next: "Ảnh sau", enlarge: "Phóng to" };
const button = "flex size-11 items-center justify-center rounded-full bg-black/60 text-white outline-none hover:bg-black/80 focus-visible:ring-[3px] focus-visible:ring-white/70";

/** Xem ảnh toàn màn hình. Phím mũi tên hoặc vuốt để chuyển, Esc để đóng. at = null là đang đóng. */
export function Lightbox({ slides, at, onAt, text = vi }: { slides: Slide[]; at: number | null; onAt: (at: number | null) => void; text?: LightboxText }) {
  const start = useRef<number | null>(null);
  const slide = at === null ? undefined : slides[at];
  const many = slides.length > 1;
  const go = (step: number) => { if (at !== null && many) onAt((at + step + slides.length) % slides.length); };
  return (
    <Radix.Root open={slide !== undefined} onOpenChange={(o) => !o && onAt(null)}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-50 bg-black/90" />
        <Radix.Content aria-describedby={undefined} className="fixed inset-0 z-50 flex flex-col text-white outline-none"
          onKeyDown={(e) => { if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1); }}
          onTouchStart={(e) => { start.current = e.touches.length === 1 ? e.touches[0].clientX : null; }}
          onTouchEnd={(e) => { const x = start.current; start.current = null; if (x === null) return; const d = e.changedTouches[0].clientX - x; if (Math.abs(d) > 50) go(d > 0 ? -1 : 1); }}>
          {slide && <>
            <div className="flex items-center gap-3 p-3 pl-5"><Radix.Title className="min-w-0 flex-1 truncate text-sm font-medium">{slide.alt}{slide.badge && <span className="ml-3 rounded bg-white/20 px-2 py-0.5 text-xs font-normal">{slide.badge}</span>}</Radix.Title>{many && <span className="text-sm tabular-nums">{at! + 1} / {slides.length}</span>}<Radix.Close className={button} aria-label={text.close}><IconX /></Radix.Close></div>
            <div className="relative min-h-0 flex-1 px-3 pb-3" onClick={(e) => { if (e.target === e.currentTarget) onAt(null); }}>
              <img key={slide.src} src={slide.src} alt={slide.alt} className="pointer-events-none size-full object-contain select-none" />
              {many && <><button type="button" className={`${button} absolute top-1/2 left-3 -translate-y-1/2`} aria-label={text.prev} onClick={() => go(-1)}><IconChevronLeft /></button><button type="button" className={`${button} absolute top-1/2 right-3 -translate-y-1/2`} aria-label={text.next} onClick={() => go(1)}><IconChevronRight /></button></>}
            </div>
            {slide.caption && <p className="px-5 pb-5 text-center text-sm text-white/85">{slide.caption}</p>}
            {many && <ul className="flex shrink-0 gap-2 overflow-x-auto px-3 pb-4 sm:justify-center">{slides.map((s, i) => <li key={s.src}><button type="button" aria-label={`${i + 1}. ${s.alt}`} aria-current={i === at} ref={i === at ? (e) => e?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined} onClick={() => onAt(i)} className="block h-14 w-20 overflow-hidden rounded-md opacity-55 outline-none hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-white/70 aria-current:opacity-100 aria-current:ring-2 aria-current:ring-white"><img src={s.small ?? s.src} alt="" loading="lazy" className="size-full object-cover" /></button></li>)}</ul>}
          </>}
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

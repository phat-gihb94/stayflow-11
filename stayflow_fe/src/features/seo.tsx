import { IconPhoto } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { FieldInput, type Values } from "@/components/fields";
import { useApi } from "@/features/useApi";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PublicInfo, Room } from "@/types";

export type Lang = "vi" | "en";
export const languages: Lang[] = ["vi", "en"];
export const langName: Record<Lang, string> = { vi: "Tiếng Việt", en: "Tiếng Anh" };
/** Dùng giữa câu: "Mô tả, tiếng Việt". */
export const inLang: Record<Lang, string> = { vi: "tiếng Việt", en: "tiếng Anh" };
/** Google không công bố giới hạn cứng, đây là độ dài thường hiện trọn. */
const TITLE = 60, DESCRIPTION = 160;

export const useSiteInfo = () => useApi<PublicInfo>("/public/property").data;
export const siteBase = (url?: string) => (url || window.location.origin).replace(/\/+$/, "");

function counter(text: string, ideal: number, note: string): ReactNode {
  const n = [...text].length;
  return <span className={cn("flex flex-wrap justify-between gap-x-3", n > ideal && "text-[var(--st-dirty)]")}><span>{n > ideal ? "Dài quá, Google có thể cắt phần cuối." : note}</span><span className="ml-auto tabular-nums">{n} / {ideal} ký tự</span></span>;
}

/** Cắt giống máy chủ (internal/web), để bản xem trước đúng với trang thật. */
function shorten(text: string) {
  const all = [...text.split(/\s+/).filter(Boolean).join(" ")];
  if (all.length <= DESCRIPTION) return all.join("");
  const cut = all.slice(0, DESCRIPTION - 3).join("");
  const at = cut.lastIndexOf(" ");
  return `${at > 0 ? cut.slice(0, at) : cut}…`;
}
const clip = (text: string, max: number) => ([...text].length > max ? `${[...text].slice(0, max - 1).join("").trimEnd()}…` : text);

/** Tiêu đề và mô tả máy chủ tự ghép khi để trống ô SEO của phòng. */
export function roomDefaults(r: Room, lang: Lang, typeEn: string, property: string, description: string) {
  const heading = lang === "vi" ? `${r.room_type}, phòng ${r.room_number}` : `${typeEn || r.room_type}, room ${r.room_number}`;
  const facts = lang === "vi" ? `${r.area_m2} m², tối đa ${r.max_guests} người, từ ${money(r.daily_price)} một đêm` : `${r.area_m2} m², up to ${r.max_guests} guests, from ${money(r.daily_price)} per night`;
  return { title: `${heading} | ${property}`, description: shorten(`${facts}. ${description}`) };
}
export const homeDefaults = (lang: Lang, property: string, intro: string, prices: number[]) => ({
  title: property + (lang === "vi" ? ", căn hộ cho thuê theo đêm và theo tháng" : ", serviced apartments by the night or month"), description: shorten(intro) || (prices.length ? (lang === "vi" ? `${prices.length} phòng khép kín, từ ${money(Math.min(...prices))} một đêm.` : `${prices.length} private apartments from ${money(Math.min(...prices))} per night.`) : ""),
});

export function GooglePreview({ url, site, title, description }: { url: string; site: string; title: string; description: string }) {
  const at = URL.canParse(url) ? new URL(url) : new URL(window.location.origin);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 text-xs text-muted-foreground">Trên Google sẽ hiện gần giống thế này</figcaption>
      <div className="rounded-lg bg-muted/60 p-4 dark:bg-muted">
        <div className="flex items-center gap-2.5"><img src="/icon.svg" alt="" className="size-7 rounded-full" /><p className="min-w-0 text-xs leading-tight"><span className="block truncate text-sm">{site}</span><span className="block truncate text-muted-foreground">{at.host}{at.pathname.split("/").filter(Boolean).map((x) => ` › ${x}`).join("")}</span></p></div>
        <p className="mt-2 text-lg leading-snug break-words text-[#1a0dab] dark:text-[#a8c7fa]">{clip(title, TITLE)}</p>
        <p className="mt-1 text-sm leading-relaxed break-words text-muted-foreground">{clip(description, DESCRIPTION) || "Chưa có mô tả. Google sẽ tự lấy một đoạn trong trang."}</p>
      </div>
    </figure>
  );
}

export function ShareCard({ image, host, title, description }: { image?: string; host: string; title: string; description: string }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1.5 text-xs text-muted-foreground">Khi gửi link qua Zalo, Facebook</figcaption>
      <div className="max-w-md overflow-hidden rounded-lg border">
        {image ? <img src={image} alt="" className="aspect-[1.91/1] w-full object-cover" /> : <div className="flex aspect-[1.91/1] flex-col items-center justify-center gap-2 bg-muted text-sm text-muted-foreground"><IconPhoto className="size-7" />Chưa chọn ảnh bìa</div>}
        <div className="bg-muted/60 px-4 py-3 dark:bg-muted"><p className="truncate text-xs text-muted-foreground">{host}</p><p className="mt-0.5 line-clamp-2 font-semibold break-words">{title}</p><p className="mt-0.5 line-clamp-2 text-sm break-words text-muted-foreground">{description}</p></div>
      </div>
    </figure>
  );
}

/** Hai ô SEO của một thứ tiếng, dùng chung cho trang giới thiệu và từng phòng. */
export function SeoFields({ lang, values, set, errors, auto }: { lang: Lang; values: Values; set: (p: Values) => void; errors: Record<string, string>; auto: { title: string; description: string } }) {
  const title = `seo_title_${lang}`, description = `seo_description_${lang}`;
  return (
    <div className="grid grid-cols-2 gap-4">
      <FieldInput field={{ name: title, label: `Tiêu đề, ${inLang[lang]}`, placeholder: auto.title, hint: counter(values[title], TITLE, "Để trống thì tự ghép.") }} values={values} set={set} error={errors[title]} />
      <FieldInput field={{ name: description, label: `Mô tả, ${inLang[lang]}`, type: "textarea", placeholder: auto.description, hint: counter(values[description], DESCRIPTION, "Để trống thì lấy từ phần giới thiệu.") }} values={values} set={set} error={errors[description]} />
    </div>
  );
}

import { words } from "@/lib/i18n-words";

export const langs = ["vi", "en", "ko", "zh", "es", "ru"] as const;
export type Lang = (typeof langs)[number];
export type Texts = Partial<Record<string, string>>;
/** Tên thứ tiếng và tên nước, viết bằng chính thứ tiếng đó để khách nhận ra. */
export const langNames: Record<Lang, { country: string; language: string; html: string }> = {
  vi: { country: "Việt Nam", language: "Tiếng Việt", html: "vi" }, en: { country: "United Kingdom", language: "English", html: "en" }, ko: { country: "대한민국", language: "한국어", html: "ko" },
  zh: { country: "中国", language: "中文", html: "zh-Hans" }, es: { country: "España", language: "Español", html: "es" }, ru: { country: "Россия", language: "Русский", html: "ru" },
};

/** Mỗi thứ tiếng có địa chỉ riêng (/ko, /ko/rooms/p201), tiếng Việt ở / và /phong/p201. */
export function langOf(pathname: string): Lang {
  const l = /^\/([a-z]{2})(?=\/|$)/.exec(pathname)?.[1];
  return l && l !== "vi" && (langs as readonly string[]).includes(l) ? (l as Lang) : "vi";
}
export const homePath = (l: Lang) => (l === "vi" ? "/" : `/${l}`);
export const roomPath = (l: Lang, slug: string) => (l === "vi" ? `/phong/${slug}` : `/${l}/rooms/${slug}`);

export type PageKey = "about" | "faq" | "blog";
const viPages: Record<PageKey, string> = { about: "ve-chung-toi", faq: "cau-hoi-thuong-gap", blog: "blog" };
export const pageKeys = Object.keys(viPages) as PageKey[];
/** Cùng địa chỉ với máy chủ (internal/web): /ve-chung-toi, /ko/about, /blog/ten-bai, /ko/blog/ten-bai. */
export const pagePath = (l: Lang, key: PageKey, slug?: string) => (l === "vi" ? `/${viPages[key]}` : `/${l}/${key}`) + (slug ? `/${slug}` : "");
/** Trang đang mở, ở thứ tiếng khác. */
export function samePage(l: Lang, pathname: string) {
  const [first, second] = pathname.split("/").filter(Boolean).slice(langOf(pathname) === "vi" ? 0 : 1);
  if (first === "phong" || first === "rooms") return roomPath(l, second);
  const key = pageKeys.find((k) => k === first || viPages[k] === first);
  return key ? pagePath(l, key, second) : homePath(l);
}

/** Thứ tiếng của trang đang mở. Trang /stay không có trong địa chỉ thì theo thẻ html. */
export function currentLang(): Lang {
  const l = langOf(location.pathname);
  return l === "vi" && document.documentElement.lang === "en" && location.pathname === "/stay" ? "en" : l;
}

export type Vars = Record<string, string | number>;
/** Dịch một câu có sẵn trong code. Câu chưa có bản dịch thì dùng tiếng Anh. */
export function say(l: Lang, vi: string, en: string, vars?: Vars) {
  const s = l === "vi" ? vi : l === "en" ? en : (words[en]?.[langs.indexOf(l) - 2] ?? en);
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => String(vars[k] ?? m)) : s;
}
/** Chọn câu lấy từ cơ sở dữ liệu: bản dịch, rồi tiếng Anh, rồi tiếng Việt. */
export const pickText = (l: Lang, vi: string, en: string, i18n?: Texts) => (l === "vi" ? vi : (l !== "en" && i18n?.[l]) || en || vi);

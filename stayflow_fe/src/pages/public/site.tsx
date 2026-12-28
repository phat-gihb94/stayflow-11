import { IconBrandAirbnb, IconBrandTiktokFilled, IconBrandYoutubeFilled, IconChevronDown, IconMail, IconMapPin, IconMenu2, IconPhone, type Icon } from "@tabler/icons-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { Flag } from "@/components/flag";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { calm } from "@/components/motion";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useApi } from "@/features/useApi";
import { homePath, langNames, langOf, pagePath, pickText, roomPath, samePage, say, type PageKey, type Lang, type Texts, type Vars } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { PublicInfo, PublicLink, PublicName, PublicRoom } from "@/types";

/** Mỗi thứ tiếng nằm ở địa chỉ riêng, để Google lập chỉ mục riêng. `t` cho câu có sẵn trong code, `db` và `name` cho nội dung lấy từ cơ sở dữ liệu. */
export function useLang() {
  const lang = langOf(useLocation().pathname);
  return {
    lang, home: homePath(lang), room: (slug: string) => roomPath(lang, slug), page: (key: PageKey, slug?: string) => pagePath(lang, key, slug), t: (vi: string, en: string, vars?: Vars) => say(lang, vi, en, vars),
    db: (vi: string, en: string, i18n?: Texts) => pickText(lang, vi, en, i18n), name: (n: PublicName) => pickText(lang, n.vi, n.en, n.i18n),
  };
}
/** Tiêu đề của một phần, dùng chung để các trang công khai cùng một cỡ chữ. */
export const h2 = "text-4xl font-bold tracking-[-0.02em] text-balance md:text-5xl";
export const photoUrl = (id: string) => `/api/v1/public/photos/${id}`;
export const useProperty = () => useApi<PublicInfo>("/public/property");
export const usePublicRooms = () => useApi<PublicRoom[]>("/public/rooms");
export const vnd = (n: number) => `${new Intl.NumberFormat("vi-VN").format(n)} ₫`;

/** Tiêu đề khi chuyển trang bằng JavaScript. Thẻ SEO đầy đủ do máy chủ viết sẵn, xem stayflow_be/internal/web. */
export function useHead(title: string | undefined, lang: Lang) {
  useEffect(() => {
    if (title) document.title = title;
    document.documentElement.lang = langNames[lang].html;
    return () => { document.documentElement.lang = "vi"; };
  }, [title, lang]);
}

export const contacts = (p?: PublicInfo) => ({ phone: p?.phone.replace(/[^\d+]/g, "") ?? "", zalo: (p?.zalo || p?.phone || "").replace(/\D/g, "") });

/** Tới một phần của trang mà không để lại dấu # trên thanh địa chỉ. Trang đang mở không có phần đó thì về trang đầu rồi cuộn tới. */
export function SectionLink({ to, here, children, ...rest }: { to: string; here?: boolean } & Omit<React.ComponentProps<typeof Link>, "to">) {
  const { home } = useLang();
  const { pathname } = useLocation();
  return <Link {...rest} to={here ? pathname : home} replace={here || pathname === home} state={{ section: to }}>{children}</Link>;
}

function useSections() {
  const { pathname, search, hash, state, key } = useLocation();
  const type = useNavigationType();
  const navigate = useNavigate();
  const { data } = useProperty();
  const { isLoading } = usePublicRooms();
  const ready = Boolean(data) && !isLoading;
  const section = (state as { section?: string } | null)?.section;
  // Link cũ còn dấu # vẫn dùng được, chỉ dọn lại địa chỉ.
  useEffect(() => { if (hash) navigate(pathname + search, { replace: true, state: { section: hash.slice(1) } }); }, [hash, pathname, search, navigate]);
  useEffect(() => { if (ready && section && type !== "POP") document.getElementById(section)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" }); }, [ready, section, type, key]);
  useEffect(() => { if (!section && type === "PUSH") scrollTo({ top: 0, behavior: "instant" }); }, [pathname, section, type]);
}

/** over: nằm đè lên ảnh đầu trang, cuộn qua thì thành thanh cố định. ask: trang này có sẵn biểu mẫu hỏi phòng. */
export function Header({ over, ask }: { over?: boolean; ask?: boolean }) {
  const { data: p } = useProperty();
  const { t, home, page } = useLang();
  const { pathname } = useLocation();
  const [past, setPast] = useState(false);
  const [open, setOpen] = useState(false);
  useSections();
  useEffect(() => {
    if (!over) return;
    const check = () => setPast(scrollY > innerHeight * 0.6);
    check();
    addEventListener("scroll", check, { passive: true });
    return () => removeEventListener("scroll", check);
  }, [over]);
  const pages: [string, PageKey][] = [[t("Về chúng tôi", "About us"), "about"], ...(p?.faqs.length ? [[t("Hỏi đáp", "FAQ"), "faq"] as [string, PageKey]] : []), ...(p?.has_posts ? [[t("Blog", "Blog"), "blog"] as [string, PageKey]] : [])];
  const nav = (className: string) => <>
    {[[t("Phòng và giá", "Rooms"), "phong"], [t("Cách thuê", "Ways to stay"), "cach-thue"]].map(([label, to]) => <SectionLink key={to} to={to} className={className} onClick={() => setOpen(false)}>{label}</SectionLink>)}
    {pages.map(([label, key]) => <Link key={key} to={page(key)} aria-current={pathname.startsWith(page(key)) ? "page" : undefined} className={className} onClick={() => setOpen(false)}>{label}</Link>)}
    <SectionLink to="lien-he" here={ask} className={className} onClick={() => setOpen(false)}>{t("Liên hệ", "Contact")}</SectionLink></>;
  return (
    <header className={cn("inset-x-0 top-0 z-40 w-full", !over ? "sticky border-b bg-background/95 backdrop-blur" : past ? "drop fixed border-b bg-background/95 text-foreground backdrop-blur" : "absolute text-white")}>
      <div className={cn("mx-auto flex max-w-7xl items-center gap-1 px-4 md:px-8", over && !past ? "h-20" : "h-16")}>
        <Link to={home} className="mr-auto flex min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight"><img src="/icon.svg" alt="" width="36" height="36" className="size-9" /><span className="truncate">{p?.name}</span></Link>
        <nav aria-label={t("Các phần của trang", "Page sections")} className="mr-3 hidden gap-6 text-[0.95rem] font-medium xl:flex">{nav("relative py-1.5 whitespace-nowrap outline-none after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:origin-left after:scale-x-0 after:bg-current after:transition-transform after:duration-300 hover:after:scale-x-100 focus-visible:after:scale-x-100 aria-[current=page]:after:scale-x-100")}</nav>
        <Languages />
        <ThemeToggle label={t("Đổi giao diện sáng, tối", "Switch light or dark")} />
        <Button className="ml-2 hidden sm:inline-flex" asChild><SectionLink to="lien-he" here={ask}>{t("Hỏi đặt phòng", "Ask to book")}</SectionLink></Button>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild><Button size="icon" variant="ghost" className="xl:hidden" aria-label={t("Mở menu", "Open menu")}><IconMenu2 className="size-5.5" /></Button></SheetTrigger>
          <SheetContent className="w-72" onCloseAutoFocus={(e) => e.preventDefault()}>
            <SheetHeader><SheetTitle>{p?.name}</SheetTitle><SheetDescription className="sr-only">{t("Các phần của trang", "Page sections")}</SheetDescription></SheetHeader>
            <nav className="flex flex-col px-4 text-lg font-medium">{nav("border-b py-3.5 outline-none focus-visible:underline aria-[current=page]:text-primary")}</nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}

function Languages() {
  const { data: p } = useProperty();
  const { t, lang } = useLang();
  const { pathname } = useLocation();
  const items = (p?.languages ?? []).filter((l): l is { code: Lang; country: string } => l.code in langNames);
  if (items.length < 2) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button variant="ghost" className="gap-2 px-2.5" aria-label={`${t("Chọn ngôn ngữ", "Choose language")}: ${langNames[lang].language}`}><Flag country={items.find((l) => l.code === lang)?.country ?? ""} /><span className="max-sm:hidden">{langNames[lang].language}</span><IconChevronDown aria-hidden className="size-4 opacity-70" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 p-1.5">{items.map((l) => (
        <DropdownMenuItem key={l.code} asChild className={cn("min-h-11 gap-3 px-2.5", l.code === lang && "bg-accent")}>
          <Link to={samePage(l.code, pathname)} hrefLang={langNames[l.code].html} lang={langNames[l.code].html} aria-current={l.code === lang ? "true" : undefined}><Flag country={l.country} className="h-5 w-[1.875rem]" /><span className="flex-1 font-medium">{langNames[l.code].country}</span><span className="text-sm text-muted-foreground">{langNames[l.code].language}</span></Link>
        </DropdownMenuItem>))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const Mark = ({ d, box = "0 0 24 24", className }: { d: string; box?: string; className?: string }) => <svg viewBox={box} fill="currentColor" aria-hidden className={cn("size-6", className)}><path d={d} /></svg>;
const Facebook = ({ className }: { className?: string }) => <Mark className={className} d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z" />;
const Zalo = ({ className }: { className?: string }) => <Mark className={cn("size-8", className)} d="M12.49 10.2722v-.4496h1.3467v6.3218h-.7704a.576.576 0 01-.5763-.5729l-.0006.0005a3.273 3.273 0 01-1.9372.6321c-1.8138 0-3.2844-1.4697-3.2844-3.2823 0-1.8125 1.4706-3.2822 3.2844-3.2822a3.273 3.273 0 011.9372.6321l.0006.0005zM6.9188 7.7896v.205c0 .3823-.051.6944-.2995 1.0605l-.03.0343c-.0542.0615-.1815.206-.2421.2843L2.024 14.8h4.8948v.7682a.5764.5764 0 01-.5767.5761H0v-.3622c0-.4436.1102-.6414.2495-.8476L4.8582 9.23H.1922V7.7896h6.7266zm8.5513 8.3548a.4805.4805 0 01-.4803-.4798v-7.875h1.4416v8.3548H15.47zM20.6934 9.6C22.52 9.6 24 11.0807 24 12.9044c0 1.8252-1.4801 3.306-3.3066 3.306-1.8264 0-3.3066-1.4808-3.3066-3.306 0-1.8237 1.4802-3.3044 3.3066-3.3044zm-10.1412 5.253c1.0675 0 1.9324-.8645 1.9324-1.9312 0-1.065-.865-1.9295-1.9324-1.9295s-1.9324.8644-1.9324 1.9295c0 1.0667.865 1.9312 1.9324 1.9312zm10.1412-.0033c1.0737 0 1.945-.8707 1.945-1.9453 0-1.073-.8713-1.9436-1.945-1.9436-1.0753 0-1.945.8706-1.945 1.9436 0 1.0746.8697 1.9453 1.945 1.9453z" />;
const Instagram = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.200" aria-hidden className={cn("size-6", className)}><rect x="2" y="2" width="20" height="20" rx="6" /><circle cx="12" cy="12" r="4.700" /><circle cx="17.600" cy="6.400" r=".9" fill="currentColor" stroke="none" /></svg>;

const socialIcons: Record<string, Icon | typeof Zalo> = { facebook: Facebook, instagram: Instagram, tiktok: IconBrandTiktokFilled, youtube: IconBrandYoutubeFilled, zalo: Zalo };

/** Tên kênh viết theo cách nhận diện của từng hãng; kênh lạ thì hiện chữ thường. */
function Channel({ c }: { c: PublicLink }) {
  if (c.icon === "airbnb") return <span className="flex items-center gap-1.5 text-xl font-bold tracking-tight text-[#e0294f] dark:text-[#ff6b87]"><IconBrandAirbnb className="size-7" stroke={2} />airbnb</span>;
  if (c.icon === "booking") return <span className="text-xl font-bold tracking-tight text-[#003b95] dark:text-[#8fb6ff]">Booking<span className="text-[#0b7fd6] dark:text-[#5fb8ff]">.com</span></span>;
  if (c.icon === "agoda") return <span className="flex flex-col items-center text-xl leading-none font-semibold tracking-tight"><span>agoda</span><span className="mt-1 flex gap-[3px]" aria-hidden>{["#e12d2d", "#f5a623", "#3fae49", "#7a4bb0", "#2f9ee0"].map((x) => <i key={x} className="size-1.5 rounded-full" style={{ background: x }} />)}</span></span>;
  return <span className="text-lg font-semibold">{c.name}</span>;
}
/** Chưa điền link trong Danh mục thì chỉ hiện logo, không bấm được. */
const MaybeLink = ({ url, label, className, children }: { url: string; label: string; className?: string; children: ReactNode }) => (url ? <a href={url} target="_blank" rel="noreferrer" aria-label={label} className={cn(className, "transition-opacity hover:opacity-70")}>{children}</a> : <span role="img" aria-label={label} className={className}>{children}</span>);

export const Channels = ({ items, className }: { items: PublicLink[]; className?: string }) => <ul className={cn("flex flex-wrap items-center gap-x-9 gap-y-4", className)}>{items.map((c) => <li key={c.name}><MaybeLink url={c.url} label={c.name}><Channel c={c} /></MaybeLink></li>)}</ul>;
export const Socials = ({ items }: { items: PublicLink[] }) => (
  <ul className="flex flex-wrap items-center gap-2">{items.map((s) => { const I = socialIcons[s.icon]; return <li key={s.name}><MaybeLink url={s.url} label={s.name} className="flex h-11 min-w-11 items-center justify-center rounded-full bg-white/10 px-2.5">{I ? <I className={s.icon === "zalo" ? undefined : "size-5"} /> : <span className="px-2 text-sm font-medium">{s.name}</span>}</MaybeLink></li>; })}</ul>
);

/** Điện thoại, Zalo, email, địa chỉ lấy từ Cấu hình. Mục nào chưa điền thì không hiện. */
export function ContactList({ className }: { className?: string }) {
  const { data: p } = useProperty();
  const { t } = useLang();
  const { phone } = contacts(p);
  const zalo = p?.zalo.replace(/\D/g, "");
  const link = "underline-offset-4 hover:underline";
  const rows: [ReactNode, ReactNode][] = [
    ...(p?.address || p?.map_url ? [[<IconMapPin />, <>{p.address}{p.map_url && <a href={p.map_url} target="_blank" rel="noreferrer" className={cn("underline underline-offset-4", p.address && "mt-1 block")}>{t("Mở bản đồ", "Open map")}</a>}</>] as [ReactNode, ReactNode]] : []),
    ...(phone ? [[<IconPhone />, <a href={`tel:${phone}`} className={link}>{p?.phone}</a>] as [ReactNode, ReactNode]] : []),
    ...(zalo ? [[<Zalo className="size-6" />, <a href={`https://zalo.me/${zalo}`} target="_blank" rel="noreferrer" className={link}>{p?.zalo}</a>] as [ReactNode, ReactNode]] : []),
    ...(p?.email ? [[<IconMail />, <a href={`mailto:${p.email}`} className={cn(link, "break-all")}>{p.email}</a>] as [ReactNode, ReactNode]] : []),
  ];
  if (!rows.length) return null;
  return <ul className={cn("space-y-3", className)}>{rows.map(([icon, x], i) => <li key={i} className="flex gap-3 [&>svg]:size-6 [&>svg]:shrink-0">{icon}<span className="min-w-0">{x}</span></li>)}</ul>;
}

export function Footer({ ask }: { ask?: boolean }) {
  const { data: p } = useProperty();
  const { t, home, page } = useLang();
  const link = "inline-block py-1 underline-offset-4 hover:text-white hover:underline";
  const head = "mb-3 font-semibold text-white";
  return (
    <footer className="bg-sidebar text-sidebar-foreground max-md:pb-20">
      <div className="mx-auto grid max-w-7xl gap-x-12 gap-y-10 border-t border-white/15 px-4 py-14 sm:grid-cols-2 md:px-8 lg:grid-cols-[1.6fr_1fr_1fr_auto]">
        <div className="max-w-sm"><Link to={home} className="flex items-center gap-2.5 text-xl font-bold text-white"><img src="/icon.svg" alt="" width="36" height="36" className="size-9" />{p?.name}</Link><ContactList className="mt-5" /></div>
        <nav aria-label={t("Lưu trú", "Your stay")}><p className={head}>{t("Lưu trú", "Your stay")}</p><ul><li><SectionLink to="phong" className={link}>{t("Phòng và giá", "Rooms")}</SectionLink></li><li><SectionLink to="cach-thue" className={link}>{t("Cách thuê", "Ways to stay")}</SectionLink></li><li><SectionLink to="lien-he" here={ask} className={link}>{t("Hỏi đặt phòng", "Ask to book")}</SectionLink></li></ul></nav>
        <nav aria-label={t("Tìm hiểu thêm", "Find out more")}><p className={head}>{t("Tìm hiểu thêm", "Find out more")}</p><ul><li><Link to={page("about")} className={link}>{t("Về chúng tôi", "About us")}</Link></li>{Boolean(p?.faqs.length) && <li><Link to={page("faq")} className={link}>{t("Câu hỏi thường gặp", "Questions and answers")}</Link></li>}{p?.has_posts && <li><Link to={page("blog")} className={link}>{t("Blog", "Blog")}</Link></li>}</ul></nav>
        {p && p.socials.length > 0 && <div><p className={head}>{t("Theo dõi chúng tôi", "Follow us")}</p><Socials items={p.socials} /></div>}
      </div>
    </footer>
  );
}

/** Thanh gọi nhanh ở đáy màn hình điện thoại. */
export function MobileBar({ ask }: { ask?: boolean }) {
  const { data: p } = useProperty();
  const { t } = useLang();
  const { phone, zalo } = contacts(p);
  // Ẩn khi đã có sẵn một biểu mẫu trên màn hình, để không che biểu mẫu và không lặp nút.
  const [hide, setHide] = useState(ask ?? false);
  useEffect(() => {
    const seen = new Set<Element>();
    const o = new IntersectionObserver((es) => { es.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))); setHide(seen.size > 0); });
    document.querySelectorAll("[data-ask]").forEach((f) => o.observe(f));
    return () => o.disconnect();
  }, []);
  return (
    <div hidden={hide} className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      {phone && <Button size="icon-lg" variant="outline" asChild><a href={`tel:${phone}`} aria-label={t("Gọi điện", "Call")}><IconPhone /></a></Button>}
      {zalo && <Button size="lg" variant="outline" asChild><a href={`https://zalo.me/${zalo}`} target="_blank" rel="noreferrer">Zalo</a></Button>}
      <Button size="lg" className="flex-1" asChild><SectionLink to="lien-he" here={ask}>{t("Hỏi đặt phòng", "Ask to book")}</SectionLink></Button>
    </div>
  );
}

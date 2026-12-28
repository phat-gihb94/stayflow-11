import { IconArticle, IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Search } from "@/components/filters";
import { Reveal } from "@/components/motion";
import { pageNumbers } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { dateOf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Footer, h2, Header, MobileBar, useHead, useLang, useProperty } from "@/pages/public/site";
import type { List, PublicPostCard } from "@/types";

const PER_PAGE = 9;
export const postPhotoUrl = (id: string) => `/api/v1/public/post-photos/${id}`;

export default function BlogPage() {
  const { t, lang } = useLang();
  const { data: p } = useProperty();
  const f = useFilters();
  const query = useApi<List<PublicPostCard>>("/public/posts", { search: f.get("search"), page: f.page, limit: PER_PAGE });
  const pages = Math.ceil((query.data?.total ?? 0) / PER_PAGE);
  useHead(p && `Blog | ${p.name}`, lang);
  const go = (n: number) => { f.set({ page: n > 1 ? String(n) : "" }); scrollTo({ top: 0, behavior: "instant" }); };
  return (
    <div className="overflow-x-clip">
      <Header />
      <main className="mx-auto min-h-[60dvh] max-w-7xl px-4 pt-12 pb-24 md:px-8 md:pt-20 md:pb-32">
        <div className="rise flex flex-wrap items-end justify-between gap-6"><h1 className={h2}>{t("Blog", "Blog")}</h1>{(pages > 0 || f.get("search")) && <Search value={f.get("search")} onChange={f.search} placeholder={t("Tìm bài viết", "Search posts")} />}</div>
        {query.isLoading ? <div className="mt-12 grid gap-7 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((n) => <Skeleton key={n} className="aspect-[4/3] rounded-2xl" />)}</div>
          : query.isError ? <p className="mt-12">{t("Chưa tải được bài viết.", "Could not load the posts.")} <button className="underline underline-offset-4" onClick={() => void query.refetch()}>{t("Thử lại", "Try again")}</button></p>
          : !query.data?.items.length ? <p className="mt-12 text-lg text-muted-foreground">{f.get("search") ? t("Không có bài nào khớp.", "No posts match.") : t("Chưa có bài viết nào.", "No posts yet.")}</p>
          : <ul className={cn("mt-12 grid gap-x-7 gap-y-14 transition-opacity sm:grid-cols-2 lg:grid-cols-3", query.isPlaceholderData && "opacity-60")}>{query.data.items.map((x, i) => <PostCard key={x.slug} p={x} delay={(i % 3) * 90} />)}</ul>}
        {pages > 1 && <nav aria-label={t("Các trang", "Pages")} className="mt-16 flex items-center justify-center gap-1">
          <Button size="icon" variant="ghost" aria-label={t("Trang trước", "Previous page")} disabled={f.page <= 1} onClick={() => go(f.page - 1)}><IconChevronLeft /></Button>
          {pageNumbers(f.page, pages).map((n, i) => (n ? <Button key={n} variant={n === f.page ? "default" : "ghost"} className="min-w-10 tabular-nums" aria-current={n === f.page ? "page" : undefined} onClick={() => go(n)}>{n}</Button> : <span key={`gap${i}`} aria-hidden className="px-1">…</span>))}
          <Button size="icon" variant="ghost" aria-label={t("Trang sau", "Next page")} disabled={f.page >= pages} onClick={() => go(f.page + 1)}><IconChevronRight /></Button></nav>}
      </main>
      <Footer />
      <MobileBar />
    </div>
  );
}

export function PostCard({ p, delay }: { p: PublicPostCard; delay?: number }) {
  const { name, page } = useLang();
  return (
    <Reveal as="li" delay={delay} className="group relative">
      <div className="aspect-[3/2] overflow-hidden rounded-2xl bg-accent">{p.cover ? <img src={postPhotoUrl(p.cover.small_id)} alt="" width={p.cover.width} height={p.cover.height} loading="lazy" className="size-full object-cover transition-[scale] duration-700 ease-out group-hover:scale-105" /> : <span className="flex size-full items-center justify-center text-primary/40"><IconArticle aria-hidden className="size-14" stroke={1.2} /></span>}</div>
      <time dateTime={p.published_at} className="mt-4 block text-sm text-muted-foreground tabular-nums">{dateOf(p.published_at)}</time>
      <h3 className="mt-1.5 text-xl leading-snug font-semibold text-balance"><Link to={page("blog", p.slug)} className="outline-none transition-colors group-hover:text-primary after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring">{name(p.title)}</Link></h3>
      {name(p.excerpt) && <p className="mt-2 line-clamp-3 leading-relaxed text-muted-foreground">{name(p.excerpt)}</p>}
    </Reveal>
  );
}

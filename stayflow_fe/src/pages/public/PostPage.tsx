import { IconArrowLeft } from "@tabler/icons-react";
import { Link, useParams } from "react-router-dom";
import { PostView } from "@/components/article";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/features/useApi";
import { dateOf } from "@/lib/format";
import { PostCard, postPhotoUrl } from "@/pages/public/BlogPage";
import { Footer, h2, Header, MobileBar, SectionLink, useHead, useLang, useProperty } from "@/pages/public/site";
import type { List, PublicPost, PublicPostCard } from "@/types";

export default function PostPage() {
  const { slug } = useParams();
  const { t, lang, name, page } = useLang();
  const { data: p } = useProperty();
  const query = useApi<PublicPost>(`/public/posts/${encodeURIComponent(slug ?? "")}`);
  const post = query.isPlaceholderData ? undefined : query.data;
  const others = (useApi<List<PublicPostCard>>("/public/posts", { limit: 4 }).data?.items ?? []).filter((x) => x.slug !== slug).slice(0, 3);
  useHead(post && `${name(post.title)} | ${p?.name ?? ""}`, lang);
  const back = <Link to={page("blog")} className="group inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"><IconArrowLeft className="size-4.5 transition-transform group-hover:-translate-x-1" />{t("Tất cả bài viết", "All posts")}</Link>;
  return (
    <div className="overflow-x-clip">
      <Header />
      <main className="min-h-[60dvh]">
        {post ? <article className="mx-auto max-w-[46rem] px-4 pt-10 pb-20 md:pt-14 md:pb-28">
          {back}
          <div className="rise mt-7"><PostView title={name(post.title)} excerpt={name(post.excerpt)} date={<time dateTime={post.published_at}>{dateOf(post.published_at)}</time>} cover={post.cover} body={name(post.body)} photo={postPhotoUrl} photos={post.photos} /></div>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-accent p-6 text-accent-foreground md:p-8"><p className="text-xl font-semibold">{t("Bạn định đến ngày nào?", "When are you coming?")}</p><Button size="lg" asChild><SectionLink to="lien-he">{t("Hỏi đặt phòng", "Ask to book")}</SectionLink></Button></div>
        </article>
          : query.isError ? <div className="mx-auto max-w-[46rem] px-4 py-28"><h1 className="text-3xl font-bold">{t("Không có bài viết này", "This post is not available")}</h1><p className="mt-3 mb-7 text-muted-foreground">{t("Có thể bài đã được gỡ hoặc đường dẫn bị sai.", "It may have been removed, or the link is wrong.")}</p>{back}</div>
          : <div className="mx-auto max-w-[46rem] space-y-6 px-4 py-14"><Skeleton className="h-14 w-4/5" /><Skeleton className="aspect-[3/2] rounded-2xl" /></div>}
        {post && others.length > 0 && <section className="border-t bg-card"><div className="mx-auto max-w-7xl px-4 py-20 md:px-8 md:py-24"><h2 className={h2}>{t("Đọc tiếp", "Keep reading")}</h2><ul className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{others.map((x, i) => <PostCard key={x.slug} p={x} delay={i * 90} />)}</ul></div></section>}
      </main>
      <Footer />
      <MobileBar />
    </div>
  );
}

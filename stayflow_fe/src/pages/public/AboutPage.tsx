import { Link } from "react-router-dom";
import { SitePicture } from "@/features/site-photos";
import { Reveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { LookupIcon } from "@/lib/icons";
import { ContactList, Footer, h2, Header, MobileBar, SectionLink, useHead, useLang, useProperty, usePublicRooms, vnd } from "@/pages/public/site";

/** Lời văn sửa ở Trang giới thiệu trong quản lý; các con số lấy từ phòng đang mở cho khách xem. */
export default function AboutPage() {
  const { t, db, lang, name, page } = useLang();
  const { data: p } = useProperty();
  const rooms = usePublicRooms().data ?? [];
  const s = p?.site;
  const title = s && (db(s.about_title_vi, s.about_title_en, p.i18n.about_title) || t("Về chúng tôi", "About us"));
  const text = (s ? db(s.about_vi, s.about_en, p.i18n.about) : "").split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  useHead(p && `${t("Về chúng tôi", "About us")} | ${p.name}`, lang);
  const areas = rooms.map((r) => r.area_m2), low = Math.min(...areas), high = Math.max(...areas);
  const facts = rooms.length ? [
    [t("Số phòng", "Rooms in total"), String(rooms.length)], [t("Số tầng có phòng", "Floors with rooms"), String(new Set(rooms.map((r) => r.floor)).size)],
    [t("Diện tích", "Size"), low === high ? `${low} m²` : `${low} – ${high} m²`], [t("Giá mỗi đêm từ", "Nightly price from"), vnd(Math.min(...rooms.map((r) => r.daily_price)))],
  ] : [];
  const amenities = [...new Map(rooms.flatMap((r) => r.amenities.flatMap((g) => g.items)).map((a) => [a.vi, a])).values()].slice(0, 12);
  return (
    <div className="overflow-x-clip">
      <Header />
      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-x-16 gap-y-10 px-4 pt-12 pb-20 md:px-8 md:pt-20 md:pb-28 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <h1 className="rise text-[clamp(2.4rem,5vw,4rem)] leading-[1.1] font-bold tracking-[-0.025em] text-balance">{title}</h1>
            <div style={{ animationDelay: "120ms" }} className="rise mt-7 max-w-[60ch] space-y-5 text-lg leading-relaxed text-muted-foreground">{text.map((x) => <p key={x} className="whitespace-pre-line">{x}</p>)}</div>
          </div>
          <SitePicture slot="SHARED" kind="slider" eager alt={t("Không gian chung", "Shared space")} className="aspect-[4/3] rounded-2xl" />
        </section>
        {facts.length > 0 && <section aria-label={t("Tòa nhà", "The building")} className="bg-sidebar text-sidebar-foreground"><dl className="mx-auto grid max-w-7xl grid-cols-2 gap-x-8 gap-y-10 px-4 py-14 md:px-8 lg:grid-cols-4">{facts.map(([k, v], i) => <Reveal key={k} delay={i * 80} className="flex flex-col-reverse justify-end gap-2"><dt>{k}</dt><dd className="text-3xl font-bold tracking-tight text-white tabular-nums md:text-4xl">{v}</dd></Reveal>)}</dl></section>}
        {amenities.length > 0 && <section className="mx-auto grid max-w-7xl gap-x-16 gap-y-10 px-4 py-20 md:px-8 md:py-28 lg:grid-cols-[1fr_1.6fr]">
          <Reveal><h2 className={h2}>{t("Trong phòng có gì", "What the rooms have")}</h2><Button variant="outline" size="lg" className="mt-7" asChild><SectionLink to="phong">{t("Xem các phòng", "See the rooms")}</SectionLink></Button></Reveal>
          <ul className="grid gap-x-10 sm:grid-cols-2">{amenities.map((a) => <li key={a.vi} className="flex items-center gap-3.5 border-b py-4 text-lg"><LookupIcon name={a.icon ?? ""} className="size-6 shrink-0 text-primary" />{name(a)}</li>)}</ul>
        </section>}
        <section className="bg-card"><div className="mx-auto grid max-w-7xl items-center gap-x-16 gap-y-10 px-4 py-20 md:px-8 md:py-28 lg:grid-cols-2">
          <Reveal kind="photo" className="empty:hidden"><SitePicture slot="AROUND" alt={t("Xung quanh tòa nhà", "Around the building")} className="aspect-[3/2] rounded-2xl" /></Reveal>
          <Reveal><h2 className={h2}>{t("Ghé xem hoặc hỏi trước", "Visit, or ask first")}</h2><p className="mt-5 max-w-md text-lg leading-relaxed text-muted-foreground">{t("Cho chúng tôi biết ngày bạn đến. Chúng tôi trả lời kèm phòng còn trống và tổng tiền.", "Tell us when you are coming. We reply with the rooms available and the full price.")}</p><ContactList className="mt-7" />
            <div className="mt-8 flex flex-wrap gap-3"><Button size="lg" asChild><SectionLink to="lien-he">{t("Hỏi đặt phòng", "Ask to book")}</SectionLink></Button>{Boolean(p?.faqs.length) && <Button size="lg" variant="outline" className="bg-transparent" asChild><Link to={page("faq")}>{t("Câu hỏi thường gặp", "Questions and answers")}</Link></Button>}</div></Reveal>
        </div></section>
      </main>
      <Footer />
      <MobileBar />
    </div>
  );
}

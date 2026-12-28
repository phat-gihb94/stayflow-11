import { IconCalendarEvent, IconCategory, IconCheck, IconLogin2, IconLogout, IconRuler2, IconStairsUp, IconUsers } from "@tabler/icons-react";
import { Link, useParams } from "react-router-dom";
import { Album } from "@/components/album";
import { useStandInSlides } from "@/features/site-photos";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { date } from "@/lib/format";
import { LookupIcon } from "@/lib/icons";
import { RoomCard } from "@/pages/public/LandingPage";
import { RequestForm } from "@/pages/public/RequestForm";
import { Footer, Header, MobileBar, photoUrl, useHead, useLang, useProperty, usePublicRooms, vnd, SectionLink } from "@/pages/public/site";
import type { PublicPhoto, PublicRoom } from "@/types";

const row = "flex items-center gap-3 border-b py-3.5";

export default function RoomPage() {
  const { slug } = useParams();
  const query = usePublicRooms();
  const { t, home } = useLang();
  const r = query.data?.find((x) => x.slug === slug?.toLowerCase());
  return (
    <>
      <Header ask />
      {r ? <Detail key={r.id} r={r} others={query.data!.filter((x) => x.id !== r.id).sort((a, b) => Number(b.room_type.vi === r.room_type.vi) - Number(a.room_type.vi === r.room_type.vi) || b.photos.length - a.photos.length).slice(0, 3)} />
        : query.isLoading ? <main className="mx-auto max-w-7xl space-y-6 px-4 py-10 md:px-8"><Skeleton className="aspect-[2/1] w-full rounded-2xl" /><Skeleton className="h-12 w-1/2" /></main>
        : <main className="mx-auto max-w-7xl px-4 py-32 md:px-8"><h1 className="text-3xl font-bold">{t("Không có phòng này", "This room is not available")}</h1><p className="mt-3 text-muted-foreground">{t("Có thể phòng đã ngừng cho thuê hoặc đường dẫn bị sai.", "It may no longer be offered, or the link is wrong.")}</p><Button className="mt-6" asChild><Link to={home}>{t("Xem các phòng khác", "See all rooms")}</Link></Button></main>}
      <Footer ask />
      {r && <MobileBar ask key={`bar${r.id}`} />}
    </>
  );
}

function Detail({ r, others }: { r: PublicRoom; others: PublicRoom[] }) {
  const { t, db, name, lang } = useLang();
  const { data: p } = useProperty();
  const title = `${name(r.room_type)}, ${t("phòng", "room")} ${r.room_number}`;
  useHead(db(r.seo_title_vi, r.seo_title_en, r.i18n.seo_title) || `${title} | ${p?.name ?? ""}`, lang);
  const samples = useStandInSlides(r.id, title);
  const alt = (f: PublicPhoto, i: number) => db(f.caption_vi, f.caption_en, f.i18n) || (f.tag ? `${name(f.tag)}, ${title}` : `${title}, ${t("ảnh", "photo")} ${i + 1}`);
  const slides = r.photos.length ? r.photos.map((f, i) => ({ src: photoUrl(f.id), small: photoUrl(f.small_id), alt: alt(f, i) })) : samples;
  const site = p?.site;
  const lines = (x?: string) => (x ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const rules = lines(site && db(site.house_rules_vi, site.house_rules_en, p?.i18n.house_rules));
  const terms = ([[t("Ở theo đêm", "Nightly stays"), lines(site && db(site.daily_terms_vi, site.daily_terms_en, p?.i18n.daily_terms))], [t("Thuê theo tháng", "Monthly"), lines(site && db(site.monthly_terms_vi, site.monthly_terms_en, p?.i18n.monthly_terms))]] as const).filter(([, x]) => x.length);
  const facts = [[<IconCategory />, t("Loại phòng", "Room type"), name(r.room_type)], [<IconRuler2 />, t("Diện tích", "Size"), `${r.area_m2} m²`], [<IconUsers />, t("Sức chứa", "Sleeps"), t("Tối đa {n} người", "Up to {n} guests", { n: r.max_guests })], [<IconStairsUp />, t("Vị trí", "Location"), t("Tầng {n}", "Floor {n}", { n: r.floor })]] as const;
  const range = (a: number, b: number) => (a === b ? vnd(a) : `${vnd(a)} – ${vnd(b)}`);
  const text = db(r.description_vi, r.description_en, r.i18n.description);
  return (
    <main className="mx-auto max-w-7xl px-4 pt-6 pb-20 md:px-8">
      <nav aria-label={t("Đường dẫn", "Breadcrumb")} className="mb-5 text-sm text-muted-foreground"><SectionLink to="phong" className="underline-offset-4 hover:underline">{t("Phòng và giá", "Rooms")}</SectionLink> / <span aria-current="page">{r.room_number}</span></nav>
      <Album slides={slides} more={t("Xem {n} ảnh", "{n} photos", { n: slides.length })} text={{ close: t("Đóng", "Close"), prev: t("Ảnh trước", "Previous photo"), next: t("Ảnh sau", "Next photo"), enlarge: t("Phóng to", "Enlarge") }} />
      <div className="mt-10 grid gap-14 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div className="space-y-12">
          <header><h1 className="text-4xl font-bold tracking-[-0.02em] text-balance md:text-5xl">{title}</h1>{text && <p className="mt-6 max-w-[65ch] text-lg leading-relaxed whitespace-pre-line">{text}</p>}</header>
          <section><h2 className="text-2xl font-semibold">{t("Thông số phòng", "Room details")}</h2><dl className="mt-5 grid border-t sm:grid-cols-2 sm:gap-x-12">
            {facts.map(([icon, k, v]) => <div key={k} className={row}><span aria-hidden className="shrink-0 text-primary [&_svg]:size-5">{icon}</span><dt className="text-muted-foreground">{k}</dt><dd className="ml-auto text-right font-medium">{v}</dd></div>)}
            {r.specs.map((s) => <div key={s.name.vi} className={row}><LookupIcon name={s.name.icon ?? ""} className="size-5 shrink-0 text-primary" /><dt className="text-muted-foreground">{name(s.name)}</dt><dd className="ml-auto text-right font-medium">{db(s.value_vi, s.value_en, s.i18n)} {db(s.unit, "", s.unit_i18n)}</dd></div>)}</dl></section>
          {r.amenities.length > 0 && <section><h2 className="text-2xl font-semibold">{t("Tiện ích", "Amenities")}</h2><div className="mt-5 grid gap-x-12 gap-y-8 border-t pt-6 sm:grid-cols-2">{r.amenities.map((g) => <div key={g.name.vi}><h3 className="mb-3 font-semibold">{name(g.name)}</h3><ul className="space-y-2.5">{g.items.map((a) => <li key={a.vi} className="flex items-center gap-3"><LookupIcon name={a.icon ?? ""} className="size-5 shrink-0 text-primary" />{name(a)}</li>)}</ul></div>)}</div></section>}
          <section><h2 className="text-2xl font-semibold">{t("Giá", "Prices")}</h2><dl className="mt-5 border-t">{([[t("Đêm trong tuần", "Weeknight"), r.daily_price], [t("Đêm cuối tuần", "Weekend night"), r.weekend_price], [t("Thuê theo tháng", "Monthly"), r.monthly_price]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b py-3.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-lg font-semibold tabular-nums">{vnd(v)}</dd></div>)}{r.events.map((e) => <div key={e.from_date + e.name} className="flex justify-between gap-4 border-b py-3.5"><dt><span className="flex items-center gap-2 font-medium"><IconCalendarEvent aria-hidden className="size-5 text-primary" />{e.name}</span><span className="text-sm text-muted-foreground">{e.from_date === e.to_date ? date(e.from_date) : `${date(e.from_date)} – ${date(e.to_date)}`}</span></dt><dd className="text-right text-lg font-semibold tabular-nums">{range(e.min_price, e.max_price)}</dd></div>)}</dl><p className="mt-3 text-sm text-muted-foreground">{t("Ngày lễ có thể có giá riêng. Chúng tôi báo tổng tiền trước khi bạn đặt.", "Public holidays may be priced differently. We confirm the total before you book.")}{p?.tax_mode === "ADDED" && ` ${t("Giá chưa gồm thuế.", "Prices exclude tax.")}`}</p></section>
          {r.services.length > 0 && <section><h2 className="text-2xl font-semibold">{t("Dịch vụ và phí", "Services and fees")}</h2><dl className="mt-5 border-t">{r.services.map((x) => <div key={x.name.vi} className={row}><LookupIcon name={x.icon} className="size-5 shrink-0 text-primary" /><dt>{name(x.name)}</dt><dd className="ml-auto text-right font-medium tabular-nums">{x.price ? `${vnd(x.price)} / ${x.unit}` : t("Miễn phí", "Free")}{x.monthly && <span className="block text-sm font-normal text-muted-foreground">{t("Tính hằng tháng", "Charged monthly")}</span>}</dd></div>)}</dl></section>}
          {p && <section><h2 className="text-2xl font-semibold">{t("Giờ giấc và nội quy", "Check-in and house rules")}</h2>
            <dl className="mt-5 grid border-t sm:grid-cols-2 sm:gap-x-12"><div className={row}><IconLogin2 aria-hidden className="size-5 text-primary" /><dt className="text-muted-foreground">{t("Nhận phòng từ", "Check in from")}</dt><dd className="ml-auto font-medium tabular-nums">{p.check_in_time}</dd></div><div className={row}><IconLogout aria-hidden className="size-5 text-primary" /><dt className="text-muted-foreground">{t("Trả phòng trước", "Check out before")}</dt><dd className="ml-auto font-medium tabular-nums">{p.check_out_time}</dd></div></dl>
            {rules.length > 0 && <ol className="mt-6 list-inside list-decimal space-y-2.5 leading-relaxed">{rules.map((x) => <li key={x}>{x}</li>)}</ol>}
            {terms.length > 0 && <div className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2">{terms.map(([k, x]) => <div key={k}><h3 className="mb-3 font-semibold">{k}</h3><ul className="space-y-2.5">{x.map((l) => <li key={l} className="flex gap-2.5"><IconCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />{l}</li>)}</ul></div>)}</div>}
          </section>}
        </div>
        <aside id="lien-he" data-ask className="scroll-mt-20 self-start lg:sticky lg:top-22"><div className="mb-4 flex items-baseline justify-between"><h2 className="text-xl font-semibold">{t("Hỏi phòng này", "Ask about this room")}</h2><p><b className="text-xl tabular-nums">{vnd(r.daily_price)}</b><span className="text-sm text-muted-foreground"> / {t("đêm", "night")}</span></p></div><RequestForm key={lang} lang={lang} compact initial={{ note: `${t("Phòng", "Room")} ${r.room_number}` }} /></aside>
      </div>
      {others.length > 0 && <section className="mt-24"><h2 className="text-3xl font-bold tracking-[-0.02em]">{t("Phòng khác", "Other rooms")}</h2><ul className="mt-8 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{others.map((x, i) => <RoomCard key={x.id} r={x} delay={i * 90} />)}</ul></section>}
    </main>
  );
}

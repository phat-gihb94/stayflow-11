import { IconArrowRight, IconCheck, IconMapPin, IconPlus, IconRuler2, IconStairsUp, IconUsers } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { roomSample, SampleLabel, SitePicture, useHero } from "@/features/site-photos";
import { calm, Reveal } from "@/components/motion";
import { DateInput, Dropdown } from "@/components/pickers";
import { useValidity } from "@/components/validity";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { VnClock } from "@/components/vn-clock";
import { LookupIcon } from "@/lib/icons";
import { addDays, addMonths, today } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useApi } from "@/features/useApi";
import { PostCard } from "@/pages/public/BlogPage";
import { RequestForm } from "@/pages/public/RequestForm";
import { Channels, ContactList, Footer, h2, Header, MobileBar, photoUrl, useHead, useLang, useProperty, usePublicRooms, vnd } from "@/pages/public/site";
import type { List, PublicPostCard, PublicRoom } from "@/types";

const FIRST = 6;
const lines = (s?: string) => (s ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
const pairs = (s?: string) => lines(s).map((x) => { const [a, ...b] = x.split("|"); return [a.trim(), b.join("|").trim()]; });

export default function LandingPage() {
  const { t, db, lang, name, page } = useLang();
  const { data: p } = useProperty();
  const query = usePublicRooms();
  const rooms = query.data ?? [];
  const s = p?.site;
  const posts = useApi<List<PublicPostCard>>(p?.has_posts ? "/public/posts" : null, { limit: 3 }).data?.items ?? [];
  const [ask, setAsk] = useState({ key: 0, type: "SHORT_TERM", check_in: addDays(today(), 1), check_out: addDays(today(), 2) });
  const [all, setAll] = useState(false);
  const hero = useHero();
  const [type, setType] = useState("");
  useHead(p && (db(p.site.seo_title_vi, p.site.seo_title_en, p.i18n.seo_title) || p.name + t(", căn hộ cho thuê theo đêm và theo tháng", ", serviced apartments by the night or month")), lang);

  const low = (f: (r: PublicRoom) => number) => (rooms.length ? Math.min(...rooms.map(f)) : 0);
  const types = [...new Map(rooms.map((r) => [r.room_type.vi, name(r.room_type)])).entries()];
  const shown = rooms.filter((r) => !type || r.room_type.vi === type).sort((a, b) => Number(b.photos.length > 0) - Number(a.photos.length > 0));
  // Tiện ích có ở mọi phòng thì giới thiệu chung cho cả tòa nhà.
  const common = (rooms[0]?.amenities ?? []).map((g) => ({ ...g, items: g.items.filter((a) => rooms.every((r) => r.amenities.some((x) => x.items.some((y) => y.vi === a.vi)))) })).filter((g) => g.items.length);
  const nearby = pairs(s && db(s.nearby_vi, s.nearby_en, p?.i18n.nearby));
  const about = (s ? db(s.about_vi, s.about_en, p?.i18n.about) : "").split("\n").find(Boolean);
  const faqs = (p?.faqs ?? []).slice(0, 5);
  const pickDates = (x: Partial<typeof ask>) => setAsk((a) => { const n = { ...a, ...x }; if (!n.check_in || x.check_out === "") return n; if (x.type || n.check_out <= n.check_in) n.check_out = n.type === "LONG_TERM" ? addMonths(n.check_in, 1) : addDays(n.check_in, 1); return n; });
  const toForm = () => { setAsk((a) => ({ ...a, key: a.key + 1 })); document.getElementById("lien-he")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" }); };

  return (
    <div className="overflow-x-clip">
      <Header over ask />
      <main>
        <section className="relative isolate bg-[#24405c] text-white md:h-[max(44rem,min(94dvh,60rem))]">
          <div className="absolute inset-0 -z-20 [&_img]:object-[50%_100%] md:[&_img]:object-[78%_100%]">
            {hero.backdrop}
            <div aria-hidden className="pointer-events-none absolute inset-0 z-[3] bg-linear-to-b from-[#12202f]/85 via-[#12202f]/45 via-45% to-transparent before:absolute before:inset-x-0 before:top-0 before:h-36 before:bg-linear-to-b before:from-[#12202f]/75 before:to-transparent md:bg-linear-to-r md:from-[#12202f]/85 md:via-[#12202f]/50 md:to-70%" />
          </div>
          <div className="mx-auto flex h-full max-w-7xl flex-col px-4 pt-34 md:px-8 md:pt-[max(8rem,15dvh)]">
            <div className="max-w-[38rem]">
              <h1 className="rise text-[clamp(2.6rem,6vw,4.9rem)] leading-[1.08] font-bold tracking-[-0.03em] text-balance">{s && db(s.title_vi, s.title_en, p?.i18n.title)}</h1>
              {s && db(s.intro_vi, s.intro_en, p?.i18n.intro) && <p style={{ animationDelay: "120ms" }} className="rise mt-5 max-w-[30rem] text-lg leading-relaxed font-medium">{db(s.intro_vi, s.intro_en, p?.i18n.intro)}</p>}
              {rooms.length > 0 && <p style={{ animationDelay: "240ms" }} className="rise mt-5 text-lg font-medium">{t("Từ {day} một đêm, {month} một tháng", "From {day} a night, {month} a month").split(/(\{\w+\})/).map((x) => (x === "{day}" || x === "{month}" ? <b key={x} className="text-2xl tabular-nums">{vnd(low((r) => (x === "{day}" ? r.daily_price : r.monthly_price)))}</b> : x))}</p>}
            </div>
            <div className="flex items-end max-md:h-[24rem] max-md:pb-14 md:absolute md:right-8 md:bottom-28 2xl:right-14">{hero.controls}</div>
            <form data-ask onSubmit={(e) => { e.preventDefault(); toForm(); }} className="relative z-10 grid grid-cols-2 items-end gap-x-3 gap-y-4 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_24px_60px_-20px_rgb(8_30_24/.45)] max-md:-mt-8 max-md:-mb-10 md:absolute md:bottom-0 md:w-[min(60rem,calc(100%-4rem))] md:translate-y-1/2 md:grid-cols-[1fr_1fr_1fr_auto] md:gap-4 md:p-6">
              <div className="grid gap-1.5 max-md:col-span-2"><Label htmlFor="h-type">{t("Muốn thuê", "Stay type")}</Label><Dropdown id="h-type" value={ask.type} onChange={(v) => pickDates({ type: v })} options={[{ value: "SHORT_TERM", label: t("Theo đêm", "Nightly") }, { value: "LONG_TERM", label: t("Theo tháng", "Monthly") }]} /></div>
              <DateBox id="h-in" label={t("Ngày đến", "Arrival")} value={ask.check_in} min={today()} onChange={(v) => pickDates({ check_in: v })} />
              <DateBox id="h-out" label={t("Ngày đi", "Departure")} value={ask.check_out} min={addDays(ask.check_in || today(), 1)} onChange={(v) => pickDates({ check_out: v })} />
              <Button type="submit" size="lg" className="max-md:col-span-2">{t("Hỏi phòng trống", "Check availability")}</Button>
              <VnClock className="col-span-full -mt-1 text-muted-foreground" />
            </form>
          </div>
        </section>

        {p && p.channels.length > 0 && <section aria-label={t("Kênh đặt phòng", "Booking channels")} className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-10 gap-y-4 px-4 pt-24 md:px-8 md:pt-28"><h2 className="text-muted-foreground">{t("Cũng có trên", "Also on")}</h2><Channels items={p.channels} /></section>}

        <section id="phong" className="mx-auto max-w-7xl scroll-mt-10 px-4 pt-20 pb-24 md:px-8 md:pt-24 md:pb-32">
          <Reveal className="flex flex-wrap items-end justify-between gap-5">
            <h2 className={cn(h2, "max-w-2xl")}>{rooms.length ? t("{n} phòng, mỗi phòng một không gian riêng", "{n} rooms, each one entirely yours", { n: rooms.length }) : t("Phòng và giá", "Rooms")}</h2>
            {types.length > 1 && <div role="group" aria-label={t("Loại phòng", "Room type")} className="flex flex-wrap gap-2">{[["", t("Tất cả", "All")], ...types].map(([v, label]) => <Button key={v} variant={type === v ? "default" : "outline"} aria-pressed={type === v} onClick={() => setType(v)}>{label}</Button>)}</div>}
          </Reveal>
          {query.isError && <p className="mt-8">{t("Chưa tải được danh sách phòng.", "Could not load the rooms.")} <button className="underline underline-offset-4" onClick={() => void query.refetch()}>{t("Thử lại", "Try again")}</button></p>}
          <ul className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{(all ? shown : shown.slice(0, FIRST)).map((r, i) => <RoomCard key={r.id} r={r} delay={(i % 3) * 90} />)}</ul>
          {!all && shown.length > FIRST && <div className="mt-12"><Button size="lg" variant="outline" onClick={() => setAll(true)}>{t("Xem cả {n} phòng", "Show all {n} rooms", { n: shown.length })}</Button></div>}
        </section>

        {p?.photos.some((x) => x.slot === "SHARED") && <section className="widen"><SitePicture slot="SHARED" kind="slider" alt={t("Không gian chung", "Shared space")} className="h-[26rem] md:h-[min(46rem,82dvh)]" controls="right-[max(2.25rem,calc((100%-75rem)/2))] bottom-12" label="left-[max(2.25rem,calc((100%-75rem)/2))] bottom-15" /></section>}

        <section className="mx-auto grid max-w-7xl items-center gap-x-16 gap-y-12 px-4 py-20 md:px-8 md:py-28 lg:grid-cols-[1fr_1.1fr]">
          <Reveal>
            <h2 className={h2}>{s && (db(s.about_title_vi, s.about_title_en, p?.i18n.about_title) || t("Về chúng tôi", "About us"))}</h2>
            {about && <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-muted-foreground">{about}</p>}
            <Button size="lg" variant="outline" className="group mt-8" asChild><Link to={page("about")}>{t("Tìm hiểu tòa nhà", "About the building")}<IconArrowRight className="transition-transform group-hover:translate-x-1" /></Link></Button>
          </Reveal>
          {p?.photos.some((x) => x.slot === "AROUND") && <Reveal kind="photo"><SitePicture slot="AROUND" alt={t("Xung quanh tòa nhà", "Around the building")} className="aspect-[3/2] rounded-2xl" /></Reveal>}
        </section>

        {common.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 pb-20 md:px-8 md:pb-28">
            <Reveal><h2 className={h2}>{t("Phòng nào cũng có", "In every room")}</h2></Reveal>
            <div className="mt-10 columns-2 gap-8 border-t pt-9 md:columns-3 lg:columns-4">{common.map((g, i) => <Reveal key={g.name.vi} delay={(i % 4) * 70} className="mb-9 break-inside-avoid"><h3 className="mb-3.5 text-lg font-semibold">{name(g.name)}</h3><ul className="space-y-2.5">{g.items.map((a) => <li key={a.vi} className="flex items-center gap-2.5"><LookupIcon name={a.icon ?? ""} className="size-5 shrink-0 text-primary" />{name(a)}</li>)}</ul></Reveal>)}</div>
          </section>
        )}

        {nearby.length > 0 && (
          <section className="mx-auto grid max-w-7xl gap-8 px-4 pb-20 md:px-8 md:pb-28 lg:grid-cols-[1fr_1.6fr]">
            <div><h2 className={h2}>{t("Xung quanh có gì", "Around the building")}</h2>{p?.map_url && <a href={p.map_url} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 font-medium text-primary underline-offset-4 hover:underline"><IconMapPin className="size-5" />{t("Mở bản đồ", "Open map")}</a>}</div>
            <dl className="border-t">{nearby.map(([a, b]) => <div key={a} className="flex justify-between gap-6 border-b py-4 text-lg"><dt>{a}</dt><dd className="text-right text-muted-foreground">{b}</dd></div>)}</dl>
          </section>
        )}

        <section id="cach-thue" className="scroll-mt-10 bg-card">
          <div className="mx-auto max-w-7xl px-4 py-20 md:px-8 md:py-28">
            <h2 className={cn(h2, "max-w-2xl")}>{t("Ở vài hôm hay ở lâu dài", "A few nights or a few months")}</h2>
            <div className="mt-12 grid gap-12 md:grid-cols-2 md:gap-16">
              <Way picture="DAILY" title={t("Theo đêm", "By the night")} price={low((r) => r.daily_price)} unit={t("một đêm", "per night")} items={[p && t("Nhận phòng từ {in}, trả phòng trước {out}.", "Check in from {in}, check out before {out}.", { in: p.check_in_time, out: p.check_out_time }), ...lines(s && db(s.daily_terms_vi, s.daily_terms_en, p?.i18n.daily_terms))]} />
              <Way picture="MONTHLY" title={t("Theo tháng", "By the month")} price={low((r) => r.monthly_price)} unit={t("một tháng", "per month")} items={lines(s && db(s.monthly_terms_vi, s.monthly_terms_en, p?.i18n.monthly_terms))} />
            </div>
            {lines(s && db(s.house_rules_vi, s.house_rules_en, p?.i18n.house_rules)).length > 0 && (
              <details className="group mt-14 border-t pt-6"><summary className="flex cursor-pointer list-none items-center gap-2 text-lg font-semibold outline-none focus-visible:underline [&::-webkit-details-marker]:hidden">{t("Nội quy khi ở", "House rules")}<IconArrowRight className="size-5 transition-transform group-open:rotate-90" /></summary><ol className="mt-5 grid list-inside list-decimal gap-x-14 gap-y-3 text-muted-foreground md:grid-cols-2">{lines(s && db(s.house_rules_vi, s.house_rules_en, p?.i18n.house_rules)).map((x) => <li key={x}>{x}</li>)}</ol></details>
            )}
          </div>
        </section>

        {faqs.length > 0 && (
          <section className="mx-auto grid max-w-7xl gap-x-16 gap-y-10 px-4 py-20 md:px-8 md:py-28 lg:grid-cols-[1fr_1.6fr]">
            <Reveal><h2 className={h2}>{t("Khách hay hỏi", "Common questions")}</h2><Link to={page("faq")} className="group mt-6 inline-flex items-center gap-2 font-medium text-primary underline-offset-4 hover:underline">{t("Xem tất cả câu hỏi", "See all questions")}<IconArrowRight className="size-5 transition-transform group-hover:translate-x-1" /></Link></Reveal>
            <Reveal delay={90} className="border-t">{faqs.map((f) => <Question key={f.question.vi} q={name(f.question)} a={name(f.answer)} />)}</Reveal>
          </section>
        )}

        {posts.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 pb-20 md:px-8 md:pb-28">
            <Reveal className="flex flex-wrap items-end justify-between gap-5"><h2 className={h2}>{t("Bài viết mới", "From the blog")}</h2><Button variant="outline" asChild><Link to={page("blog")}>{t("Xem tất cả bài viết", "See all posts")}</Link></Button></Reveal>
            <ul className="mt-10 grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">{posts.map((x, i) => <PostCard key={x.slug} p={x} delay={i * 90} />)}</ul>
          </section>
        )}

        <section id="lien-he" data-ask className="scroll-mt-10 bg-sidebar text-sidebar-foreground">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 py-20 md:px-8 md:py-28 lg:grid-cols-[1fr_1.25fr]">
            <Reveal>
              <h2 className={cn(h2, "text-white")}>{t("Bạn định đến ngày nào?", "When are you coming?")}</h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed">{t("Để lại ngày và số người. Chúng tôi trả lời kèm phòng còn trống và tổng tiền, bạn đồng ý rồi mới giữ phòng.", "Tell us your dates and group size. We reply with the rooms available and the full price, and nothing is booked until you agree.")}</p>
              <ContactList className="mt-9 text-lg" />
            </Reveal>
            <RequestForm key={`${lang}${ask.key}`} lang={lang} initial={{ type: ask.type, check_in: ask.check_in, check_out: ask.check_out }} />
          </div>
        </section>
      </main>
      <Footer ask />
      <MobileBar ask />
    </div>
  );
}

function DateBox({ id, label, value, min, onChange }: { id: string; label: string; value: string; min: string; onChange: (v: string) => void }) {
  const check = useValidity(value);
  return <div {...check.props} className="grid gap-1.5 self-start"><Label htmlFor={id}>{label}</Label><DateInput id={id} value={value} min={min} required aria-invalid={Boolean(check.error)} onChange={onChange} />{check.error && <p role="alert" className="text-[0.8rem] leading-snug text-destructive">{check.error}</p>}</div>;
}

/** Một câu hỏi, bấm vào để mở câu trả lời. */
export const Question = ({ q, a }: { q: string; a: string }) => <details className="answer group border-b"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-medium outline-none transition-colors hover:text-primary focus-visible:underline [&::-webkit-details-marker]:hidden">{q}<IconPlus aria-hidden className="size-5 shrink-0 text-primary transition-transform duration-300 group-open:rotate-45" /></summary><p className="max-w-[65ch] pb-6 leading-relaxed whitespace-pre-line text-muted-foreground">{a}</p></details>;

const Way = ({ picture, title, price, unit, items }: { picture: string; title: string; price: number; unit: string; items: (string | undefined)[] }) => (
  <div><Reveal kind="photo" className="mb-8"><SitePicture slot={picture} alt="" className="aspect-[3/2] rounded-2xl" /></Reveal><Reveal><h3 className="text-2xl font-semibold">{title}</h3>{price > 0 && <p className="mt-3 text-muted-foreground"><b className="text-4xl font-bold tracking-tight text-primary tabular-nums">{vnd(price)}</b> {unit}</p>}<ul className="mt-7 space-y-3.5 leading-relaxed">{items.filter(Boolean).map((x) => <li key={x} className="flex gap-3"><IconCheck className="mt-0.5 size-5 shrink-0 text-primary" />{x}</li>)}</ul></Reveal></div>
);

/** Rê chuột vào thì đổi sang ảnh thứ hai của phòng. Ảnh thứ hai chỉ tải khi rê vào. */
export function RoomCard({ r, delay }: { r: PublicRoom; delay?: number }) {
  const { t, db, name, room } = useLang();
  const [peek, setPeek] = useState(false);
  const cover = r.photos[0];
  const second = cover ? r.photos[1] && photoUrl(r.photos[1].small_id) : roomSample(r.id + 1);
  const img = "absolute inset-0 size-full object-cover transition-[scale,opacity] duration-700 ease-out group-hover:scale-105";
  return (
    <Reveal as="li" delay={delay} className="group relative">
      <div onPointerEnter={(e) => { if (e.pointerType === "mouse") setPeek(true); }} className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted">
        {cover ? <img src={photoUrl(cover.small_id)} alt={db(cover.caption_vi, cover.caption_en, cover.i18n) || `${name(r.room_type)} ${r.room_number}`} width={cover.width} height={cover.height} loading="lazy" className={img} /> : <img src={roomSample(r.id)} alt="" loading="lazy" className={img} />}
        {peek && second && <img src={second} alt="" className={cn(img, "opacity-0 group-hover:opacity-100")} />}
        {!cover && <SampleLabel />}
        <span aria-hidden className="absolute bottom-3 left-3 flex size-10 translate-y-3 items-center justify-center rounded-full bg-white text-[#14201c] opacity-0 transition duration-300 group-hover:translate-y-0 group-hover:opacity-100"><IconArrowRight className="size-5" /></span>
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-3"><h3 className="text-xl font-semibold"><Link to={room(r.slug)} className="outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-[3px] focus-visible:after:ring-ring">{name(r.room_type)} {r.room_number}</Link></h3><p className="whitespace-nowrap"><b className="text-lg tabular-nums">{vnd(r.daily_price)}</b><span className="text-sm text-muted-foreground"> / {t("đêm", "night")}</span></p></div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem] text-muted-foreground"><Fact icon={<IconRuler2 />}>{r.area_m2} m²</Fact><Fact icon={<IconUsers />}>{t("{n} người", "{n} guests", { n: r.max_guests })}</Fact><Fact icon={<IconStairsUp />}>{t("Tầng {n}", "Floor {n}", { n: r.floor })}</Fact></p>
    </Reveal>
  );
}
export const Fact = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => <span className="flex items-center gap-1.5 [&>svg]:size-[1.15em]">{icon}{children}</span>;

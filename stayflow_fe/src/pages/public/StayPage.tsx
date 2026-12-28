import { IconCopy, IconMap2, IconPhone, IconWifi } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Chips } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { copy } from "@/lib/copy";
import { money } from "@/lib/format";
import { api, type ApiError } from "@/services/api";
import type { GuestPageData } from "@/types";

const text = {
  vi: { hello: "Chào", room: "Phòng", in: "Nhận phòng", out: "Trả phòng", from: "từ", before: "trước", tz: "Giờ Việt Nam (GMT+7)", wifi: "Wi-Fi", later: "Mật khẩu Wi-Fi hiện ở đây sau khi bạn nhận phòng.", copy: "Chép mật khẩu", copied: "Đã chép mật khẩu.", way: "Đường đến", map: "Mở bản đồ", rules: "Hướng dẫn và nội quy", services: "Dịch vụ", ask: "Cần dùng thì gọi hoặc nhắn cho chúng tôi.", help: "Liên hệ", call: "Gọi", zalo: "Nhắn Zalo", gone: "Link này không còn dùng được", why: "Link hết hạn sau khi trả phòng, hoặc đã được đổi. Hãy nhắn cho nơi bạn ở để lấy link mới.", error: "Chưa tải được trang", retry: "Thử lại" },
  en: { hello: "Hello", room: "Room", in: "Check-in", out: "Check-out", from: "from", before: "before", tz: "Vietnam time (GMT+7)", wifi: "Wi-Fi", later: "The Wi-Fi password appears here after you check in.", copy: "Copy password", copied: "Password copied.", way: "Getting here", map: "Open map", rules: "Guide and house rules", services: "Services", ask: "Call or message us to order.", help: "Contact", call: "Call", zalo: "Message on Zalo", gone: "This link no longer works", why: "Links expire after check-out or when replaced. Please ask your host for a new one.", error: "Could not load this page", retry: "Try again" },
};

export default function StayPage() {
  // Mã nằm sau dấu # nên trình duyệt không gửi nó lên máy chủ web, không lọt vào nhật ký truy cập.
  const [token] = useState(() => window.location.hash.slice(1));
  const [lang, setLang] = useState<"vi" | "en">(() => (navigator.language.startsWith("vi") ? "vi" : "en"));
  const { data: d, error, refetch } = useQuery({ queryKey: ["stay", token], queryFn: () => api.post<GuestPageData>("/public/guest", { token }), enabled: token !== "", retry: false });
  const t = text[lang];
  useEffect(() => {
    document.title = d?.property ?? "";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.append(meta);
    return () => meta.remove();
  }, [d?.property]);
  const day = (s: string) => new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${s}T00:00:00Z`));
  const status = (error as ApiError | null)?.status;
  const gone = token === "" || status === 404 || status === 400;
  const guide = d && ((lang === "en" && d.guide_en) || d.guide_vi);
  const phone = d?.phone.replace(/[^\d+]/g, "");
  const zalo = (d?.zalo || d?.phone || "").replace(/\D/g, "");
  return (
    <div lang={lang} className="mx-auto min-h-dvh max-w-lg px-4 pt-5 pb-12">
      <header className="flex items-center justify-between gap-3"><span className="flex min-w-0 items-center gap-2.5 font-semibold"><img src="/icon.svg" alt="" className="size-8" /><span className="truncate">{d?.property}</span></span><Chips label="Language" value={lang} onChange={(l) => setLang(l as "vi" | "en")} options={[{ value: "en", label: "EN" }, { value: "vi", label: "VI" }]} /></header>
      {gone ? <div className="py-24 text-center"><h1 className="text-xl font-semibold">{t.gone}</h1><p className="mx-auto mt-2 max-w-sm text-muted-foreground">{t.why}</p></div>
        : error ? <div className="py-24 text-center"><h1 className="text-xl font-semibold">{t.error}</h1><p className="mt-2 text-muted-foreground">{error.message}</p><Button className="mt-5" onClick={() => void refetch()}>{t.retry}</Button></div>
        : !d ? <div className="mt-10 space-y-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-32" /><Skeleton className="h-32" /></div> : (
          <main>
            <h1 className="mt-10 text-3xl font-bold tracking-tight">{t.hello} {d.guest_name}</h1>
            <p className="mt-1 text-lg text-muted-foreground">{t.room} {d.room}</p>
            <div className="mt-6 divide-y rounded-xl border bg-card"><Time label={t.in} day={day(d.check_in)} at={`${t.from} ${d.check_in_time}`} /><Time label={t.out} day={day(d.check_out)} at={`${t.before} ${d.check_out_time}`} /><p className="px-5 py-2.5 text-xs text-muted-foreground">{t.tz}</p></div>
            {(d.wifi_name || d.wifi_later) && <Part title={t.wifi}>{d.wifi_name ? <div className="rounded-xl bg-primary p-5 text-primary-foreground"><p className="flex items-center gap-2"><IconWifi className="size-5" />{d.wifi_name}</p>{d.wifi_password && <><p className="mt-2 text-2xl font-semibold break-all select-all">{d.wifi_password}</p><Button variant="secondary" className="mt-4" onClick={(e) => void copy(d.wifi_password!, e.currentTarget, t.copied)}><IconCopy />{t.copy}</Button></>}</div> : <p className="text-muted-foreground">{t.later}</p>}</Part>}
            {(d.address || d.map_url) && <Part title={t.way}><p>{d.address}</p>{d.map_url && <Button variant="outline" className="mt-3" asChild><a href={d.map_url} target="_blank" rel="noreferrer"><IconMap2 />{t.map}</a></Button>}</Part>}
            {guide && <Part title={t.rules}><p className="leading-relaxed break-words whitespace-pre-wrap">{guide}</p></Part>}
            {d.services.length > 0 && <Part title={t.services}><ul className="divide-y border-y">{d.services.map((s) => <li key={s.name_vi} className="flex justify-between gap-4 py-3"><span>{(lang === "en" && s.name_en) || s.name_vi}</span><span className="whitespace-nowrap tabular-nums">{money(s.price)} / {s.unit}</span></li>)}</ul><p className="mt-3 text-sm text-muted-foreground">{t.ask}</p></Part>}
            {(phone || zalo || d.emergency) && <Part title={t.help}>{d.emergency && <p className="mb-3 break-words whitespace-pre-wrap">{d.emergency}</p>}<div className="flex flex-wrap gap-2">{phone && <Button asChild><a href={`tel:${phone}`}><IconPhone />{t.call} {d.phone}</a></Button>}{zalo && <Button variant="outline" asChild><a href={`https://zalo.me/${zalo}`} target="_blank" rel="noreferrer">{t.zalo}</a></Button>}</div></Part>}
          </main>
        )}
    </div>
  );
}
const Time = ({ label, day, at }: { label: string; day: string; at: string }) => <div className="flex items-baseline justify-between gap-4 px-5 py-3.5"><span className="text-muted-foreground">{label}</span><span className="text-right"><b className="block">{day}</b>{at}</span></div>;
const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-9"><h2 className="mb-3 text-lg font-semibold">{title}</h2>{children}</section>;

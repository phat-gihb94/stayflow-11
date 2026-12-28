import { IconClock } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { currentLang, say } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Máy người xem đang ở múi giờ khác Việt Nam (UTC+7). */
export const abroad = () => new Date().getTimezoneOffset() !== -420;

/** Đồng hồ giờ Việt Nam. Chỉ hiện khi máy đang ở múi giờ khác, để không ai nhầm "hôm nay" là ngày ở chỗ mình. */
export function VnClock({ className }: { className?: string }) {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 15_000);
    return () => clearInterval(t);
  }, []);
  if (!abroad()) return null;
  const lang = currentLang();
  const text = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, { timeZone: "Asia/Ho_Chi_Minh", ...o }).format(new Date(now));
  return <span className={cn("flex items-center gap-1.5 text-xs whitespace-nowrap tabular-nums", className)} title={say(lang, "Mọi ngày giờ đều theo giờ Việt Nam (GMT+7)", "All dates and times are in Vietnam time (GMT+7)")}><IconClock aria-hidden className="size-4 text-primary" />{say(lang, "Giờ Việt Nam: ", "Vietnam time: ")}{text({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}, {lang === "vi" ? text({ day: "2-digit", month: "2-digit" }).replace("-", "/") : text({ day: "numeric", month: "short" })}</span>;
}

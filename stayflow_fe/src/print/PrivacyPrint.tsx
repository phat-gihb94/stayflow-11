import { Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { Letterhead, PrintPage, Title } from "@/print/kit";
import { privacyEn, privacyVi, type Notice } from "@/print/privacy";

/** Thông báo về dữ liệu cá nhân, hai thứ tiếng, để ở quầy hoặc đưa khách đọc khi nhận phòng. */
export default function PrivacyPrint() {
  const query = useApi<Notice>("/data-requests/notice");
  return (
    <PrintPage title="Thông báo về dữ liệu cá nhân" back="/manage/data-requests">
      <Loaded query={query}>{(p) => {
        const list = (items: string[]) => <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed">{items.map((t) => <li key={t}>{t}</li>)}</ul>;
        return <><Letterhead /><Title vi="Thông báo về dữ liệu cá nhân" />{list(privacyVi(p))}<div className="mt-8"><Title vi="Personal data notice" />{list(privacyEn(p))}</div></>;
      }}</Loaded>
    </PrintPage>
  );
}

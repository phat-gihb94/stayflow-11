import { IconCheck, IconCopy, IconDownload, IconMail } from "@tabler/icons-react";
import { useRef } from "react";
import { Link, useParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useAuth } from "@/contexts/AuthContext";
import { useConfirmEmail } from "@/features/invoice-email";
import { sitePhotoUrl } from "@/features/site-photos";
import { useAction, useApi } from "@/features/useApi";
import { copy } from "@/lib/copy";
import { dateTime, money } from "@/lib/format";
import { savePng } from "@/lib/png";
import { Letterhead, PrintPage, toolButton } from "@/print/kit";
import { api } from "@/services/api";
import type { Slip, Two } from "@/types";

const grey = "text-[#55645e]";

/** Phiếu xác nhận đặt phòng để gửi khách: in, tải ảnh, chép chữ hoặc gửi email. */
export default function ConfirmPrint() {
  const { bookingId } = useParams();
  const { can } = useAuth();
  const url = `/bookings/${bookingId}/confirmation`;
  const query = useApi<Slip>(url);
  const paper = useRef<HTMLDivElement>(null);
  const image = useAction(), mark = useAction("Đã đánh dấu là đã gửi.");
  const mail = useConfirmEmail(Number(bookingId));
  const d = query.data;
  const sent = d?.sent_at && `Đã gửi ${d.sent_via === "EMAIL" ? "qua email" : "tận tay hoặc qua tin nhắn"} lúc ${dateTime(d.sent_at)}${d.sent_by && `, ${d.sent_by}`}.`;
  return (
    <PrintPage ref={paper} title={`Phiếu xác nhận ${d?.code ?? ""}`} foot={d?.code} back={`/manage/bookings/${bookingId}`}
      note={d && <>{sent || "Chưa gửi phiếu này cho khách."} Gửi bằng Zalo hoặc WhatsApp: tải ảnh hoặc chép chữ, gửi xong thì bấm Đã gửi.
        {d.missing.length > 0 && <p className="mt-1">Phiếu chưa có {d.missing.join(", ")}.{can("settings:manage") && <> Điền ở <Link className="font-semibold underline" to="/manage/settings?tab=contract">Cấu hình</Link>{d.missing.includes("nội quy") && <> và <Link className="font-semibold underline" to="/manage/site">Trang giới thiệu</Link></>}.</>}</p>}</>}
      tools={d && <>
        <button className={toolButton} onClick={(e) => void copy(d.text, e.currentTarget, "Đã chép chữ trên phiếu.")}><IconCopy className="size-4.5" />Chép chữ</button>
        <button className={toolButton} disabled={image.isPending} onClick={() => image.mutate(() => savePng(paper.current!, `phieu-xac-nhan-${d.code}`))}><IconDownload className="size-4.5" />Tải ảnh</button>
        <button className={toolButton} onClick={() => mail(d.code)}><IconMail className="size-4.5" />Gửi email</button>
        <button className={toolButton} disabled={mark.isPending} onClick={() => mark.mutate(() => api.post(`${url}/sent`))}><IconCheck className="size-4.5" />Đã gửi</button></>}>
      <Loaded query={query}>{(x) => {
        // Khách nước ngoài: tiếng Anh trước, tiếng Việt chữ nhạt bên cạnh. Khách Việt: chỉ tiếng Việt.
        const main = (t: Two) => (x.foreign ? t.en || t.vi : t.vi);
        const also = (t: Two) => (x.foreign && t.en && t.en !== t.vi ? t.vi : "");
        const L = ({ t }: { t: Two }) => <>{main(t)}{also(t) && <span className={`font-normal ${grey}`}> / {also(t)}</span>}</>;
        const text = (t: Two) => <><p className="whitespace-pre-line">{main(t)}</p>{also(t) && <p className={`mt-2 whitespace-pre-line text-[12px] ${grey}`}>{also(t)}</p>}</>;
        return (
          <div className="text-[13px] leading-[1.5]">
            {x.cover_id && <img src={sitePhotoUrl(x.cover_id)} alt="" className="mb-5 aspect-[3/1] w-full rounded-md object-cover" />}
            <Letterhead />
            <h1 className="mt-5 text-2xl leading-tight font-bold tracking-tight">{main(x.title)}</h1>{also(x.title) && <p className={grey}>{also(x.title)}</p>}
            <div className="mt-3">{text(x.greeting)}</div>
            <dl className="keep mt-4 grid gap-x-8 @lg:grid-cols-2">{x.facts.map((f) => <div key={f.label.vi} className="flex justify-between gap-4 border-b border-[#d6deda] py-1.5"><dt className={grey}>{main(f.label)}{also(f.label) && ` / ${also(f.label)}`}</dt><dd className="text-right font-semibold">{main(f.value)}</dd></div>)}</dl>
            <table className="keep mt-5 w-full border-collapse"><tbody>
              {x.lines.map((l, i) => <tr key={i} className="border-b border-[#d6deda] align-top"><td className="py-1.5 pr-3"><L t={l.label} /></td><td className={`px-3 py-1.5 text-right whitespace-nowrap ${grey}`}>{l.detail}</td><td className="py-1.5 text-right whitespace-nowrap tabular-nums">{money(l.amount)}</td></tr>)}
              {x.sums.map((l) => <tr key={l.label.vi} className={l.strong ? "border-t-2 border-[#17483a] font-bold" : ""}><td className="py-1.5 pr-3" colSpan={2}><L t={l.label} /></td><td className="py-1.5 text-right whitespace-nowrap tabular-nums">{money(l.amount)}</td></tr>)}
            </tbody></table>
            {x.notes.map((n) => <div key={n.vi} className="mt-3">{text(n)}</div>)}
            {x.blocks.map((b) => <section key={b.title.vi} className="keep mt-4"><h2 className="font-bold"><L t={b.title} /></h2><ul className="mt-1 list-disc space-y-0.5 pl-5">{b.items.map((t, i) => <li key={i}>{main(t)}{also(t) && <span className={`block text-[12px] ${grey}`}>{also(t)}</span>}</li>)}</ul></section>)}
            <div className="keep mt-5">{text(x.closing)}</div>
          </div>
        );
      }}</Loaded>
    </PrintPage>
  );
}

import { IconFileTypeDocx } from "@tabler/icons-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { DateInput } from "@/components/pickers";
import { useAction, useApi } from "@/features/useApi";
import { today } from "@/lib/format";
import { Blank, PrintPage, Stamp, toolButton } from "@/print/kit";
import { api } from "@/services/api";
import type { PaperView, Two } from "@/types";

const grey = "text-[#55645e]";
/** Tiếng Việt trước, tiếng Anh nhỏ hơn ngay dưới. */
const Both = ({ t }: { t: Two }) => <>{t.vi}{t.en && <span className={`block text-[12px] leading-[1.45] ${grey}`}>{t.en}</span>}</>;

/** Hợp đồng thuê và phụ lục. Máy chủ soạn chữ, nên bản in và file Word luôn giống nhau. */
export default function PaperPrint({ kind }: { kind: "contract" | "addendum" }) {
  const { id } = useParams();
  const [q, setQ] = useSearchParams();
  const contract = kind === "contract";
  const sign = q.get("sign") || today();
  const params = { id: id!, ...(contract && { sign }) };
  const query = useApi<PaperView>(`/papers/${kind}`, params);
  const word = useAction();
  const d = query.data;
  const name = contract ? "Hợp đồng thuê phòng" : "Phụ lục gia hạn";
  return (
    <PrintPage title={`${name} ${d?.number ?? ""}`} foot={d && `${name} ${d.number}`} back={d ? `/manage/bookings/${d.booking_id}` : "/manage/bookings"}
      note={<><b>Mẫu tham khảo.</b> Hãy nhờ luật sư xem lại trước khi ký lần đầu. Khung này không in ra giấy.
        {d && d.missing.length > 0 && <><p className="mt-2 font-semibold">Còn thiếu thông tin, trên giấy đang để dòng chấm:</p><ul className="mt-1 list-disc space-y-0.5 pl-5">{d.missing.map((m) => <li key={m.text}>{m.text}. <Link to={m.href} className="font-semibold underline">Điền ngay</Link></li>)}</ul></>}</>}
      tools={<>{contract && <div className="flex items-center gap-2 text-sm"><span>Ngày ký</span><div className="w-40 rounded-md bg-white text-[#14201c]"><DateInput aria-label="Ngày ký" value={sign} onChange={(v) => { if (v) setQ({ sign: v }, { replace: true }); }} /></div></div>}
        <button className={toolButton} disabled={word.isPending || !d} onClick={() => word.mutate(() => api.download(`/papers/${kind}/word`, { ...params, name: d!.number.replace(/\W/g, "") }))}><IconFileTypeDocx className="size-4.5" />Tải Word</button></>}>
      <Loaded query={query}>{(p) => (
        <div className="text-[13.5px] leading-[1.55]">
          <div className="text-center"><p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p><p className="inline-block border-b border-[#14201c] pb-0.5 font-bold">Độc lập – Tự do – Hạnh phúc</p></div>
          {p.cancelled && <Stamp>PHỤ LỤC ĐÃ HỦY / CANCELLED</Stamp>}
          <h1 className="mt-6 text-center text-[22px] leading-tight font-bold">{p.title.vi}</h1>
          <p className={`text-center ${grey}`}>{p.title.en}</p><p className="text-center">Số: <b>{p.number}</b></p>
          <p className="mt-4"><Both t={p.place} /></p>
          {p.parties.map((x) => <section key={x.title.vi} className="keep mt-3"><h2 className="font-bold text-[#17483a]">{x.title.vi} <span className={`text-[12px] font-normal ${grey}`}>/ {x.title.en}</span></h2>
            <dl className="mt-1 space-y-1">{x.rows.map((r) => <div key={r.label.vi} className="flex flex-wrap items-baseline gap-x-2"><dt>{r.label.vi} <span className={`text-[12px] ${grey}`}>/ {r.label.en}</span>:</dt><dd className="min-w-40 flex-1 font-semibold break-words">{r.value || <Blank w="100%" />}</dd></div>)}</dl></section>)}
          {p.clauses.map((c, n) => <section key={n} className="mt-4"><h2 className="font-bold break-after-avoid text-[#17483a]">Điều {n + 1}. {c.title.vi} <span className={`text-[12px] font-normal ${grey}`}>/ Article {n + 1}. {c.title.en}</span></h2>
            {c.items.map((t, i) => <div key={i} className="mt-1.5 flex gap-2 break-inside-avoid"><span className="w-7 shrink-0 tabular-nums">{n + 1}.{i + 1}</span><p className="min-w-0 flex-1 whitespace-pre-wrap"><Both t={t} /></p></div>)}</section>)}
          <div className="keep mt-8 grid grid-cols-2 gap-6 text-center">{p.signatures.map((s) => <div key={s.title.vi}><p className="font-bold">{s.title.vi}</p><p className={`text-[12px] ${grey}`}>{s.title.en}</p><p className="pt-[26mm] font-semibold">{s.name || " "}</p></div>)}</div>
        </div>
      )}</Loaded>
    </PrintPage>
  );
}

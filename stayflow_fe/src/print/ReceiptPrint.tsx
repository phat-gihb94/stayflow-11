import { useParams } from "react-router-dom";
import { Empty, Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { date, money } from "@/lib/format";
import { method } from "@/lib/labels";
import { Letterhead, PrintPage, Signatures, Stamp, Title } from "@/print/kit";
import { moneyWords } from "@/print/words";
import type { InvoiceDetail } from "@/types";

/** Các dòng của phiếu thu, phiếu hoàn và biên nhận cọc: nhãn, dấu hai chấm, nội dung trên dòng kẻ. */
export const Lines = ({ rows }: { rows: [string, string, React.ReactNode][] }) => (
  <dl className="mt-3 space-y-1">{rows.map(([vi, en, v]) => <div key={vi} className="grid grid-cols-[42%_1fr] items-baseline gap-x-3 @md:grid-cols-[15rem_1fr]"><dt>{vi} <span className="text-[11px] text-[#55645e]">/ {en}</span></dt><dd className="min-h-[1.5em] border-b border-dotted border-[#8b9a94] font-semibold">{v}</dd></div>)}</dl>
);
export const Amount = ({ n }: { n: number }) => <><span className="text-[17px] font-bold tabular-nums">{money(n)}</span></>;

export default function ReceiptPrint() {
  const { invoiceId, paymentId } = useParams();
  const query = useApi<InvoiceDetail>(`/invoices/${invoiceId}`);
  const p = query.data?.payments.find((x) => x.id === Number(paymentId));
  const back = p?.direction === "REFUND";
  const no = `${back ? "PC" : "PT"}-${String(paymentId).padStart(5, "0")}`;
  return (
    <PrintPage title={`${back ? "Phiếu hoàn tiền" : "Phiếu thu"} ${no}`} size="A5 landscape" back={`/manage/invoices/${invoiceId}`}>
      <Loaded query={query}>{(d) => p ? <>
        <Letterhead property={d.property} meta={[["Số No.", no], ["Ngày Date", date(p.paid_date)], ["Hóa đơn Invoice", d.number]]} />
        <Title vi={back ? "Phiếu hoàn tiền" : "Phiếu thu"} en={back ? "Refund voucher" : "Receipt"} />
        {p.voided_at && <Stamp>ĐÃ HỦY / VOID{p.void_reason && `: ${p.void_reason}`}</Stamp>}
        <Lines rows={[
          back ? ["Người nhận tiền", "Paid to", `${d.guest_name}, phòng ${d.room_number}`] : ["Người nộp tiền", "Received from", `${d.guest_name}, phòng ${d.room_number}`],
          ["Nội dung", "For", `${back ? "Hoàn tiền: " : ""}${d.title} (${date(d.period_start)} – ${date(d.period_end)})`],
          ["Số tiền", "Amount", <Amount n={p.amount} />], ["Bằng chữ", "In words", moneyWords(p.amount)], ["Hình thức", "Method", method[p.method]],
          ["Còn phải trả đến lúc in", "Balance due", money(d.status === "VOID" ? 0 : d.total - d.paid)],
        ]} />
        {!p.voided_at && <Signatures gap="15mm" people={back ? [["Người nhận tiền", "Payee", d.guest_name], ["Người chi tiền", "Paid by", p.received_by_name ?? ""]] : [["Người nộp tiền", "Payer", d.guest_name], ["Người thu tiền", "Collector", p.received_by_name ?? ""]]} />}
      </> : <Empty>Không tìm thấy khoản thu này trong hóa đơn {d.number}.</Empty>}</Loaded>
    </PrintPage>
  );
}

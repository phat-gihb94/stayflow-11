import { QRCodeSVG } from "qrcode.react";
import { Charges, TaxTable, sumRows } from "@/print/Charges";
import { Bi, Headline, Info, InfoGrid, Paper, SheetHead, Stamp, SubHead, Totals, useProperty, type InfoRow } from "@/print/kit";
import { moneyWords } from "@/print/words";
import { date, money, nightsBetween } from "@/lib/format";
import { method } from "@/lib/labels";
import type { InvoiceDetail } from "@/types";

const grey = "text-[#55645e]";
/**
 * Nội dung phiếu báo tiền song ngữ. Dùng chung cho trang hóa đơn, ảnh PNG và bản in; bản PDF gửi email vẽ lại y hệt ở internal/pdf.
 * Chỉ có hai cỡ chữ: lớn cho tên phiếu và số tiền phải trả, thường cho mọi thứ còn lại. Phân biệt bằng nét đậm và màu.
 */
export function InvoiceBody({ d }: { d: InvoiceDetail }) {
  const { data: info } = useProperty();
  const p = d.property, off = d.status === "VOID", due = off ? 0 : d.total - d.paid;
  const stay = d.kind === "STAY";
  const paid = d.payments.filter((x) => !x.voided_at);
  const [head, vi, en] = off ? ["Đã hủy", "", "Void"] : due > 0 ? [`${money(due)} còn phải trả`, `Hạn trả ${date(d.due_date)}`, `Amount due by ${date(d.due_date)}`] : due < 0 ? [`${money(-due)} trả dư`, "", "Overpaid"] : ["Đã trả đủ", "", "Paid in full"];
  const from = date(d.period_start), to = date(d.period_end);
  return (
    <div className="text-[13px] leading-normal">
      <SheetHead vi="Phiếu báo tiền" en="Payment notice" property={p} />
      {off && <Stamp>ĐÃ HỦY / VOID{d.void_reason && `: ${d.void_reason}`}</Stamp>}
      <InfoGrid>
        <Info rows={[["Khách", "Guest", d.guest_name], ["Phòng", "Room", d.room_number], ...(stay
          ? [["Nhận phòng", "Check-in", info ? `${from}, từ ${info.check_in_time}` : from], ["Trả phòng", "Check-out", info ? `${to}, trước ${info.check_out_time}` : to]] as InfoRow[]
          : [["Từ ngày", "From", from], ["Đến ngày", "To", to]] as InfoRow[])]} />
        <Info rows={[["Số phiếu", "No.", d.number], ["Ngày lập", "Issued", date(d.created_at)], ["Đặt phòng", "Booking", d.booking_code], ...(stay ? [["Số đêm", "Nights", String(nightsBetween(d.period_start, d.period_end))]] as InfoRow[] : [])]} />
      </InfoGrid>
      <Headline text={head} vi={vi} en={en} />
      <div className="mt-5"><Charges d={d} /></div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-56"><TaxTable d={d} /></div>
        <Totals rows={[...sumRows(d), ["Đã trả", "Paid", d.paid], due < 0 ? ["Trả dư", "Overpaid", -due] : ["Còn phải trả", "Amount due", due]]} />
      </div>
      {!off && <p className="mt-2 @md:text-right"><span className={grey}>Bằng chữ:</span> {moneyWords(due > 0 ? due : d.total)}</p>}
      <div className="mt-6 grid gap-x-10 gap-y-6 @lg:grid-cols-2">
        {d.qr && due > 0 && <section className="keep"><SubHead vi="Quét để trả tiền" en="Scan to pay" /><div className="mt-2 flex gap-4"><QRCodeSVG value={d.qr} size={112} level="M" className="shrink-0" /><div className="min-w-0"><p>{p.bank_name}</p><p className="font-bold tabular-nums">{p.bank_account_no}</p><p>{p.bank_account_name}</p><p className="mt-1.5">Nội dung: <b className="whitespace-nowrap">{d.number}</b></p></div></div></section>}
        {d.pay_note && due > 0 && <section className="keep"><h2 className="font-bold">How to pay <span className={`font-normal ${grey}`}>Cách trả tiền</span></h2><p className="mt-1.5 break-words">{d.pay_note}</p></section>}
        {paid.length > 0 && <section className="keep"><SubHead vi="Đã nhận" en="Payments received" /><ul className="mt-1">{paid.map((x) => <li key={x.id} className="flex justify-between gap-4 border-b border-[#d6deda] py-1.5"><span>{date(x.paid_date)}, {x.direction === "REFUND" ? "hoàn tiền, " : ""}{method[x.method].toLowerCase()}</span><span className="tabular-nums">{money(x.direction === "REFUND" ? -x.amount : x.amount)}</span></li>)}</ul></section>}
      </div>
      <footer className="mt-7 border-t border-[#d6deda] pt-3">{(d.texts.thanks_vi || d.texts.thanks_en) && <p>{d.texts.thanks_vi} <span className={grey}>{d.texts.thanks_en}</span></p>}<p className={grey}><Bi vi="Phiếu này không thay cho hóa đơn điện tử" en="This is not a tax invoice" /></p></footer>
    </div>
  );
}

/** Tờ phiếu nằm trong trang hóa đơn. */
export const InvoicePaper = ({ d, ref }: { d: InvoiceDetail; ref: React.Ref<HTMLDivElement> }) => <Paper ref={ref} className="rounded-xl border"><InvoiceBody d={d} /></Paper>;

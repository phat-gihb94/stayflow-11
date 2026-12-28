import { useQueries } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import { Empty, Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { date, dateTime, money, nightsBetween, num, today } from "@/lib/format";
import { method, readingKind } from "@/lib/labels";
import { Charges, TaxTable, sumRows } from "@/print/Charges";
import { Headline, Info, InfoGrid, PrintPage, SheetHead, Signatures, SubHead, Table, Totals, dayOf } from "@/print/kit";
import { moneyWords } from "@/print/words";
import { api } from "@/services/api";
import type { BookingDetail, InvoiceDetail } from "@/types";

const deposit: Record<string, string> = { RECEIVED: "Nhận cọc / Received", APPLIED: "Cấn trừ hóa đơn / Applied to invoice", REFUNDED: "Hoàn cọc / Refunded", FORFEITED: "Giữ cọc / Retained" };

const grey = "text-[#55645e]";
const Part = ({ vi, en, children }: { vi: string; en: string; children: ReactNode }) => <section className="mt-6"><SubHead vi={vi} en={en} /><div className="mt-2">{children}</div></section>;

export default function SettlementPrint() {
  const { bookingId } = useParams();
  const query = useApi<BookingDetail>(`/bookings/${bookingId}`);
  const b = query.data, long = b?.type === "LONG_TERM";
  const live = b?.money?.invoices.filter((i) => i.status !== "VOID") ?? [];
  // Khách theo tháng có thể có hàng chục phiếu: chỉ in chi tiết phiếu cuối, các phiếu trước ở bảng tổng hợp.
  const detail = useQueries({ queries: (long ? live.slice(-1) : live).map((i) => ({ queryKey: [`/invoices/${i.id}`, undefined], queryFn: () => api.get<InvoiceDetail>(`/invoices/${i.id}`) })) });
  const done = b?.status === "CHECKED_OUT";
  return (
    <PrintPage title={`Quyết toán ${b?.code ?? ""}`} foot={b?.code} back={`/manage/bookings/${bookingId}`} note={b && !done && "Khách chưa trả phòng nên đây là bản tạm tính. Hãy in lại sau khi bấm Trả phòng để có số cuối cùng."}>
      <Loaded query={query}>{(b) => {
        if (!b.money) return <Empty>Bạn không có quyền xem tiền của đặt phòng này.</Empty>;
        const { payments, deposits, deposit_held: held } = b.money;
        const total = live.reduce((a, i) => a + i.total, 0), paid = live.reduce((a, i) => a + i.paid, 0), due = total - paid;
        const pending = b.pending_charges.reduce((a, c) => a + c.quantity * c.unit_price, 0);
        const net = due + pending - held; // dương: khách trả thêm, âm: nhà hoàn cho khách
        const left = b.actual_check_out_at ? dayOf(b.actual_check_out_at) : b.check_out;
        const ends = b.readings.length > 1 ? [b.readings[0], b.readings[b.readings.length - 1]] : [];
        return <div className="text-[13px] leading-normal">
          <SheetHead vi={done ? "Quyết toán trả phòng" : "Quyết toán tạm tính"} en={done ? "Check-out statement" : "Provisional check-out statement"} />
          <InfoGrid>
            <Info rows={[["Khách", "Guest", b.guest_name], ["Phòng", "Room", b.room_number], ["Nhận phòng", "Check-in", date(b.check_in)], ["Trả phòng", "Check-out", date(left)]]} />
            <Info rows={[["Đặt phòng", "Booking", b.code], ["Ngày lập", "Issued", date(today())], long ? ["Hình thức", "Stay type", "Thuê tháng"] : ["Số đêm", "Nights", String(nightsBetween(b.check_in, b.check_out))]]} />
          </InfoGrid>
          {net > 0 ? <Headline text={`${money(net)} khách trả thêm`} en="Balance due from guest" /> : net < 0 ? <Headline text={`${money(-net)} hoàn cho khách`} en="Refund to guest" /> : <Headline text="Đã đủ" en="Settled, nothing due" />}
          {live.length > 1 && <Part vi="Các hóa đơn" en="Invoices">
            <Table even minWidth="560px" cols={[{ vi: "Nội dung", en: "Description" }, { vi: "Kỳ", en: "Period", w: "25%" }, { vi: "Tổng", en: "Total", right: true, w: "15%" }, { vi: "Đã trả", en: "Paid", right: true, w: "15%" }, { vi: "Còn lại", en: "Due", right: true, w: "15%" }]}
              rows={live.map((i) => [<>{i.title} <span className="whitespace-nowrap text-[#55645e]">{i.number}</span></>, `${date(i.period_start)} – ${date(i.period_end)}`, money(i.total), money(i.paid), money(i.total - i.paid)])} foot={["Cộng", "", money(total), money(paid), money(due)]} /></Part>}
          {detail.map(({ data: d }) => d && <Part key={d.id} vi={live.length > 1 ? `Chi tiết ${d.number}` : "Các khoản"} en="Charges"><Charges d={d} />
            {d.tax_mode !== "NONE" && d.tax_total !== 0 && <div className="mt-3 flex flex-wrap items-start justify-between gap-x-8 gap-y-3"><div className="min-w-0 flex-1 basis-56"><TaxTable d={d} /></div><Totals rows={sumRows(d)} /></div>}</Part>)}
          {pending !== 0 && <Part vi="Khoản chưa vào hóa đơn" en="Not yet invoiced"><Table even cols={[{ vi: "Khoản", en: "Item" }, { vi: "SL", en: "Qty", right: true, w: "12%" }, { vi: "Thành tiền", en: "Amount", right: true, w: "20%" }]} rows={b.pending_charges.map((c) => [c.description, num(c.quantity), money(c.quantity * c.unit_price)])} /></Part>}
          {payments.some((p) => !p.voided_at) && <Part vi="Các lần thanh toán" en="Payments">
            <Table even cols={[{ vi: "Ngày", en: "Date", w: "16%" }, { vi: "Hóa đơn", en: "Invoice" }, { vi: "Hình thức", en: "Method", w: "26%" }, { vi: "Số tiền", en: "Amount", right: true, w: "22%" }]}
              rows={payments.filter((p) => !p.voided_at).map((p) => [date(p.paid_date), p.invoice_number, `${p.direction === "REFUND" ? "Hoàn tiền, " : ""}${method[p.method]}`, money(p.direction === "REFUND" ? -p.amount : p.amount)])} /></Part>}
          {deposits.some((d) => !d.voided_at) && <Part vi="Sổ tiền cọc" en="Deposit ledger">
            <Table even cols={[{ vi: "Ngày", en: "Date", w: "16%" }, { vi: "Diễn giải", en: "Entry" }, { vi: "Hình thức", en: "Method", w: "26%" }, { vi: "Số tiền", en: "Amount", right: true, w: "22%" }]}
              rows={deposits.filter((d) => !d.voided_at).map((d) => [date(d.date), deposit[d.type], d.method === "DEPOSIT" ? "–" : method[d.method], money(d.type === "RECEIVED" ? d.amount : -d.amount)])} foot={["Đang giữ", "", "", money(held)]} /></Part>}
          {ends.length > 0 && <Part vi="Đồng hồ điện nước" en="Meters"><Table even cols={[{ vi: "Ngày", en: "Date", w: "16%" }, { vi: "Lúc", en: "Reading" }, { vi: "Điện", en: "Electric (kWh)", right: true, w: "26%" }, { vi: "Nước", en: "Water (m³)", right: true, w: "22%" }]} rows={ends.map((r) => [date(r.read_date), readingKind[r.kind], num(r.electric), num(r.water)])} /></Part>}
          <section className="keep">
            <div className="mt-5 flex justify-end"><Totals rows={[["Tổng hóa đơn", "Invoiced", total], ["Đã trả", "Paid", paid && -paid], ...(pending ? [["Chưa vào hóa đơn", "Not invoiced", pending] as [string, string, number]] : []), ...(held ? [["Trừ tiền cọc", "Deposit held", -held] as [string, string, number]] : []), net < 0 ? ["Hoàn cho khách", "Refund", -net] : ["Khách trả thêm", "Balance due", net]]} /></div>
            {net !== 0 && <p className="mt-2 @md:text-right"><span className={grey}>Bằng chữ:</span> {moneyWords(Math.abs(net))}</p>}
            <p className="mt-6">Hai bên đã đối chiếu và thống nhất số liệu trên. <span className="text-[#55645e]">Both parties have checked and agreed to the figures above.</span></p>
            <Signatures even gap="16mm" people={[["Khách thuê", "Guest", b.guest_name], ["Đại diện nhà", "For the property"]]} />
          </section>
          <p className={`mt-5 ${grey}`}>In lúc {dateTime(new Date().toISOString())}</p>
        </div>;
      }}</Loaded>
    </PrintPage>
  );
}

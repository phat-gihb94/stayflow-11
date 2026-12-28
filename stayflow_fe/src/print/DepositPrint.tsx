import { useParams } from "react-router-dom";
import { Empty, Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { date, money } from "@/lib/format";
import { method } from "@/lib/labels";
import { Letterhead, PrintPage, Signatures, Stamp, Title } from "@/print/kit";
import { Amount, Lines } from "@/print/ReceiptPrint";
import { moneyWords } from "@/print/words";
import type { BookingDetail } from "@/types";

// [tiêu đề Việt, Anh, mã, nội dung, ghi chú cuối]
const kinds: Record<string, [string, string, string, string, string]> = {
  RECEIVED: ["BIÊN NHẬN TIỀN CỌC", "Deposit receipt", "BNC", "Tiền cọc thuê phòng", "Khi trả phòng, tiền cọc được trừ các khoản còn nợ và hư hỏng (nếu có), phần còn lại hoàn cho khách. / At check-out, unpaid bills and damage are deducted from the deposit and the rest is refunded."],
  REFUNDED: ["PHIẾU HOÀN TIỀN CỌC", "Deposit refund", "HC", "Hoàn tiền cọc thuê phòng", "Khách đã nhận lại số tiền trên. / The guest has received the amount above."],
  APPLIED: ["PHIẾU CẤN TRỪ TIỀN CỌC", "Deposit applied to invoice", "CT", "Cấn trừ tiền cọc vào hóa đơn", "Số tiền trên được lấy từ tiền cọc để trả hóa đơn. / The amount above was taken from the deposit to pay an invoice."],
  FORFEITED: ["PHIẾU GIỮ TIỀN CỌC", "Deposit retained", "GC", "Tiền cọc không hoàn lại", "Số tiền cọc trên không hoàn lại cho khách. / The deposit above is not refunded."],
};

export default function DepositPrint() {
  const { bookingId, depositId } = useParams();
  const query = useApi<BookingDetail>(`/bookings/${bookingId}`);
  const x = query.data?.money?.deposits.find((i) => i.id === Number(depositId));
  const [vi, en, code, what, note] = kinds[x?.type ?? "RECEIVED"];
  const no = `${code}-${String(depositId).padStart(5, "0")}`;
  const refund = x?.type === "REFUNDED";
  return (
    <PrintPage title={`${vi[0]}${vi.slice(1).toLowerCase()} ${no}`} size="A5 landscape" back={`/manage/bookings/${bookingId}`}>
      <Loaded query={query}>{(b) => x ? <>
        <Letterhead meta={[["Số No.", no], ["Ngày Date", date(x.date)], ["Đặt phòng Booking", b.code]]} />
        <Title vi={vi[0] + vi.slice(1).toLowerCase()} en={en} />
        {x.voided_at && <Stamp>ĐÃ HỦY / VOID</Stamp>}
        <Lines rows={[
          refund ? ["Người nhận tiền", "Paid to", b.guest_name] : ["Người đặt cọc", "Received from", b.guest_name],
          ["Nội dung", "For", `${what} ${b.room_number}, ${date(b.check_in)} – ${date(b.check_out)}`],
          ["Số tiền", "Amount", <Amount n={x.amount} />], ["Bằng chữ", "In words", moneyWords(x.amount)], ...(x.method !== "DEPOSIT" ? [["Hình thức", "Method", method[x.method]] as [string, string, string]] : []),
          ...(x.type === "RECEIVED" && x.amount !== b.deposit_required ? [["Tiền cọc thỏa thuận", "Agreed deposit", money(b.deposit_required)] as [string, string, string]] : []),
        ]} />
        <p className="keep mt-3 text-[11px] leading-snug">{note}</p>
        {!x.voided_at && <Signatures gap="12mm" people={[refund ? ["Người nhận tiền", "Payee", b.guest_name] : ["Khách thuê", "Guest", b.guest_name], refund ? ["Người chi tiền", "Paid by"] : ["Đại diện nhà", "For the property"]]} />}
      </> : <Empty>Không tìm thấy khoản cọc này.</Empty>}</Loaded>
    </PrintPage>
  );
}

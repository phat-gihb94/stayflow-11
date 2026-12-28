import { QRCodeSVG } from "qrcode.react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { money } from "@/lib/format";
import { Letterhead, PrintPage, Title, Totals } from "@/print/kit";
import type { DepositSlip } from "@/types";

const grey = "text-[#55645e]";

/** Phiếu để khách chuyển tiền cọc. In phiếu này chưa ghi nhận tiền; tiền về rồi mới bấm Ghi tiền cọc. */
export default function DepositSlipPrint() {
  const { bookingId } = useParams();
  const [q] = useSearchParams();
  const query = useApi<DepositSlip>("/papers/deposit", { id: bookingId!, ...(q.get("amount") && { amount: q.get("amount")! }) });
  const d = query.data;
  return (
    <PrintPage title={`Phiếu chuyển tiền cọc ${d?.code ?? ""}`} size="A5 landscape" back={`/manage/bookings/${bookingId}`}
      note={<>{d && !d.qr && <p className="font-semibold">Chưa có tài khoản nhận tiền nên phiếu chưa có mã QR. <Link className="underline" to="/manage/settings">Điền ở Cấu hình</Link>.</p>}In phiếu này chưa phải là đã nhận tiền. Khi tiền về tài khoản, mở đặt phòng và bấm Ghi tiền cọc.</>}>
      <Loaded query={query}>{(x) => (
        <div className="text-[13px]">
          <Letterhead meta={[["Đặt phòng Booking", x.code], ["Phòng Room", x.room]]} />
          <div className="mt-1 grid items-start gap-x-8 gap-y-4 @lg:grid-cols-[1fr_auto]">
            <div>
              <Title vi="Phiếu chuyển tiền cọc" en="Deposit payment slip" />
              <p className="mt-2">Khách <span className={grey}>/ Guest</span>: <b>{x.guest}</b></p>
              <Totals className="mt-3 @md:w-full" rows={[["Tiền cọc thỏa thuận", "Agreed deposit", x.required], ["Đã nhận", "Received", x.held], ...(x.left ? [["Còn lại, trả sau", "Left for later", x.left] as [string, string, number]] : []), ["Chuyển lần này", "Pay now", x.amount]]} />
              <p className="mt-3 leading-snug">Tiền cọc được giữ riêng, không phải tiền thuê trả trước.<span className={`block text-[12px] ${grey}`}>The deposit is held separately and is not prepaid rent.</span></p>
            </div>
            {x.qr && <div className="keep mt-6 text-center"><QRCodeSVG value={x.qr} size={168} level="M" className="mx-auto" /><p className="mt-2 font-bold">{x.bank}</p><p className="tabular-nums">{x.account}</p><p>{x.holder}</p><p className="mt-1">Nội dung <span className={grey}>/ Note</span>: <b>{x.note}</b></p><p className="font-bold tabular-nums">{money(x.amount)}</p></div>}
          </div>
        </div>
      )}</Loaded>
    </PrintPage>
  );
}

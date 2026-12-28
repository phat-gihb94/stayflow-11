import { useParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useAuth } from "@/contexts/AuthContext";
import { useBookingAssets } from "@/features/booking-assets";
import { useApi } from "@/features/useApi";
import { date, money, num } from "@/lib/format";
import { assetCondition, assetIssue, idType } from "@/lib/labels";
import { Bi, Blank, dayOf, Facts, Heading, Letterhead, PrintPage, Signatures, Table, Title } from "@/print/kit";
import type { BookingAsset, BookingDetail, GuestDetail } from "@/types";

const terms: [string, string][] = [
  ["Hai bên đã cùng kiểm tra phòng và các tài sản ghi trong bảng trên.", "Both parties have checked the room and the items listed above together."],
  ["Khách báo ngay cho bên giao nếu phát hiện món thiếu hoặc hỏng mà bảng chưa ghi.", "The guest shall promptly report any missing or damaged item not noted above."],
  ["Khi trả phòng, món bị mất hoặc hỏng do khách được bồi thường theo giá trong bảng, có xét mức hao mòn. Món để trống giá thì tính theo giá thị trường. Hao mòn do dùng bình thường không phải đền.", "At check-out, items lost or damaged by the guest are compensated at the listed price, taking depreciation into account. Items without a listed price are charged at market value. Normal wear and tear is not charged."],
];

function result(a: BookingAsset, checked: boolean) {
  const found = (["DAMAGED", "LOST"] as const).flatMap((k) => { const n = a.issues.filter((i) => i.kind === k).reduce((x, i) => x + i.quantity, 0); return n ? [`${assetIssue[k].vi} / ${assetIssue[k].en}: ${n}`] : []; });
  return found.join(", ") || (checked ? "Đủ / OK" : "");
}

/** Một tờ ký hai lần: lúc nhận và lúc trả phòng. Phần chưa có thì chừa trống để ghi tay. */
export default function HandoverPrint() {
  const { bookingId } = useParams();
  const { can, user } = useAuth();
  const query = useApi<BookingDetail>(`/bookings/${bookingId}`);
  const assets = useBookingAssets(bookingId);
  const b = query.data;
  const { data: guest } = useApi<GuestDetail>(b && can("guests:sensitive") ? `/guests/${b.primary_guest_id}` : null);
  const ended = b?.status === "CANCELLED" || b?.status === "NO_SHOW";
  const note = ended ? "Đặt phòng này đã hủy nên không lập biên bản." : assets.data?.draft ? "Khách chưa nhận phòng: đây là bản xem trước theo danh sách hiện có của phòng." : undefined;
  return (
    <PrintPage title={`Biên bản bàn giao ${b?.code ?? ""}`} foot={b?.code} back={`/manage/bookings/${bookingId}`} note={note}>
      <Loaded query={query}>{(b) => <Loaded query={assets}>{(d) => {
        if (ended) return <p>Không có biên bản.</p>;
        const items = d.items.filter((a) => a.room_id === b.room_id), long = b.type === "LONG_TERM";
        // Đã chuyển phòng lúc đang ở: biên bản của phòng hiện tại tính từ ngày chuyển.
        const moved = b.actual_check_in_at ? b.changes.filter((c) => c.type === "MOVE_ROOM" && c.created_at > b.actual_check_in_at!).at(-1) : undefined;
        const from = moved ? dayOf(moved.created_at) : b.actual_check_in_at ? dayOf(b.actual_check_in_at) : b.check_in;
        const start = b.readings.filter((r) => r.kind === "MOVE_IN" || r.kind === "NEW_START").at(-1), end = b.readings.find((r) => r.kind === "MOVE_OUT");
        const id = guest?.private?.id_number;
        return <>
          <Letterhead meta={[["Đặt phòng Booking", b.code], ["Phòng Room", b.room_number]]} />
          <Title center vi="Biên bản bàn giao phòng và tài sản" en="Room and inventory handover record" />
          <Facts cols={3} className="mt-5" items={[["Khách thuê", "Guest", b.guest_name], [guest ? idType[guest.id_type] : "Số giấy tờ", "ID / passport no.", id], ["Phòng", "Room", b.room_number], [moved ? "Ngày chuyển vào" : "Ngày nhận phòng", moved ? "Moved in" : "Check-in", date(from)], ["Ngày trả phòng", "Check-out", date(b.actual_check_out_at ? dayOf(b.actual_check_out_at) : b.check_out)], ["Mã đặt phòng", "Booking code", b.code]]} />
          <Heading vi="Tài sản bàn giao" en="Inventory" />
          <Table lined dense cols={[{ vi: "TT", en: "No.", w: "6%", center: true }, { vi: "Tài sản", en: "Item" }, { vi: "SL", en: "Qty", w: "7%", right: true }, { vi: "Khi giao", en: "Condition", w: "23%" }, { vi: "Giá đền 1 cái", en: "Unit price", w: "15%", right: true }, { vi: "Khi trả phòng", en: "At check-out", w: "20%" }]} empty="Phòng chưa có danh sách tài sản"
            rows={items.map((a, i) => [i + 1, <Bi vi={<span className="font-medium">{a.name}</span>} en={a.name_en} />, num(a.quantity), <><Bi {...assetCondition[a.condition]} />{a.note && <span className="block text-[11px] text-[#55645e]">{a.note}</span>}</>, a.price ? money(a.price) : "", result(a, d.checked_at !== null)])} />
          {long && <div className="keep mt-3 space-y-1 text-[13px]">{([["Khi nhận phòng", "At check-in", start], ["Khi trả phòng", "At check-out", end]] as const).map(([vi, en, r]) => <p key={vi}><Bi vi={<b>{vi}</b>} en={en} />: <Bi vi="Điện" en="Electricity" /> {r ? <b>{num(r.electric)}</b> : <Blank w="22mm" />} kWh, <Bi vi="nước" en="Water" /> {r ? <b>{num(r.water)}</b> : <Blank w="22mm" />} m³</p>)}</div>}
          <ol className="keep mt-4 space-y-1.5 text-xs leading-snug">{terms.map(([vi, en], i) => <li key={vi} className="grid gap-x-5 @lg:grid-cols-2"><span className="flex gap-2"><b className="w-3 shrink-0">{i + 1}</b>{vi}</span><span className="pl-5 text-[#55645e] @lg:pl-0">{en}</span></li>)}</ol>
          {([["Khi nhận phòng", "At check-in", user?.full_name], ["Khi trả phòng", "At check-out", ""]] as const).map(([vi, en, staff]) => (
            <section key={vi} className="keep mt-5 border-t border-[#b9c7c1] pt-3 [&>div]:mt-2">
              <p className="flex flex-wrap justify-between gap-2 text-[13px]"><span><Bi vi={<b>{vi}</b>} en={en} /></span><span><Bi vi="Ngày" en="Date" />: <Blank w="32mm" /></span></p>
              <Signatures gap="16mm" people={[["Bên giao", "Property representative", staff || undefined], ["Khách thuê", "Guest", b.guest_name]]} />
            </section>))}
        </>;
      }}</Loaded>}</Loaded>
    </PrintPage>
  );
}

import type { ReactNode } from "react";
import { useParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/features/useApi";
import { country, date, money, num } from "@/lib/format";
import { gender, idType } from "@/lib/labels";
import { Blank, PrintPage, Signatures, splitLines, Table, useProperty } from "@/print/kit";
import { moneyWords } from "@/print/words";
import type { BookingDetail, GuestDetail, Room, Settings } from "@/types";

const Line = ({ label, children }: { label: string; children?: ReactNode }) => <div className="flex items-baseline gap-2"><dt className="shrink-0">{label}:</dt><dd className={`min-w-0 flex-1 ${children ? "font-semibold" : "border-b border-dotted border-[#14201c]"}`}>{children || " "}</dd></div>;
const Article = ({ n, vi, en, items }: { n: number; vi: string; en: string; items: ReactNode[] }) => (
  <section className="mt-4"><h2 className="font-bold text-[#17483a]">Điều {n}. {vi} <span className="text-[12px] font-normal text-[#55645e]">/ Article {n}. {en}</span></h2>
    {items.map((x, i) => <p key={i} className="mt-1 pl-9 -indent-9"><span className="inline-block w-9 indent-0">{n}.{i + 1}</span>{x}</p>)}</section>
);

export default function ContractPrint() {
  const { bookingId } = useParams();
  const { can } = useAuth();
  const query = useApi<BookingDetail>(`/bookings/${bookingId}`);
  const b = query.data;
  const { data: p } = useProperty();
  const { data: guest } = useApi<GuestDetail>(b && can("guests:view") ? `/guests/${b.primary_guest_id}` : null);
  const { data: rooms } = useApi<Room[]>(can("rooms:view") ? "/rooms" : null);
  const { data: cfg } = useApi<Settings>(can("settings:manage") ? "/settings" : null);
  return (
    <PrintPage title={`Hợp đồng thuê phòng ${b?.code ?? ""}`} foot={b && `Hợp đồng ${b.code}`} back={`/manage/bookings/${bookingId}`}
      note={<><b>Mẫu tham khảo, chưa phải văn bản pháp lý hoàn chỉnh.</b> Hãy nhờ luật sư xem lại trước khi ký. Chỗ chấm là thông tin app chưa có, điền bằng tay sau khi in. Dòng này không in ra giấy.</>}>
      <Loaded query={query}>{(b) => {
        const g = guest?.private, room = rooms?.find((r) => r.id === b.room_id), start = b.readings.find((r) => r.kind === "MOVE_IN");
        const others = b.guests.filter((x) => x.guest_id !== b.primary_guest_id);
        const sum = (n?: number | null, w = "30mm") => (n ? <><b>{money(n)}</b> ({moneyWords(n)})</> : <Blank w={w} />);
        const unit = (n: number | null | undefined, u: string) => (n ? <b>{money(n)}/{u}</b> : <><Blank w="26mm" /> đồng/{u}</>);
        return <div className="text-[13.5px] leading-[1.6]">
          <div className="text-center"><p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p><p className="inline-block border-b border-[#14201c] pb-0.5 font-bold">Độc lập – Tự do – Hạnh phúc</p></div>
          <h1 className="mt-6 text-center text-[22px] font-bold">HỢP ĐỒNG THUÊ PHÒNG</h1>
          <p className="text-center text-[#55645e]">Room lease agreement</p><p className="text-center">Số: <b>{b.code}</b></p>
          <p className="mt-4">Hôm nay, ngày <Blank w="9mm" /> tháng <Blank w="9mm" /> năm <Blank w="14mm" />, tại {p?.address || <Blank w="70mm" />}, hai bên gồm:</p>
          <section className="keep mt-3"><h2 className="font-bold text-[#17483a]">BÊN CHO THUÊ (Bên A) <span className="text-[12px] font-normal text-[#55645e]">/ Landlord (Party A)</span></h2>
            <dl className="mt-1 grid gap-x-6 gap-y-1 @lg:grid-cols-2"><Line label="Ông/Bà" /><Line label="Ngày sinh" /><Line label="Số CCCD" /><Line label="Cấp ngày, nơi cấp" /><Line label="Điện thoại">{p?.phone}</Line><Line label="Email">{p?.email}</Line><div className="@lg:col-span-2"><Line label="Địa chỉ thường trú" /></div><div className="@lg:col-span-2"><Line label="Tài khoản nhận tiền" /></div></dl></section>
          <section className="keep mt-3"><h2 className="font-bold text-[#17483a]">BÊN THUÊ (Bên B) <span className="text-[12px] font-normal text-[#55645e]">/ Tenant (Party B)</span></h2>
            <dl className="mt-1 grid gap-x-6 gap-y-1 @lg:grid-cols-2"><Line label="Ông/Bà">{b.guest_name}</Line><Line label="Ngày sinh">{g?.date_of_birth && date(g.date_of_birth)}</Line><Line label="Quốc tịch">{country(b.nationality)}</Line><Line label="Giới tính">{guest?.gender && gender[guest.gender]}</Line><Line label={guest ? `Số ${idType[guest.id_type].toLowerCase().replace("cccd", "CCCD")}` : "Số giấy tờ"}>{g?.id_number}</Line><Line label="Cấp ngày, nơi cấp" /><Line label="Điện thoại">{g?.phone}</Line><Line label="Email">{g?.email}</Line><div className="@lg:col-span-2"><Line label="Địa chỉ thường trú" /></div></dl></section>
          <p className="mt-3">Hai bên thống nhất ký hợp đồng thuê phòng với các điều khoản sau:</p>
          <Article n={1} vi="Phòng cho thuê" en="Premises" items={[
            <>Bên A cho Bên B thuê phòng <b>{b.room_number}</b>{room && <>, tầng {room.floor}, loại {room.room_type}, diện tích {num(room.area_m2)} m²</>}, tại {p?.address || <Blank w="80mm" />}.</>,
            <>Mục đích thuê: để ở. Số người ở tối đa: <b>{b.max_guests}</b>. {others.length > 0 && <>Người ở cùng: <b>{others.map((x) => x.full_name).join(", ")}</b>. </>}Thêm người ở phải được Bên A đồng ý trước.</>,
            "Trang thiết bị trong phòng được ghi trong biên bản bàn giao kèm theo, có chữ ký của hai bên."]} />
          <Article n={2} vi="Thời hạn thuê" en="Term" items={[<>Từ ngày <b>{date(b.check_in)}</b> đến ngày <b>{date(b.check_out)}</b>.</>, <>Muốn gia hạn, Bên B báo Bên A trước ít nhất <Blank w="12mm" /> ngày. Hai bên thỏa thuận lại giá và ký phụ lục.</>]} />
          <Article n={3} vi="Giá thuê và thanh toán" en="Rent and payment" items={[
            <>Giá thuê: {sum(b.monthly_price)} mỗi tháng, giữ nguyên trong thời hạn hợp đồng.</>, <>Trả tiền mỗi tháng một lần, chậm nhất ngày <Blank w="10mm" /> hằng tháng, bằng tiền mặt hoặc chuyển khoản. Bên A gửi phiếu báo tiền trước ngày đó.</>,
            cfg?.odd_month_tiers.length ? <>Tháng ở không trọn tính theo số đêm: {cfg.odd_month_tiers.map((t) => `đến ${t.max_nights} đêm ${t.percent}%`).join(", ")}, nhiều hơn tính 100% giá tháng.</> : <>Tháng ở không trọn tính như sau: <Blank w="90mm" />.</>]} />
          <Article n={4} vi="Tiền cọc" en="Deposit" items={[
            <>Bên B đặt cọc cho Bên A: {sum(b.deposit_required, "50mm")}. Bên A giao biên nhận khi nhận tiền.</>, <>Khi hết hạn hoặc chấm dứt đúng thỏa thuận, Bên A hoàn cọc trong vòng <Blank w="12mm" /> ngày, sau khi trừ tiền thuê, điện nước, phí còn nợ và chi phí sửa chữa hư hỏng do Bên B gây ra (nếu có).</>, <>Trường hợp tiền cọc không được hoàn lại: <Blank w="85mm" />.</>]} />
          <Article n={5} vi="Điện, nước và phí khác" en="Utilities and fees" items={[
            <>Điện: {unit(cfg?.electric_unit_price, "kWh")}. Nước: {unit(cfg?.water_unit_price, "m³")}. Tính theo đồng hồ riêng của phòng.</>, <>Chỉ số lúc nhận phòng: điện {start ? <b>{num(start.electric)}</b> : <Blank w="20mm" />} kWh, nước {start ? <b>{num(start.water)}</b> : <Blank w="20mm" />} m³.</>,
            b.fees.length ? "Phí cố định hằng tháng:" : <>Phí cố định hằng tháng (Internet, rác, gửi xe...): <Blank w="75mm" />.</>]} />
          {b.fees.length > 0 && <div className="mt-1.5 pl-9"><Table cols={[{ vi: "Khoản phí", en: "Fee" }, { vi: "Số tiền mỗi tháng", en: "Per month", right: true, w: "35%" }]} rows={b.fees.map((f) => [f.quantity > 1 ? `${f.name} × ${f.quantity}` : f.name, money(f.amount * f.quantity)])} /></div>}
          <Article n={6} vi="Trách nhiệm của Bên A" en="Landlord's obligations" items={["Giao phòng đúng ngày, đúng tình trạng ghi trong biên bản bàn giao và bảo đảm Bên B được sử dụng phòng trọn vẹn trong thời hạn thuê.", "Sửa chữa kịp thời hư hỏng không do lỗi của Bên B. Báo trước khi cần vào phòng, trừ trường hợp khẩn cấp như cháy, rò điện, rò nước.", "Làm thủ tục khai báo lưu trú cho Bên B theo quy định và giữ kín giấy tờ, thông tin cá nhân của Bên B."]} />
          <Article n={7} vi="Trách nhiệm của Bên B" en="Tenant's obligations" items={["Trả tiền đúng hạn, sử dụng phòng đúng mục đích, giữ gìn phòng và trang thiết bị.", "Cung cấp giấy tờ hợp lệ của tất cả người ở và báo ngay khi giấy tờ, thị thực thay đổi.", "Không sửa chữa, khoan đục, cho thuê lại hoặc chuyển nhượng khi chưa có đồng ý bằng văn bản của Bên A.", "Bồi thường hư hỏng, mất mát do mình hoặc khách của mình gây ra."]} />
          <Article n={8} vi="Nội quy" en="House rules" items={splitLines(p?.site.house_rules_vi)} />
          <Article n={9} vi="Chấm dứt hợp đồng" en="Termination" items={["Hợp đồng chấm dứt khi hết hạn mà không gia hạn, hoặc khi hai bên cùng đồng ý.", <>Bên nào muốn chấm dứt trước hạn phải báo bằng văn bản trước ít nhất <Blank w="12mm" /> ngày. Nếu không báo đúng hạn thì: <Blank w="70mm" />.</>, <>Bên A được chấm dứt hợp đồng khi Bên B chậm trả tiền quá <Blank w="12mm" /> ngày hoặc vi phạm nghiêm trọng hợp đồng sau khi đã được nhắc bằng văn bản.</>, "Khi trả phòng, hai bên kiểm tra phòng, ghi chỉ số điện nước cuối và ký bảng quyết toán."]} />
          <Article n={10} vi="Điều khoản chung" en="General" items={["Tranh chấp được giải quyết trước hết bằng thương lượng. Không thương lượng được thì đưa ra tòa án có thẩm quyền.", "Mọi sửa đổi phải lập thành văn bản có chữ ký của hai bên.", <>Hợp đồng lập thành <Blank w="10mm" /> bản tiếng Việt có giá trị như nhau, mỗi bên giữ <Blank w="10mm" /> bản. Tiêu đề tiếng Anh chỉ để tham khảo.</>, "Hai bên đã đọc, hiểu rõ và tự nguyện ký tên."]} />
          <Signatures gap="26mm" people={[["BÊN CHO THUÊ (BÊN A)", "Landlord, ký và ghi rõ họ tên"], ["BÊN THUÊ (BÊN B)", "Tenant, ký và ghi rõ họ tên", b.guest_name]]} />
        </div>;
      }}</Loaded>
    </PrintPage>
  );
}

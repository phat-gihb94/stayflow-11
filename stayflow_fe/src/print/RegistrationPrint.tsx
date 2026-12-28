import { useQueries } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useAuth } from "@/contexts/AuthContext";
import { useApi } from "@/features/useApi";
import { country, date, money, nightsBetween, num } from "@/lib/format";
import { gender, idType } from "@/lib/labels";
import { Blank, Fields, Heading, Letterhead, splitLines, PrintPage, Signatures, Strip, Table, Title, dayName, useProperty, type Fact } from "@/print/kit";
import { privacyEn, privacyVi, type Notice } from "@/print/privacy";
import { api } from "@/services/api";
import type { BookingDetail, GuestDetail } from "@/types";

const en = new Intl.DisplayNames(["en"], { type: "region" });
const nation = (c: string) => { try { return c === "VN" ? country(c) : `${country(c)} (${en.of(c)})`; } catch { return c; } };
const sex: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };
const doc: Record<string, string> = { CCCD: "ID card", PASSPORT: "Passport", OTHER: "Other" };

export default function RegistrationPrint() {
  const { bookingId } = useParams();
  const { can } = useAuth();
  const query = useApi<BookingDetail>(`/bookings/${bookingId}`);
  const { data: p } = useProperty();
  const { data: notice } = useApi<Notice>(can("guests:view") ? "/data-requests/notice" : null);
  const guests = useQueries({ queries: (query.data?.guests ?? []).map((g) => ({ queryKey: [`/guests/${g.guest_id}`, undefined], queryFn: () => api.get<GuestDetail>(`/guests/${g.guest_id}`), enabled: can("guests:view") })) });
  // Nội quy sửa ở Trang giới thiệu, mỗi dòng một ý.
  const vi = splitLines(p?.site.house_rules_vi), en = splitLines(p?.site.house_rules_en);
  const rules: [string, string][] = [
    [`Nhận phòng từ ${p?.check_in_time ?? ""}, trả phòng trước ${p?.check_out_time ?? ""}.`, `Check-in from ${p?.check_in_time ?? ""}, check-out by ${p?.check_out_time ?? ""}.`],
    ...vi.map((v, i): [string, string] => [v, en[i] ?? ""]),
  ];
  return (
    <PrintPage title={`Phiếu đăng ký lưu trú ${query.data?.code ?? ""}`} foot={query.data?.code} back={`/manage/bookings/${bookingId}`}>
      <Loaded query={query}>{(b) => {
        const long = b.type === "LONG_TERM", nights = nightsBetween(b.check_in, b.check_out), total = b.nights.reduce((a, n) => a + n.price, 0);
        const prices = [...new Set(b.nights.map((n) => n.price))].map((price) => `${b.nights.filter((n) => n.price === price).length} × ${money(price)}`).join(" + ");
        const start = b.readings.find((r) => r.kind === "MOVE_IN"), bills = b.money?.invoices.filter((i) => i.status !== "VOID") ?? [];
        const paid = bills.reduce((a, i) => a + i.paid, 0), owed = bills.reduce((a, i) => a + i.total - i.paid, 0);
        // Gọn trong một trang A4 kể cả khách nước ngoài.
        return <div className="[&_dl]:gap-y-1 [&_dl.keep]:mt-3 [&_section_.keep]:mt-3 [&>div]:mt-3 [&_h1]:text-2xl [&_h2]:mt-3 [&_h2]:mb-1">
          <Letterhead meta={[["Đặt phòng Booking", b.code], ["Ngày nhận Arrival", date(b.check_in)]]} />
          <Title vi="Phiếu đăng ký lưu trú" en="Guest registration card" />
          <Strip cells={[{ vi: "Nhận phòng", en: "Check-in", value: date(b.check_in), sub: [dayName(b.check_in), p && `từ ${p.check_in_time}`].filter(Boolean).join(", ") }, { vi: "Trả phòng", en: "Check-out", value: date(b.check_out), sub: [dayName(b.check_out), p && `trước ${p.check_out_time}`].filter(Boolean).join(", ") }, { vi: "Khách", en: "Guests", value: b.guests.length, sub: long ? "Thuê tháng" : `${nights} đêm` }]}
            main={{ vi: "Phòng", en: "Room", value: b.room_number, sub: long ? `${money(b.monthly_price ?? 0)} mỗi tháng` : `Tiền phòng ${money(total)}` }} />
          <p className="mt-2 text-xs text-[#55645e]">{[!long && prices && `Giá từng đêm: ${prices}`, b.money && `Đã trả Paid: ${money(paid)}, còn lại Left: ${money(Math.max(owed, 0))}`, b.deposit_required ? `Tiền cọc Deposit: ${money(b.deposit_required)}${b.money ? `, đã nhận ${money(b.money.deposit_held)}` : ""}` : "Tiền cọc: không"].filter(Boolean).join(". ")}.</p>
          {long && <p className="mt-1 text-xs">Chỉ số lúc nhận phòng <span className="text-[#55645e]">Meter readings at check-in</span>: điện Electricity {start ? <b>{num(start.electric)}</b> : <Blank w="22mm" />} kWh, nước Water {start ? <b>{num(start.water)}</b> : <Blank w="22mm" />} m³.</p>}
          {b.guests.slice(0, 1).map((g, i) => {
            const d = guests[i]?.data, x = d?.private, foreign = g.nationality !== "VN";
            const free = /miễn/i.test(x?.residence_permit_type ?? ""), day = (v?: string | null) => v && date(v);
            // Các ô và tên gọi theo mẫu CT14 (khách Việt Nam) và NA17 (khách nước ngoài). Ô trống để khách tự ghi.
            const items: Fact[] = [["Họ và tên", "Full name", g.full_name], ["Quốc tịch", "Nationality", nation(g.nationality)], ["Ngày sinh", "Date of birth", day(x?.date_of_birth)], ["Giới tính", "Sex", d?.gender && (foreign ? `${gender[d.gender]} (${sex[d.gender]})` : gender[d.gender])],
              ["Loại giấy tờ", "Document", d && (foreign ? `${idType[d.id_type]} (${doc[d.id_type]})` : idType[d.id_type])], [foreign ? "Số giấy tờ" : "Số định danh", foreign ? "Document no." : "ID no.", x?.id_number],
              ...(foreign ? [["Loại thị thực", "Visa type", x?.residence_permit_type], ["Số thị thực", "Visa no.", free ? "Không có" : x?.visa_number], ["Ngày cấp", "Date of issue", day(x?.visa_issued_on)], ["Cơ quan cấp", "Issued by", x?.visa_issued_by],
                ["Thời hạn", "Valid until", day(x?.residence_permit_expiry)], ["Mục đích", "Purpose", b.stay_purpose], ["Ngày nhập cảnh", "Entry date", day(x?.entry_date)], ["Cửa khẩu", "Port of entry", x?.entry_gate]] as Fact[] : [["Lý do lưu trú", "Purpose", b.stay_purpose]] as Fact[]),
              ["Điện thoại", "Phone", x?.phone], ["Email", "", x?.email], ...(foreign && !x?.license_plate ? [] : [["Biển số xe", "Vehicle plate", x?.license_plate]] as Fact[])];
            return <section key={g.id} className="keep"><Heading vi="Khách đăng ký" en="Main guest" /><Fields items={items} /></section>;
          })}
          <section className="keep"><Heading vi="Người ở cùng" en="Accompanying guests" />
            <Table dense minWidth="600px" cols={[{ vi: "Họ và tên", en: "Full name" }, { vi: "Quốc tịch", en: "Nationality", w: "20%" }, { vi: "Giới tính", en: "Gender", w: "10%" }, { vi: "Ngày sinh", en: "Date of birth", w: "13%" }, { vi: "Số giấy tờ", en: "Document no.", w: "18%" }, { vi: "Hạn tạm trú", en: "Valid until", w: "13%" }]}
              rows={[...b.guests.map((g, i) => ({ g, d: guests[i]?.data })).slice(1).map(({ g, d }) => [<b>{g.full_name}</b>, nation(g.nationality), d?.gender && gender[d.gender], d?.private?.date_of_birth && date(d.private.date_of_birth), d?.private?.id_number, d?.private?.residence_permit_expiry && date(d.private.residence_permit_expiry)]),
                ...Array.from({ length: Math.max(0, 2 - b.guests.length) }, () => [<>&nbsp;</>, "", "", "", "", ""])]} /></section>
          <section className="keep"><Heading vi="Nội quy" en="House rules" />
            <ol className="text-[11px] leading-snug">{rules.map(([v, e], i) => <li key={v} className="grid gap-x-5 py-px @lg:grid-cols-[1.15fr_1fr]"><span className="flex gap-2"><b className="w-3 shrink-0 tabular-nums">{i + 1}</b>{v}</span><span className="pl-5 text-[#55645e] @lg:pl-0">{e}</span></li>)}</ol></section>
          <section className="keep">
            <div className="mt-2 -mb-3 grid gap-x-5 gap-y-1 border-t border-[#b9c7c1] pt-2 text-xs leading-snug @lg:grid-cols-2"><p>Thông tin trên là đúng. Tôi đã đọc nội quy và thông báo về dữ liệu cá nhân ở trang sau.</p><p className="text-[#55645e]">The details above are correct. I have read the house rules and the personal data notice on the next page.</p></div>
            <Signatures day gap="10mm" people={[["Khách ký tên", "Guest signature", b.guest_name], ["Người tiếp nhận", "Received by"]]} />
          </section>
          {notice && <section className="mt-10 break-before-page border-t border-[#b9c7c1] pt-2 print:mt-0 print:border-0">
            <Heading vi="Thông báo về dữ liệu cá nhân" en="Personal data notice" />
            <ul className="space-y-2 text-[13px] leading-relaxed">{privacyVi(notice).map((v, i) => <li key={v} className="grid gap-x-6 @lg:grid-cols-2"><span>{v}</span><span className="text-[#55645e]">{privacyEn(notice)[i]}</span></li>)}</ul></section>}
        </div>;
      }}</Loaded>
    </PrintPage>
  );
}

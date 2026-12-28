import { IconFileTypeDocx } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useAction, useApi } from "@/features/useApi";
import { PrintPage } from "@/print/kit";
import { api } from "@/services/api";

// Chữ và bố cục giữ đúng mẫu gốc của Bộ Công an (stayflow_be/internal/forms/*.docx). Đổi mẫu thì đổi cả hai nơi.

interface FormData { form: "NA17" | "CT14"; fields: Record<string, string>; rows: string[][] }
const font = { fontFamily: '"Times New Roman", "Liberation Serif", Tinos, serif', lineHeight: 1.25 };
const cell = "border border-black px-1 py-1 align-top";
const Dots = ({ v, n = 30 }: { v?: string; n?: number }) => <>{v || ".".repeat(n)}</>;
const Motto = ({ children }: { children?: ReactNode }) => <div className="text-center"><p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p><p className="font-bold">Độc lập - Tự do - Hạnh phúc</p><div className="mx-auto mt-1 mb-2 w-44 border-t border-black" />{children}</div>;
const When = ({ f, plain }: { f: Record<string, string>; plain?: boolean }) => <p className={plain ? undefined : "italic"}><Dots v={f.place} n={10} />, ngày {f.day} tháng {f.month} năm {f.year}</p>;
const Sign = ({ title, note = "(Ký, ghi rõ họ tên)", day, plain }: { title: string; note?: string; day?: ReactNode; plain?: boolean }) => <div className="text-center">{day}<p className="font-bold">{title}</p><p className={plain ? undefined : "italic"}>{note}</p><div className="h-[24mm]" /></div>;

function Na17({ d: { fields: f, rows } }: { d: FormData }) {
  return (
    <div style={{ ...font, fontSize: "13pt" }}>
      <div className="mb-3 ml-auto w-1/2 text-center"><p className="font-bold">Mẫu (Form) NA17</p><p>Kèm theo Thông tư số 70/2026/TT-BCA<br />ngày 25 tháng 5 năm 2026</p></div>
      <div className="grid grid-cols-[48%_52%]">
        <div className="pr-4"><p className="font-bold">Tên cơ sở lưu trú: <Dots v={f.property} /> (1)</p><p>Địa chỉ: <b><Dots v={f.address} n={44} /></b></p><p>Điện thoại: <b><Dots v={f.phone} n={38} /></b></p></div>
        <Motto><When f={f} /></Motto>
      </div>
      <h1 className="mt-6 text-center font-bold">PHIẾU KHAI BÁO TẠM TRÚ CHO NGƯỜI NƯỚC NGOÀI</h1>
      <p className="mt-1 mb-6 text-center">Kính gửi: <Dots v={f.police} n={44} /></p>
      <div className="scroller"><table className="w-full border-collapse text-[11pt]" style={{ minWidth: 900 }}>
        <colgroup>{[4.3, 13, 4.2, 4.2, 8.5, 9, 12, 17, 11, 8, 8.8].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <thead className="text-center"><tr>
          <td rowSpan={2} className={cell}>STT</td><td rowSpan={2} className={cell}>Họ Tên</td><td colSpan={2} className={cell}>Giới tính</td><td rowSpan={2} className={cell}>Ngày tháng năm sinh</td><td rowSpan={2} className={cell}>Quốc tịch</td>
          <td rowSpan={2} className={cell}>Loại, số Hộ chiếu/Giấy tờ có giá trị đi lại quốc tế</td><td rowSpan={2} className={cell}>Loại, thời hạn, số, ngày cấp, cơ quan cấp thị thực<br />(3)</td><td rowSpan={2} className={cell}>Ngày, cửa khẩu nhập cảnh<br />(4)</td>
          <td rowSpan={2} className={cell}>Mục đích nhập cảnh</td><td rowSpan={2} className={cell}>Tạm trú<br />(từ ngày đến ngày)</td></tr><tr><td className={cell}>Nam</td><td className={cell}>Nữ</td></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, n) => <td key={n} className={`${cell} h-9 text-center break-words`}>{x}</td>)}</tr>)}</tbody>
      </table></div>
      <div className="keep mt-6 grid grid-cols-2"><Sign title="Xác nhận" note="(của đơn vị tiếp nhận)" /><Sign title="Đại diện cơ sở lưu trú" /></div>
      <div className="mt-2 space-y-1.5 text-justify indent-[12mm] italic"><p className="font-bold not-italic underline">Ghi chú:</p>
        <p>(1) Cơ sở lưu trú du lịch, nhà khách, khu nhà ở cho người nước ngoài làm việc, lao động, học tập, thực tập, cơ sở khám bệnh, chữa bệnh, nhà riêng, hoặc cơ sở lưu trú khác theo quy định của pháp luật.</p>
        <p>(2) Ghi rõ số, loại hộ chiếu (phổ thông, công vụ…) hoặc Giấy tờ có giá trị đi lại quốc tế;</p>
        <p>(3) Nếu nhập cảnh theo diện miễn thị thực thì ghi “Miễn thị thực”; nhập cảnh bằng giấy tờ khác thì ghi rõ theo thứ tự: loại giấy tờ (thị thực, thẻ tạm trú, giấy miễn thị thực, thẻ miễn thị thực đặc biệt, thẻ ABTC), số, thời hạn, ngày cấp, cơ quan cấp.</p>
        <p>(4) Ghi ngày, tháng, năm, cửa khẩu nhập cảnh lần gần nhất.</p></div>
    </div>
  );
}

function Ct14({ d: { fields: f, rows } }: { d: FormData }) {
  const all = [...rows, ...Array.from({ length: Math.max(0, 4 - rows.length) }, () => Array<string>(8).fill(""))];
  return (
    <div style={{ ...font, fontSize: "13pt" }}>
      <p className="mb-4 text-center">Mẫu CT14 ban hành kèm theo Thông tư số 116/2026/TT-BCA<br />ngày 29 tháng 6 năm 2026 của Bộ trưởng Bộ Công an</p>
      <div className="grid grid-cols-2"><div className="text-center"><p><Dots v={f.police_parent} n={18} /><sup>(1)</sup></p><p><Dots v={f.police} n={18} /><sup>(2)</sup></p></div><Motto /></div>
      <h1 className="my-5 text-center font-bold">PHIẾU THÔNG BÁO LƯU TRÚ</h1>
      <div className="space-y-1.5"><p className="font-bold">I. THÔNG TIN NGƯỜI THÔNG BÁO:</p>
        <p>1. Họ, chữ đệm và tên: <Dots v={f.reporter} n={70} /></p>
        <p>2. Ngày, tháng, năm sinh: {f.birth || ".........../.........../..........."} <span className="ml-6">3. Giới tính: <Dots v={f.sex} n={16} /></span></p>
        <p>4. Số định danh cá nhân:</p><div className="flex justify-end" aria-label="12 ô để ghi số định danh">{Array.from({ length: 12 }, (_, i) => <span key={i} className="h-[8mm] w-[7mm] border border-l-0 border-black first:border-l" />)}</div>
        <p>5. Đại diện<sup>(3)</sup> <i>(nếu có)</i>: <Dots v={f.property} n={64} /></p><p><Dots v={f.address} n={110} /></p>
        <p className="pt-1 font-bold">II. NỘI DUNG THÔNG BÁO LƯU TRÚ</p></div>
      <div className="scroller mt-2"><table className="w-full border-collapse text-[11pt]" style={{ minWidth: 560 }}>
        <colgroup>{[5.5, 17, 12, 8, 16, 17, 14.5, 10].map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
        <thead><tr className="text-center font-bold">{["TT", "Họ, chữ đệm và tên", "Ngày, tháng, năm sinh", "Giới tính", "Số định danh cá nhân/số hộ chiếu", <>Địa chỉ lưu trú <sup>(4)</sup></>, "Thời gian lưu trú", "Lý do lưu trú"].map((h, i) => <td key={i} className={`${cell} align-middle`}>{h}</td>)}</tr></thead>
        <tbody>{all.map((r, i) => <tr key={i}>{r.map((x, n) => <td key={n} className={`${cell} h-8 text-center align-middle! break-words`}>{x}</td>)}</tr>)}</tbody>
      </table></div>
      <div className="keep mt-5 grid grid-cols-2"><Sign plain day={<p>................., ngày.......tháng.......năm.......</p>} title="NGƯỜI TIẾP NHẬN THÔNG BÁO" /><Sign plain day={<When f={f} plain />} title="NGƯỜI THÔNG BÁO" /></div>
      <div className="mt-2 space-y-1.5 text-justify"><p className="font-bold">Chú thích:</p><p>(1) Cơ quan cấp trên của cơ quan đăng ký cư trú</p><p>(2) Cơ quan đăng ký cư trú</p>
        <p>(3) Tên cơ sở khám bệnh, chữa bệnh, cơ sở lưu trú du lịch, cơ sở lưu trú khu công nghiệp, cơ sở khác sử dụng để lưu trú, tên phương tiện lưu trú</p>
        <p>(4) Ghi rõ số căn hộ/số phòng, số nhà, đường phố, tổ dân phố, thôn, xóm, làng, ấp, bản, buôn, phum, sóc; xã/phường/đặc khu; tỉnh/thành phố.</p></div>
    </div>
  );
}

export default function OfficialFormPrint() {
  const [q] = useSearchParams();
  const params = Object.fromEntries(q), ct = q.get("form") === "CT14";
  const query = useApi<FormData>("/declarations/form", params);
  const download = useAction();
  return (
    <PrintPage title={ct ? "Phiếu thông báo lưu trú CT14" : "Phiếu khai báo tạm trú NA17"} size={ct ? "A4" : "A4 landscape"} margin={ct ? "20mm 15mm 20mm 30mm" : "20mm 20mm 18mm"} back="/manage/declarations"
      note="Ô còn chấm là chỗ chưa có thông tin. Phần người khai và công an nhận phiếu điền ở Cấu hình, Thông số hệ thống. Kiểm tra lại trước khi ký."
      tools={<button className="inline-flex h-10 items-center gap-1.5 rounded-md px-3.5 text-sm font-medium outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60" disabled={download.isPending || !query.data} onClick={() => download.mutate(() => api.download("/declarations/form/word", params))}><IconFileTypeDocx className="size-4.5" />Tải Word</button>}>
      <Loaded query={query}>{(d) => (d.form === "CT14" ? <Ct14 d={d} /> : <Na17 d={d} />)}</Loaded>
    </PrintPage>
  );
}

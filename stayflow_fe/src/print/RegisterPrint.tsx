import { DateInput, MonthInput } from "@/components/pickers";
import { useSearchParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useApi } from "@/features/useApi";
import { country, date, dateTime, monthStart, today } from "@/lib/format";
import { gender } from "@/lib/labels";
import { Letterhead, PrintPage, Printed, Signatures, Table, Title, type Col } from "@/print/kit";
import type { Declaration } from "@/types";

/** Hai ô chọn khoảng ngày hoặc tháng trên thanh công cụ, ghi vào đường dẫn. */
export function Range({ type, from, to }: { type: "date" | "month"; from: string; to: string }) {
  const [, set] = useSearchParams();
  const change = (k: string) => (v: string) => { if (v) set((s) => { s.set("from", from); s.set("to", to); s.set(k, v); return s; }, { replace: true }); };
  const Input = type === "date" ? DateInput : MonthInput;
  return <span className="flex min-w-0 items-center gap-1.5 text-sm max-sm:order-last max-sm:w-full"><Input aria-label="Từ" className="w-40 text-foreground" value={from} max={to} onChange={change("from")} />đến<Input aria-label="Đến" className="w-40 text-foreground" value={to} min={from} onChange={change("to")} /></span>;
}

const doc: Record<string, string> = { CCCD: "CCCD", PASSPORT: "Hộ chiếu", OTHER: "Khác" };

export default function RegisterPrint() {
  const [q] = useSearchParams();
  const from = q.get("from") ?? monthStart(today()), to = q.get("to") ?? today();
  const query = useApi<Declaration[]>("/declarations/print", { from, to });
  const rows = query.data ?? [];
  const full = rows.some((r) => r.guest.private); // không có quyền xem giấy tờ thì máy chủ không gửi các ô này
  type C = Col & { cell: (r: Declaration, i: number) => React.ReactNode };
  const p = (r: Declaration) => r.guest.private, day = (v?: string | null) => v && date(v);
  const who: C[] = [{ vi: "STT", w: "3%", center: true, cell: (_, i) => i + 1 }, { vi: "Họ và tên", w: "14%", cell: (r) => <b>{r.guest.full_name}</b> }, ...(full ? [{ vi: "Ngày sinh", w: "7.5%", cell: (r: Declaration) => day(p(r)?.date_of_birth) }] : []), { vi: "Giới tính", w: "4.5%", cell: (r) => (r.guest.gender ? gender[r.guest.gender] : "") }];
  const stay: C[] = [{ vi: "Phòng", w: "5%", cell: (r) => <b>{r.room_number}</b> }, { vi: "Đến lúc", w: "7.5%", cell: (r) => dateTime(r.arrived_at) }, { vi: "Dự kiến đi", w: "7.5%", cell: (r) => date(r.check_out) }];
  const declared: C = { vi: "Khai báo", cell: (r) => (r.declared_at ? <>{dateTime(r.declared_at)}{r.declaration_ref && <span className="block">Mã: {r.declaration_ref}</span>}</> : <b>Chưa khai</b>) };
  const id = (vi: string): C[] => (full ? [{ vi, w: "11%", cell: (r) => <>{doc[r.guest.id_type]} <span className="font-semibold">{p(r)?.id_number}</span></> }] : []);
  // Khách Việt Nam theo các mục của mẫu CT14, khách nước ngoài theo mẫu NA17.
  const parts: { title: string; form: string; rows: Declaration[]; cols: C[] }[] = [
    { title: "Công dân Việt Nam", form: "Các mục theo mẫu CT14, Thông tư 116/2026/TT-BCA", rows: rows.filter((r) => r.guest.nationality === "VN"), cols: [...who, ...id("Số định danh, giấy tờ"), ...(full ? [{ vi: "Điện thoại", w: "9%", cell: (r: Declaration) => p(r)?.phone }] : []), ...stay, { vi: "Lý do lưu trú", w: "9%", cell: (r) => r.stay_purpose }, declared] },
    { title: "Người nước ngoài", form: "Các mục theo mẫu NA17, Thông tư 70/2026/TT-BCA", rows: rows.filter((r) => r.guest.nationality !== "VN"), cols: [...who, { vi: "Quốc tịch", w: "7%", cell: (r) => country(r.guest.nationality) }, ...id("Hộ chiếu"),
      ...(full ? [{ vi: "Thị thực, thẻ tạm trú", w: "12%", cell: (r: Declaration) => <>{[p(r)?.residence_permit_type, p(r)?.visa_number].filter(Boolean).join(" ")}{p(r)?.visa_issued_on && <span className="block">Cấp {date(p(r)?.visa_issued_on)}{p(r)?.visa_issued_by && `, ${p(r)?.visa_issued_by}`}</span>}{p(r)?.residence_permit_expiry && <span className="block">Hạn {date(p(r)?.residence_permit_expiry)}</span>}</> }, { vi: "Nhập cảnh", w: "8%", cell: (r: Declaration) => <>{day(p(r)?.entry_date)}{p(r)?.entry_gate && <span className="block">{p(r)?.entry_gate}</span>}</> }] : []), { vi: "Mục đích", w: "7%", cell: (r) => r.stay_purpose }, ...stay, declared] },
  ];
  const foreign = rows.filter((r) => r.guest.nationality !== "VN").length;
  const pending = rows.filter((r) => !r.declared_at).length;
  return (
    <PrintPage title={`Sổ khách lưu trú ${date(from)} – ${date(to)}`} size="A4 landscape" foot="Sổ khách lưu trú" back="/manage/declarations" tools={<Range type="date" from={from} to={to} />}>
      <Loaded query={query}>{() => <>
        <Letterhead meta={[["Từ ngày", date(from)], ["Đến hết ngày", date(to)]]} />
        <Title vi="Sổ khách lưu trú" en="Guest register" sub={<>Tổng <b>{rows.length}</b> lượt khách, trong đó <b>{rows.length - foreign}</b> khách Việt Nam và <b>{foreign}</b> khách nước ngoài{pending > 0 && <>, <b>{pending}</b> chưa khai báo</>}</>} />
        {parts.map((x) => <section key={x.title} className="mt-5"><h2 className="text-[13px] font-semibold">{x.title} <span className="font-normal text-[#55645e]">{x.form}</span></h2><div className="mt-2"><Table dense lined minWidth="900px" cols={x.cols} rows={x.rows.map((r, i) => x.cols.map((c) => c.cell(r, i)))} empty="Không có khách nào trong khoảng ngày này." /></div></section>)}
        <Signatures day gap="16mm" people={[["Người lập sổ", ""], ["Chủ cơ sở lưu trú", ""]]} />
        <Printed />
      </>}</Loaded>
    </PrintPage>
  );
}

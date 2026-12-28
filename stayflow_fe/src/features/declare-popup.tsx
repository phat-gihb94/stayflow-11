import { copy } from "@/lib/copy";
import { IconCopy, IconExternalLink, IconFileTypeDocx, IconPrinter } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Popup } from "@/components/popup";
import { useAction } from "@/features/useApi";
import { country, date, dateTime } from "@/lib/format";
import { gender, idType } from "@/lib/labels";
import { api } from "@/services/api";
import type { Declaration } from "@/types";

export const PORTAL = "https://tbltkbtt.bocongan.gov.vn";

/** Cùng thứ tự với file Excel khai báo. [nhãn, giá trị, có phải thông tin riêng tư không] */
function fields(d: Declaration): [string, string, boolean?][] {
  const { guest: g } = d;
  const p = g.private;
  const day = (x?: string | null) => (x ? date(x) : "");
  const birth: [string, string, boolean] = ["Ngày sinh", day(p?.date_of_birth), true];
  const sex: [string, string] = ["Giới tính", g.gender ? gender[g.gender] : ""];
  const doc: [string, string] = ["Loại giấy tờ", idType[g.id_type] ?? g.id_type];
  const stay: [string, string][] = [["Số phòng", d.room_number], ["Thời gian đến", dateTime(d.arrived_at)], ["Dự kiến đi", day(d.check_out)]];
  return g.nationality === "VN"
    ? [["Họ và tên", g.full_name], birth, sex, doc, ["Số định danh hoặc số giấy tờ", p?.id_number ?? "", true], ["Số điện thoại", p?.phone ?? "", true], ...stay, ["Lý do lưu trú", d.stay_purpose]]
    : [["Họ và tên", g.full_name], sex, birth, ["Quốc tịch", country(g.nationality)], doc, ["Số hộ chiếu hoặc giấy tờ", p?.id_number ?? "", true], ["Loại thị thực, thẻ tạm trú", p?.residence_permit_type ?? "", true], ["Số thị thực, thẻ tạm trú", p?.visa_number ?? "", true], ["Ngày cấp", day(p?.visa_issued_on), true], ["Cơ quan cấp", p?.visa_issued_by ?? "", true], ["Thời hạn tạm trú", day(p?.residence_permit_expiry), true],
      ["Ngày nhập cảnh", day(p?.entry_date), true], ["Cửa khẩu nhập cảnh", p?.entry_gate ?? "", true], ["Mục đích nhập cảnh", d.stay_purpose], ...stay];
}

export const formOf = (d: Declaration) => (d.guest.nationality === "VN" ? "CT14" : "NA17");
/** Phiếu của một khách theo mẫu của Bộ Công an: mở ở tab mới để in, hoặc tải file Word. */
export function OfficialForm({ d, small }: { d: Declaration; small?: boolean }) {
  const download = useAction();
  const form = formOf(d), size = small ? "sm" as const : "default" as const;
  return <><Button size={size} variant="outline" asChild><a href={`/print/official-form?form=${form}&id=${d.id}`} target="_blank" rel="noreferrer"><IconPrinter />{small ? form : `Mở phiếu ${form}`}</a></Button><Button size={size} variant="outline" aria-label={`Tải Word ${form} của ${d.guest.full_name}`} disabled={download.isPending} onClick={() => download.mutate(() => api.download("/declarations/form/word", { form, id: d.id }))}><IconFileTypeDocx />{small ? "Word" : "Tải Word"}</Button></>;
}

export function DeclarePopup({ item, onClose, onDeclared }: { item: Declaration | null; onClose: () => void; onDeclared: (d: Declaration) => void }) {
  if (!item) return null;
  return (
    <Popup wide flush open onClose={onClose} title={`Khai báo cho ${item.guest.full_name}`} hint="Mở cổng, chép từng ô theo thứ tự, gửi xong thì bấm Đã khai báo."
      footer={<><Button variant="outline" asChild><a href={PORTAL} target="_blank" rel="noreferrer">Mở cổng<IconExternalLink /></a></Button><Button onClick={() => onDeclared(item)}>Đã khai báo</Button></>}>
      <div className="space-y-4 p-5 md:px-6">
        {item.missing.length > 0 && <p className="rounded-lg bg-[var(--st-dirty-bg)] p-3 text-sm">Hồ sơ còn thiếu {item.missing.join(", ")}. <Link className="font-medium underline underline-offset-4" to={`/manage/guests/${item.guest_id}`}>Bổ sung hồ sơ khách</Link></p>}
        {!item.guest.private && <p className="rounded-lg bg-muted p-3 text-sm">Bạn không có quyền xem giấy tờ của khách, nên các ô đó không hiện số.</p>}
        {item.guest.private && <div className="flex flex-wrap items-center gap-2"><p className="mr-auto text-sm">Cần bản giấy? Phiếu {formOf(item)} đã điền sẵn thông tin của khách này.</p><OfficialForm d={item} /></div>}
        <ol className="grid gap-x-6 border-t sm:grid-cols-2">{fields(item).map(([label, value, secret], i) => (
          <li key={label} className="flex min-h-15 items-center gap-3 border-b py-2 text-sm">
            <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
            <span className="min-w-0 flex-1"><span className="block text-xs text-muted-foreground">{label}</span><span className={value ? "font-medium break-words select-all" : "text-muted-foreground"}>{value || (secret && !item.guest.private ? "Không có quyền xem" : "Chưa có")}</span></span>
            {value && <Button size="sm" variant="outline" aria-label={`Chép ${label}`} onClick={(e) => void copy(value, e.currentTarget, `Đã chép: ${value}`)}><IconCopy />Chép</Button>}
          </li>))}</ol>
        <p className="text-xs text-muted-foreground">{item.guest.nationality === "VN" ? "Các ô theo mẫu CT14, Thông tư 116/2026/TT-BCA." : "Các ô theo mẫu NA17, Thông tư 70/2026/TT-BCA."} Thứ tự giống file Excel của app. Cổng có thể xếp ô hơi khác, hãy đối chiếu tên ô trước khi dán.</p>
      </div>
    </Popup>
  );
}

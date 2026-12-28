import { IconScan } from "@tabler/icons-react";
import { useId, useState } from "react";
import { clean, type Field, type Values } from "@/components/fields";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { IdPhotos } from "@/features/id-photos";
import { countries } from "@/lib/format";
import { idType } from "@/lib/labels";
import { readQr } from "@/lib/qr";
import type { Guest } from "@/types";

/** Mã QR trên căn cước: số|số cũ|họ tên|ngày sinh ddmmyyyy|giới tính|địa chỉ|ngày cấp */
export function parseCccd(text: string): Values | null {
  const p = text.trim().split("|");
  if (p.length < 5 || !/^\d{12}$/.test(p[0])) return null;
  const d = /^(\d{2})(\d{2})(\d{4})$/.exec(p[3]);
  return { id_number: p[0], full_name: p[2], date_of_birth: d ? `${d[3]}-${d[2]}-${d[1]}` : "", gender: p[4] === "Nam" ? "MALE" : p[4] === "Nữ" ? "FEMALE" : "", nationality: "VN", id_type: "CCCD" };
}

/** Đầu form: ảnh giấy tờ và ô quét. Đọc được mã QR trên căn cước thì điền sẵn các ô bên dưới. */
function Papers({ values, set }: { values: Values; set: (v: Values) => void }) {
  const { can } = useAuth();
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const id = useId();
  const apply = (raw: string) => {
    const v = parseCccd(raw);
    if (v) { set(v); setText(""); }
    setMessage(v ? `Đã điền thông tin của ${v.full_name}. Hãy đối chiếu lại với thẻ.` : "Mã này không phải mã QR trên căn cước.");
  };
  const read = async (file: File) => {
    if (values.id_type !== "CCCD" || values.id_number) return; // đã có số thì không cần đọc nữa
    setMessage("Đang tìm mã QR trong ảnh…");
    const found = await readQr(file).catch(() => null);
    if (found && parseCccd(found)) apply(found);
    else setMessage("Ảnh này không có mã QR đọc được. Hãy nhập các ô bên dưới bằng tay.");
  };
  return (
    <div className="space-y-4 rounded-md border border-dashed p-3">
      {can("guests:sensitive") && <IdPhotos values={values} set={set} onPick={(f) => void read(f)} />}
      {values.id_type === "CCCD" && <div>
        <label className="mb-1.5 flex items-center gap-2 text-sm font-medium" htmlFor={id}><IconScan className="size-4" />Quét bằng máy đọc mã QR</label>
        <Input id={id} value={text} placeholder="Bấm vào đây, rồi đưa mã QR trên thẻ vào máy quét" autoComplete="off" aria-describedby={`${id}-h`} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply(text); } }} />
        <p id={`${id}-h`} className="mt-1.5 text-xs text-muted-foreground">Chỉ dùng khi có máy quét cắm vào máy tính. Không có thì bỏ qua ô này.</p>
      </div>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  );
}

const heading = (name: string, title: string, note: string): Field => ({ name, label: "", type: "custom", render: () => <div className="border-t pt-4"><p className="font-semibold">{title}</p><p className="text-sm text-muted-foreground">{note}</p></div> });
const foreign = (v: Values) => v.nationality !== "VN";
export const guestFields: Field[] = [
  { name: "id_type", label: "Loại giấy tờ", type: "select", options: Object.entries(idType).map(([value, label]) => ({ value, label })) },
  { name: "scan", label: "", type: "custom", render: (v, set) => <Papers values={v} set={set} /> },
  { name: "full_name", label: "Họ và tên", required: true },
  { name: "phone", label: "Số điện thoại", half: true },
  { name: "email", label: "Email", half: true },
  heading("for_stay", "Để khai báo lưu trú", "Lúc đặt có thể bỏ trống. Khi nhận phòng cần đủ quốc tịch, giới tính, ngày sinh, số giấy tờ; khách nước ngoài thêm ngày được tạm trú."),
  { name: "nationality", label: "Quốc tịch", type: "select", options: countries, half: true },
  { name: "gender", label: "Giới tính", type: "select", half: true, options: [{ value: "", label: "Chưa ghi" }, { value: "MALE", label: "Nam" }, { value: "FEMALE", label: "Nữ" }, { value: "OTHER", label: "Khác" }] },
  { name: "date_of_birth", label: "Ngày sinh", type: "date", half: true },
  { name: "id_number", label: "Số giấy tờ", half: true },
  { name: "residence_permit_type", label: "Loại thị thực hoặc thẻ tạm trú", half: true, show: foreign, hint: "Không cần thị thực thì ghi Miễn thị thực." },
  { name: "residence_permit_expiry", label: "Được tạm trú tới ngày", type: "date", half: true, show: foreign, hint: "Bắt buộc khi khai báo khách nước ngoài." },
  { name: "visa_number", label: "Số thị thực hoặc thẻ", half: true, show: foreign },
  { name: "visa_issued_on", label: "Ngày cấp", type: "date", half: true, show: foreign },
  { name: "visa_issued_by", label: "Cơ quan cấp", half: true, show: foreign },
  { name: "entry_date", label: "Ngày nhập cảnh gần nhất", type: "date", half: true, show: foreign },
  { name: "entry_gate", label: "Cửa khẩu nhập cảnh", half: true, show: foreign, hint: "Ví dụ: Tân Sơn Nhất." },
  heading("extra", "Thêm", "Không bắt buộc."),
  { name: "license_plate", label: "Biển số xe" },
  { name: "notes", label: "Ghi chú", type: "textarea" },
];
/** Người đứng tên đặt phòng: phải có số điện thoại, hoặc email nếu khách không có số. */
export const bookerFields = (v: Values): Field[] => guestFields.map((f) => f.name === "phone" ? { ...f, required: !v.email, hint: "Khách không có số thì ghi email." } : f);
export const newGuest: Values = { nationality: "VN", id_type: "CCCD", gender: "" };
export const guestValues = (g: Guest): Values => ({ ...g, ...g.private, date_of_birth: g.private?.date_of_birth ?? "", residence_permit_expiry: g.private?.residence_permit_expiry ?? "", visa_issued_on: g.private?.visa_issued_on ?? "", entry_date: g.private?.entry_date ?? "" });
export const guestBody = (v: Values) => {
  const body = clean(v);
  delete body.photos; // ảnh gửi riêng sau khi có hồ sơ
  if (body.nationality === "VN") for (const k of ["residence_permit_type", "residence_permit_expiry", "visa_number", "visa_issued_on", "visa_issued_by", "entry_date", "entry_gate"]) delete body[k];
  return body;
};

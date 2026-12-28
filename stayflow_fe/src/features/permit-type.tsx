import { useId, useState } from "react";
import type { Values } from "@/components/fields";
import { Dropdown } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays, date } from "@/lib/format";
import { permitLabel, permitTypes, VISA_FREE, visaFreeDays } from "@/lib/permit-types";

const OTHER = "?";
const choices = [{ value: "", label: "Chưa ghi" }, ...permitTypes.map((t) => ({ value: t.value, label: permitLabel(t) })), { value: OTHER, label: "Loại khác, tự ghi" }];

/** Chọn loại thị thực hoặc thẻ; không có trong danh sách thì tự ghi. Khách miễn thị thực thì gợi ý luôn ngày hết hạn. */
export function PermitType({ values, set }: { values: Values; set: (v: Values) => void }) {
  const id = useId();
  const value: string = values.residence_permit_type ?? "";
  const known = permitTypes.find((t) => t.value === value);
  const [typing, setTyping] = useState(value !== "" && !known);
  const days = value === VISA_FREE && values.entry_date ? visaFreeDays(values.nationality, values.entry_date) : null;
  const until = days ? addDays(values.entry_date, days - 1) : ""; // ngày nhập cảnh tính là ngày thứ nhất
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5">Loại thị thực hoặc thẻ tạm trú</Label>
      <Dropdown id={id} value={typing ? OTHER : value} options={choices} onChange={(v) => { setTyping(v === OTHER); set({ residence_permit_type: v === OTHER ? "" : v }); }} />
      {typing && <Input className="mt-2" aria-label="Tên loại thị thực hoặc thẻ" placeholder="Ghi đúng như trên giấy tờ" maxLength={100} value={value} onChange={(e) => set({ residence_permit_type: e.target.value })} />}
      {known && !until && <p className="mt-1.5 text-xs text-muted-foreground">Thường dài nhất: {known.max}. Ngày hết hạn ghi theo dấu nhập cảnh hoặc thẻ.{value === VISA_FREE && " Ghi ngày nhập cảnh thì app gợi ý được ngày hết hạn."}</p>}
      {until && values.residence_permit_expiry !== until && <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">Miễn thị thực {days} ngày, tới {date(until)}.<Button type="button" size="sm" variant="outline" onClick={() => set({ residence_permit_expiry: until })}>Điền ngày này</Button><span className="text-xs text-muted-foreground">Hãy đối chiếu với dấu nhập cảnh.</span></p>}
    </div>
  );
}

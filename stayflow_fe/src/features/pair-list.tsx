import { IconArrowDown, IconArrowUp, IconPlus, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface Row { key: number; left: string; right: string }
let next = 0;
const row = (left = "", right = ""): Row => ({ key: next++, left, right });
const parse = (text: string) => text.split("\n").filter((x) => x.trim()).map((x) => { const [left, ...rest] = x.split("|"); return row(left.trim(), rest.join(" ").trim()); });
// Dấu | và xuống dòng là dấu ngăn khi lưu, nên không cho nằm trong ô.
const safe = (text: string) => text.replace(/\s*[|\r\n]+\s*/g, " ");

/** Còn dòng mới điền một bên. */
export const halfFilled = (text: string) => parse(text).some((r) => !r.left || !r.right);

/** Danh sách hai cột, lưu thành chữ: mỗi dòng "trái | phải". Đổi key để nạp lại từ value. */
export function PairList({ value, onChange, left, right, add, long }: { value: string; onChange: (text: string) => void; left: { label: string; placeholder: string }; right: { label: string; placeholder: string }; add: string; long?: boolean }) {
  const [rows, setRows] = useState(() => parse(value));
  const update = (list: Row[]) => { setRows(list); onChange(list.filter((r) => r.left.trim() || r.right.trim()).map((r) => `${r.left.trim()} | ${r.right.trim()}`).join("\n")); };
  const change = (key: number, p: Partial<Row>) => update(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const move = (from: number, to: number) => { const list = [...rows]; list.splice(to, 0, ...list.splice(from, 1)); update(list); };
  return (
    <div className="space-y-3">
      {rows.length > 0 && <ol className="divide-y border-y">{rows.map((r, i) => (
        <li key={r.key} className="flex items-start gap-2 py-3">
          <div className={long ? "grid min-w-0 flex-1 gap-2" : "grid min-w-0 flex-1 gap-2 sm:grid-cols-[1.4fr_1fr]"}>
            <Input aria-label={`${left.label} ${i + 1}`} placeholder={left.placeholder} value={r.left} onChange={(e) => change(r.key, { left: safe(e.target.value) })} />
            {long ? <Textarea aria-label={`${right.label} ${i + 1}`} placeholder={right.placeholder} rows={2} value={r.right} onChange={(e) => change(r.key, { right: safe(e.target.value) })} /> : <Input aria-label={`${right.label} ${i + 1}`} placeholder={right.placeholder} value={r.right} onChange={(e) => change(r.key, { right: safe(e.target.value) })} />}
          </div>
          <div className="flex shrink-0">
            <Button type="button" size="icon" variant="ghost" className="max-sm:w-8" aria-label={`Đưa dòng ${i + 1} lên`} disabled={i === 0} onClick={() => move(i, i - 1)}><IconArrowUp /></Button>
            <Button type="button" size="icon" variant="ghost" className="max-sm:w-8" aria-label={`Đưa dòng ${i + 1} xuống`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}><IconArrowDown /></Button>
            <Button type="button" size="icon" variant="ghost" className="max-sm:w-8" aria-label={`Xóa dòng ${i + 1}`} onClick={() => update(rows.filter((x) => x.key !== r.key))}><IconTrash /></Button>
          </div>
        </li>))}</ol>}
      <Button type="button" size="sm" variant="outline" onClick={() => update([...rows, row()])}><IconPlus />{add}</Button>
    </div>
  );
}

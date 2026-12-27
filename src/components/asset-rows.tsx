"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { controlClass, useField } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { useUnsavedGuard } from "@/components/unsaved-guard";
import { ASSET_CONDITION, assetKey, SUGGESTED_ASSETS, type AssetCondition } from "@/lib/assets";
import { formatAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

export type AssetRow = { id?: number; name: string; nameEn: string; quantity: string; condition: AssetCondition; price: string; note: string; /** Đang chờ sửa hoặc mua bù, chỉ để xem. */ status?: string };
type Row = AssetRow & { key: number };

const blankRow: AssetRow = { name: "", nameEn: "", quantity: "1", condition: "GOOD", price: "", note: "" };
const isBlank = (r: AssetRow) => !r.id && !r.name.trim() && !r.nameEn.trim() && !r.price.trim() && !r.note.trim();
const send = (rows: Row[]) => JSON.stringify(rows.filter((r) => !isBlank(r)).map(({ id, name, nameEn, quantity, condition, price, note }) => ({ id, name, nameEn, quantity, condition, price, note })));
const cols = "md:grid md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_4rem_8.5rem_7.5rem_minmax(0,1fr)_2.25rem] md:items-start md:gap-x-2";

/** Bảng nhập cả danh sách đồ của một phòng. Đặt trong ActionForm, đổi `key` theo phiên bản để lưu xong thì nạp lại. */
export function AssetRows({ initial }: { initial: AssetRow[] }) {
  const next = useRef(initial.length);
  const make = (r: AssetRow): Row => ({ ...r, key: next.current++ });
  const [rows, setRows] = useState<Row[]>(() => (initial.length ? initial : [blankRow]).map((r, key) => ({ ...r, key: -key - 1 })));
  const [saved] = useState(() => send(rows));
  const value = send(rows);
  useUnsavedGuard(() => value !== saved);

  const set = (key: number, patch: Partial<AssetRow>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const names = new Set(rows.map((r) => assetKey(r.name)));
  const missing = SUGGESTED_ASSETS.filter(([name]) => !names.has(assetKey(name)));
  const suggest = () => setRows((all) => [...all.filter((r) => !isBlank(r)), ...missing.map(([name, nameEn, quantity]) => make({ ...blankRow, name, nameEn, quantity: String(quantity) }))]);
  /** Tên có trong gợi ý thì điền sẵn tiếng Anh. */
  const translate = (r: Row) => {
    const known = !r.nameEn.trim() && SUGGESTED_ASSETS.find(([name]) => assetKey(name) === assetKey(r.name));
    if (known) set(r.key, { nameEn: known[1] });
  };
  // Dòng trống không gửi đi, nên vị trí báo lỗi tính theo các dòng còn lại.
  const sent = rows.filter((r) => !isBlank(r));
  return (
    <div>
      <input type="hidden" name="rows" value={value} />
      <div className={cn("hidden border-b pb-1.5 text-xs text-muted-foreground", cols)} aria-hidden>
        <span>Tên món</span>
        <span>Tên tiếng Anh</span>
        <span>Số lượng</span>
        <span>Tình trạng</span>
        <span>Giá đền 1 cái (₫)</span>
        <span>Ghi chú</span>
      </div>
      <ul className="divide-y">
        {rows.map((r) => {
          const i = sent.indexOf(r);
          return (
            <li key={r.key} className={cn("grid grid-cols-2 gap-2 py-3 md:py-1.5", cols)}>
              <Cell field={`rows.${i}.name`} label="Tên món" className="col-span-2 md:col-span-1">
                {(p) => <input {...p} value={r.name} maxLength={80} autoComplete="off" onChange={(e) => set(r.key, { name: e.target.value })} onBlur={() => translate(r)} />}
              </Cell>
              <Cell field={`rows.${i}.nameEn`} label="Tên tiếng Anh" className="col-span-2 md:col-span-1">
                {(p) => <input {...p} value={r.nameEn} maxLength={80} autoComplete="off" onChange={(e) => set(r.key, { nameEn: e.target.value })} />}
              </Cell>
              <Cell field={`rows.${i}.quantity`} label="Số lượng">
                {(p) => <input {...p} value={r.quantity} inputMode="numeric" autoComplete="off" onChange={(e) => set(r.key, { quantity: e.target.value })} />}
              </Cell>
              <Cell field={`rows.${i}.condition`} label="Tình trạng">
                {(p) => (
                  <select {...p} value={r.condition} onChange={(e) => set(r.key, { condition: e.target.value as AssetCondition })}>
                    {Object.entries(ASSET_CONDITION).map(([k, c]) => (
                      <option key={k} value={k}>
                        {c.vi}
                      </option>
                    ))}
                  </select>
                )}
              </Cell>
              <Cell field={`rows.${i}.price`} label="Giá đền 1 cái (₫)">
                {(p) => (
                  <input
                    {...p}
                    value={r.price}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="Chưa đặt"
                    onChange={(e) => set(r.key, { price: e.target.value })}
                    onBlur={(e) => /^\d+$/.test(e.target.value) && set(r.key, { price: formatAmount(Number(e.target.value)) })}
                  />
                )}
              </Cell>
              <Cell field={`rows.${i}.note`} label="Ghi chú">
                {(p) => <input {...p} value={r.note} maxLength={200} autoComplete="off" onChange={(e) => set(r.key, { note: e.target.value })} />}
              </Cell>
              <Button type="button" variant="outline" className="col-span-2 h-10 md:col-span-1 md:h-9 md:px-0" aria-label={`Xóa ${r.name || "dòng trống"}`} onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
                <Trash2 className="size-4" aria-hidden />
                <span className="md:hidden">Xóa món này</span>
              </Button>
              {r.status && <p className="col-span-2 text-xs font-semibold text-red-800 md:col-span-7">{r.status}</p>}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2 py-3">
        <Button type="button" variant="outline" onClick={() => setRows((all) => [...all, make(blankRow)])}>
          <Plus className="size-4" aria-hidden />
          Thêm dòng
        </Button>
        {missing.length > 0 && (
          <Button type="button" variant="outline" onClick={suggest}>
            Chèn {missing.length} món thường có
          </Button>
        )}
      </div>
    </div>
  );
}

type CellProps = { id: string; name: string; "aria-invalid": true | undefined; "aria-describedby": string; "aria-label": string; className: string };

function Cell({ field, label, className, children }: { field: string; label: string; className?: string; children: (props: CellProps) => React.ReactNode }) {
  const { error, aria } = useField(field);
  return (
    <div className={cn("min-w-0", className)}>
      <span className="mb-1 block text-xs text-muted-foreground md:hidden" aria-hidden>
        {label}
      </span>
      {children({ ...aria, "aria-label": label, className: controlClass })}
      <p id={aria["aria-describedby"]} className={cn("text-xs text-red-700", !error && "sr-only")}>
        {error}
      </p>
    </div>
  );
}

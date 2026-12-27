"use client";

import { useState } from "react";
import { MoneyField, SubmitButton, TextField } from "@/components/action-form";
import { useUnsavedGuard } from "@/components/unsaved-guard";
import { ISSUE_KIND, type IssueKind } from "@/lib/assets";
import { formatAmount, formatVnd, parseAmount } from "@/lib/money";
import { cn } from "@/lib/utils";

type Item = { id: number; name: string; note: string; price: number; quantity: number };
/** `amount` null: tính theo giá đền nhân số lượng, tới khi người dùng tự sửa. */
type Mark = { kind: IssueKind; quantity: string; amount: string | null; note: string };
const CHOICES = [["OK", "Đủ"], ["DAMAGED", ISSUE_KIND.DAMAGED.vi], ["LOST", ISSUE_KIND.LOST.vi]] as const;

export function AssetChecklist({ items }: { items: Item[] }) {
  const [marks, setMarks] = useState<Record<number, Mark | undefined>>({});
  const set = (id: number, patch: Partial<Mark>) => setMarks((m) => {
      const old = m[id];
      return old ? { ...m, [id]: { ...old, ...patch } } : m;
    });
  const choose = (id: number, kind: "OK" | IssueKind) =>
    setMarks((m) => {
      if (kind !== "OK") return { ...m, [id]: { ...(m[id] ?? { quantity: "1", amount: null, note: "" }), kind } };
      const { [id]: _, ...rest } = m;
      return rest;
    });
  const suggested = (a: Item, quantity: string) => (a.price && Number(quantity) > 0 ? formatAmount(a.price * Number(quantity)) : "");
  const marked = items.flatMap((item) => {
    const mark = marks[item.id];
    return mark ? [{ item, mark, amount: mark.amount ?? suggested(item, mark.quantity) }] : [];
  });
  const total = marked.reduce((sum, x) => sum + (parseAmount(x.amount || "0") || 0), 0);
  useUnsavedGuard(() => marked.length > 0);
  return (
    <div>
      <input type="hidden" name="issues" value={JSON.stringify(marked.map(({ item, mark, amount }) => ({ id: item.id, kind: mark.kind, quantity: mark.quantity, amount, note: mark.note })))} />
      <ul className="border-t lg:grid lg:grid-cols-2 lg:gap-x-8">
        {items.map((a) => {
          const mark = marks[a.id];
          const i = marked.findIndex((x) => x.item.id === a.id);
          return (
            <li key={a.id} className={cn("border-b py-2", mark && "-mx-3 bg-amber-50 px-3")}>
              <fieldset className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                <legend className="sr-only">{a.name}</legend>
                <span className="min-w-0 text-sm" aria-hidden>
                  <span className="font-medium">{a.name}</span> x{a.quantity}
                  {a.note && <span className="block text-xs text-muted-foreground">{a.note}</span>}
                </span>
                <span className="flex overflow-hidden rounded-lg border bg-card text-sm">
                  {CHOICES.map(([value, label]) => {
                    const on = (mark?.kind ?? "OK") === value;
                    return (
                      <label
                        key={value}
                        className={cn(
                          "flex min-h-10 cursor-pointer items-center border-l px-3.5 first:border-l-0 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-focus-visible:ring-inset md:min-h-8",
                          on ? (value === "OK" ? "bg-emerald-50 font-semibold text-emerald-900" : "bg-red-700 font-semibold text-white") : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <input type="radio" name={`check-${a.id}`} checked={on} onChange={() => choose(a.id, value)} className="sr-only" />
                        {label}
                      </label>
                    );
                  })}
                </span>
              </fieldset>
              {mark && (
                <div className="mt-2 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4">
                  <TextField name={`issues.${i}.quantity`} label="Số lượng" hint={`Tối đa ${a.quantity}`} inputMode="numeric" autoComplete="off" value={mark.quantity} onChange={(e) => set(a.id, { quantity: e.target.value })} />
                  <MoneyField
                    name={`issues.${i}.amount`}
                    label="Tiền đền (₫)"
                    hint={a.price ? `Giá đền ${formatVnd(a.price)}/cái. Giảm theo hao mòn, 0 là không thu.` : "Món này chưa đặt giá đền. Để trống là không thu."}
                    value={i >= 0 ? marked[i].amount : ""}
                    onChange={(e) => set(a.id, { amount: e.target.value })}
                  />
                  <TextField name={`issues.${i}.note`} label="Ghi chú" hint="Hiện trong Bảo trì, không in trên phiếu." maxLength={200} autoComplete="off" value={mark.note} onChange={(e) => set(a.id, { note: e.target.value })} className="col-span-2" />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
        <SubmitButton>{marked.length ? `Ghi ${marked.length} món hỏng, mất` : "Đủ đồ, không hỏng gì"}</SubmitButton>
        {marked.length > 0 && (
          <p className="text-sm">
            Cộng vào phiếu <strong className="tabular-nums">{formatVnd(total)}</strong>, và thêm {marked.length} việc vào Bảo trì.
          </p>
        )}
      </div>
    </div>
  );
}

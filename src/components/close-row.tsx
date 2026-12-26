"use client";

import { useState } from "react";
import { CheckField, TextField } from "@/components/action-form";
import { formatDay } from "@/lib/dates";
import { formatReading, formatVnd } from "@/lib/money";

type Meter = { value: number | null; date: string | null; usage: number | null };
type Props = {
  row: {
    bookingId: number;
    code: string;
    roomNumber: string;
    guestName: string;
    lines: { description: string; amount: number }[];
    previous: { electric: Meter; water: Meter };
    open: { electric: number | null; water: number | null } | null;
  };
  prices: { electric: number | null; water: number | null };
};

const read = (v: string) => (/^\d{1,7}([.,]\d{1,2})?$/.test(v.trim()) ? Number(v.trim().replace(",", ".")) : null);
const text = (v: number | null | undefined) => (v == null ? "" : formatReading(v));

/** Tính thử ngay khi gõ. Số tiền chính thức do máy chủ tính lại khi lập phiếu. */
export function CloseRow({ row, prices }: Props) {
  const [chosen, setChosen] = useState(true);
  const [values, setValues] = useState({ electric: text(row.open?.electric), water: text(row.open?.water) });
  const used = (u: "electric" | "water") => {
    const now = read(values[u]);
    const before = row.previous[u].value;
    return now === null || before === null || now < before ? null : Math.round((now - before) * 100) / 100;
  };
  const cost = (u: "electric" | "water") => {
    const n = used(u);
    return n === null || prices[u] === null ? null : Math.round(n * prices[u]);
  };
  const costs = [cost("electric"), cost("water")];
  const fixed = row.lines.reduce((s, l) => s + l.amount, 0);
  const field = (u: "electric" | "water", label: string, unit: string) => {
    const p = row.previous[u];
    const n = used(u);
    return (
      <TextField
        name={`rows.${row.bookingId}.${u}`}
        label={`${label} (${unit})`}
        value={values[u]}
        onChange={(e) => setValues({ ...values, [u]: e.target.value })}
        disabled={!chosen}
        inputMode="decimal"
        autoComplete="off"
        hint={[p.value !== null && `Lần trước ${text(p.value)} (${formatDay(p.date!)})`, n !== null && `dùng ${text(n)}`, p.usage !== null && `kỳ trước ${text(p.usage)}`].filter(Boolean).join(", ")}
      />
    );
  };
  return (
    <fieldset className="rounded-xl border bg-card p-4">
      <legend className="sr-only">
        Phòng {row.roomNumber}, {row.guestName}
      </legend>
      <CheckField name={`rows.${row.bookingId}.chosen`} label={`${row.roomNumber} · ${row.guestName}`} checked={chosen} onChange={(e) => setChosen(e.target.checked)} className="font-medium" />
      <div className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {field("electric", "Điện", "kWh")}
        {field("water", "Nước", "m³")}
      </div>
      {chosen && (
        <>
          <CheckField name={`rows.${row.bookingId}.acceptJump`} label="Số tăng nhiều nhưng đã kiểm tra đúng" />
          <dl className="mt-1 space-y-1 border-t pt-3 text-sm">
            {[...row.lines, ...(costs[0] !== null ? [{ description: "Điện", amount: costs[0] }] : []), ...(costs[1] !== null ? [{ description: "Nước", amount: costs[1] }] : [])].map((l, i) => (
              <div key={i} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{l.description}</dt>
                <dd className="shrink-0 tabular-nums">{formatVnd(l.amount)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-4 font-semibold">
              <dt>{costs.includes(null) ? "Tạm tính, chưa đủ điện nước" : "Tổng phiếu"}</dt>
              <dd className="shrink-0 tabular-nums">{formatVnd(fixed + (costs[0] ?? 0) + (costs[1] ?? 0))}</dd>
            </div>
          </dl>
        </>
      )}
    </fieldset>
  );
}

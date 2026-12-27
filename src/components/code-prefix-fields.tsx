"use client";

import { useState } from "react";
import { TextField } from "@/components/action-form";
import { BOOKING_SOURCE } from "@/lib/labels";

type Source = keyof typeof BOOKING_SOURCE;

/** Chữ đầu của mã booking theo từng nguồn, kèm mã mẫu đổi theo khi gõ. */
export function CodePrefixFields({ values, stamp }: { values: Partial<Record<Source, string>>; stamp: string }) {
  const [typed, setTyped] = useState(values);
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
      {(Object.keys(BOOKING_SOURCE) as Source[]).map((k) => (
        <TextField
          key={k}
          name={`codePrefixes.${k}`}
          label={BOOKING_SOURCE[k]}
          value={typed[k] ?? "SF"}
          onChange={(e) => setTyped({ ...typed, [k]: e.target.value.toUpperCase().replace(/\s/g, "") })}
          hint={`Ví dụ: ${typed[k] || "SF"}${stamp}-001`}
          maxLength={4}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
      ))}
    </div>
  );
}

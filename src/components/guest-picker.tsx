"use client";

import { useEffect, useState } from "react";
import { searchGuestsAction } from "@/app/stay-actions";
import { SelectField, TextField } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { isDay } from "@/lib/dates";
import { permitConflict } from "@/lib/stay-permit";

type Found = Awaited<ReturnType<typeof searchGuestsAction>>;

/** Gõ tên để tìm khách cũ; không có thì tạo khách mới ngay từ tên vừa gõ. */
export function GuestPicker({ countryOptions, stay }: { countryOptions: React.ReactNode; stay?: { from: string; to: string } }) {
  const [name, setName] = useState("");
  const [found, setFound] = useState<Found>([]);
  const [picked, setPicked] = useState<Found[number] | null>(null);

  useEffect(() => {
    if (picked || name.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      searchGuestsAction(name).then(
        (r) => live && setFound(r),
        () => {},
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [name, picked]);

  const conflict = picked && stay && isDay(stay.from) && isDay(stay.to) ? permitConflict(picked.permitExpiry, stay.from, stay.to) : null;
  if (picked)
    return (
      <>
        <div className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3 text-sm">
          <input type="hidden" name="guestId" value={picked.id} />
          <div className="min-w-0">
            <p className="truncate font-medium">{picked.fullName}</p>
            <p className="truncate text-xs text-muted-foreground">Khách cũ{picked.detail && ` · ${picked.detail}`}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setPicked(null)}>
            Đổi
          </Button>
        </div>
        {conflict && (
          <p role="status" className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
            {conflict}
          </p>
        )}
      </>
    );
  const shown = name.trim().length >= 2 ? found : [];
  return (
    <div className="space-y-2">
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
        <TextField name="fullName" label="Họ tên khách" hint="Như trên hộ chiếu hoặc CCCD." value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
        <SelectField name="nationality" label="Quốc tịch" defaultValue="" required>
          {countryOptions}
        </SelectField>
        <TextField name="phone" label="Số điện thoại" type="tel" autoComplete="off" />
      </div>
      {shown.length > 0 && (
        <div className="rounded-lg border bg-muted/50 p-2">
          <p className="px-1 pb-1 text-xs text-muted-foreground">Đã từng ở? Bấm để chọn khách cũ:</p>
          <ul className="flex flex-wrap gap-2">
            {shown.map((g) => (
              <li key={g.id} className="max-w-full">
                <button type="button" onClick={() => setPicked(g)} className="max-w-full rounded-lg border bg-card px-3 py-2 text-left text-sm hover:border-primary">
                  <span className="block truncate font-medium">{g.fullName}</span>
                  {g.detail && <span className="block truncate text-xs text-muted-foreground">{g.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

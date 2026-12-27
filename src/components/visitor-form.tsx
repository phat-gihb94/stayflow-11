"use client";

import { useRef, useState } from "react";
import { addVisitorAction, readVisitorPapersAction } from "@/app/ops-actions";
import { ActionForm, FileField, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { ID_TYPE } from "@/lib/labels";
import { fold } from "@/lib/text";
import { cn } from "@/lib/utils";

type Known = { fullName: string; idType: string; idNumber: string; phone: string };
const BLANK: Known = { fullName: "", idType: "CCCD", idNumber: "", phone: "" };
const IMAGES = "image/jpeg,image/png,image/webp";

/** Chụp giấy tờ thì app đọc và điền sẵn, người ghi xem lại. Từng đến rồi thì bấm tên để điền lại. */
export function VisitorForm({ known, children }: { known: Known[]; children: React.ReactNode }) {
  const [v, setV] = useState(BLANK);
  const [round, setRound] = useState(0);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const turn = useRef(0);
  const set = (patch: Partial<Known>) => setV((old) => ({ ...old, ...patch }));

  async function read() {
    const mine = ++turn.current;
    const data = new FormData();
    for (const input of box.current?.querySelectorAll<HTMLInputElement>("input[type=file]") ?? []) if (input.files?.[0]) data.append(input.name, input.files[0]);
    if ([...data.keys()].length === 0) return setNotice(null);
    setReading(true);
    setNotice(null);
    let result: Awaited<ReturnType<typeof readVisitorPapersAction>>;
    try {
      result = await readVisitorPapersAction(data);
    } catch {
      result = { ok: false, message: "Không đọc được ảnh. Kiểm tra kết nối mạng, hoặc nhập tay." };
    }
    // Người dùng đã chọn ảnh khác trong lúc chờ.
    if (mine !== turn.current) return;
    setReading(false);
    if (!result.ok) return setNotice({ ok: false, text: `${result.message} Ảnh vẫn được lưu khi bạn ghi giờ vào.` });
    const { fullName, idType, idNumber, warnings } = result.data;
    set({ ...(fullName && { fullName }), ...(idType && { idType }), ...(idNumber && { idNumber }) });
    setNotice({ ok: true, text: ["Đã điền từ ảnh. So lại tên và số trước khi ghi.", ...warnings].join(" ") });
  }

  const key = fold(v.fullName);
  const matches = key.length >= 2 ? known.filter((k) => fold(k.fullName).includes(key) && !(k.idNumber === v.idNumber && k.idType === v.idType)).slice(0, 5) : [];
  return (
    <ActionForm
      action={async (state, data) => {
        const next = await addVisitorAction(state, data);
        if (next?.ok) {
          turn.current++;
          setV(BLANK);
          setNotice(null);
          setReading(false);
          setRound((r) => r + 1);
        }
        return next;
      }}
      resetOnSuccess
      className="space-y-2"
    >
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">{children}</div>
      <div key={round} ref={box} className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <FileField name="front" label="Ảnh CCCD mặt trước, hoặc trang hộ chiếu có ảnh" accept={IMAGES} onChange={() => void read()} hint="Không có ảnh vẫn ghi được. Người từng đến thì app dùng lại ảnh cũ." />
        <FileField name="back" label="Ảnh mặt sau CCCD" accept={IMAGES} onChange={() => void read()} />
      </div>
      <div aria-live="polite">
        {reading && <p className="text-sm text-muted-foreground">Đang đọc ảnh, có thể mất đến 20 giây…</p>}
        {notice && <p className={cn("rounded-lg px-3 py-2 text-sm", notice.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-800")}>{notice.text}</p>}
      </div>
      <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
        <div>
          <TextField name="fullName" label="Họ tên người đến thăm" maxLength={100} autoComplete="off" value={v.fullName} onChange={(e) => set({ fullName: e.target.value })} required />
          {matches.length > 0 && (
            <ul className="mb-1 flex flex-wrap gap-1.5" aria-label="Người từng đến">
              {matches.map((m) => (
                <li key={`${m.idType}${m.idNumber}`} className="max-w-full">
                  <button type="button" onClick={() => setV(m)} className="max-w-full truncate rounded-lg border bg-card px-2.5 py-1.5 text-left text-xs hover:border-primary">
                    Từng đến: <strong>{m.fullName}</strong> · {m.idNumber}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <SelectField name="idType" label="Loại giấy tờ" value={v.idType} onChange={(e) => set({ idType: e.target.value })}>
          {Object.entries(ID_TYPE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </SelectField>
        <TextField name="idNumber" label="Số giấy tờ" maxLength={30} autoComplete="off" value={v.idNumber} onChange={(e) => set({ idNumber: e.target.value })} required />
        <TextField name="phone" label="Số điện thoại" inputMode="tel" maxLength={30} autoComplete="off" value={v.phone} onChange={(e) => set({ phone: e.target.value })} />
        <TextField name="notes" label="Ghi chú" maxLength={300} autoComplete="off" />
      </div>
      <SubmitButton disabled={reading}>Ghi giờ vào</SubmitButton>
    </ActionForm>
  );
}

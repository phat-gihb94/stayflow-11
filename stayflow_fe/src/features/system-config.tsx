import { IconAlertTriangle, IconArrowRight, IconLock, IconLockOpen } from "@tabler/icons-react";
import { Search } from "@/components/filters";
import { matches } from "@/lib/format";
import { useState } from "react";
import { FieldInput, type Values } from "@/components/fields";
import { Loaded, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAction, useApi } from "@/features/useApi";
import { api, type ApiError } from "@/services/api";
import type { ConfigValue } from "@/types";

const choices = (c: ConfigValue) => c.choices.split("|").filter(Boolean).map((x) => { const [value, label] = x.split("="); return { value, label }; });
const shown = (c: ConfigValue, v: string) => (c.type === "CHOICE" ? choices(c).find((x) => x.value === v)?.label : v) || "(để trống)";

/** Các giá trị lưu trong bảng config_values. Khóa sẵn, và hỏi lại kèm giá trị cũ, mới trước khi lưu. */
export function SystemConfig() {
  const query = useApi<ConfigValue[]>("/config");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [unlocked, setUnlocked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sure, setSure] = useState(false);
  const [q, setQ] = useState("");
  const save = useAction("Đã lưu thông số hệ thống.");
  const lock = () => { setEdits({}); setUnlocked(false); save.reset(); };
  return (
    <Loaded query={query}>{(list) => {
      const changed = list.filter((c) => edits[c.key] !== undefined && edits[c.key] !== c.value);
      const hit = (c: ConfigValue) => matches(q, c.group_name, c.name, c.key, c.description);
      const errors = (save.error as ApiError | null)?.fields ?? {};
      const submit = () => save.mutate(() => api.put("/config", { items: changed.map((c) => ({ key: c.key, old: c.value, value: edits[c.key] })) }), { onSuccess: lock, onSettled: () => setAsking(false) });
      return (
        <div className="space-y-5">
          <div className="flex flex-wrap items-start gap-4 rounded-xl border border-[var(--st-dirty)] bg-[var(--st-dirty-bg)] p-4 md:p-5">
            <IconAlertTriangle className="mt-0.5 size-5 shrink-0 text-[var(--st-dirty)]" />
            <div className="min-w-60 flex-1 text-sm"><p className="font-semibold">Không nên thay đổi nếu chưa chắc</p><p className="mt-1 max-w-prose">App dùng các giá trị này để tính tiền và dọn dữ liệu. Đổi sai có thể làm sai hóa đơn hoặc xóa mất yêu cầu của khách. Thuế thì hỏi kế toán hoặc cơ quan thuế trước.</p></div>
            {unlocked ? <Button variant="outline" onClick={lock}><IconLock />Khóa lại</Button> : <Button variant="outline" onClick={() => setUnlocked(true)}><IconLockOpen />Mở khóa để sửa</Button>}
          </div>
          <Search value={q} onChange={setQ} placeholder="Tên thông số, ví dụ thuế" />
          {[...new Set(list.filter(hit).map((c) => c.group_name))].map((g) => (
            <Panel key={g} title={g} flush><ul className="divide-y border-t">{list.filter((c) => c.group_name === g && hit(c)).map((c) => (
              <li key={c.key} className="grid gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_18rem]">
                <div className="min-w-0 text-sm"><p className="font-medium">{c.name}</p><code className="text-xs text-muted-foreground">{c.key}</code>{c.description && <p className="mt-1.5 max-w-prose text-muted-foreground">{c.description}</p>}<p className="mt-1.5 max-w-prose"><span className="text-muted-foreground">Ảnh hưởng: </span>{c.effect}</p></div>
                <div className="text-sm">{unlocked
                  ? <FieldInput field={{ name: c.key, label: "Giá trị", type: c.type === "CHOICE" ? "select" : c.type === "NUMBER" ? "number" : "text", options: choices(c), ...(c.type === "NUMBER" && { min: String(c.min_value ?? 0), max: String(c.max_value ?? "") }) }} values={{ [c.key]: edits[c.key] ?? c.value }} set={(p: Values) => { setEdits((x) => ({ ...x, [c.key]: String(p[c.key] ?? "") })); if (save.error) save.reset(); }} error={errors[c.key]} />
                  : <p className="text-base font-semibold break-words">{shown(c, c.value)}</p>}
                  {c.value !== c.default_value && <p className="mt-1.5 text-xs text-muted-foreground">Ban đầu: {shown(c, c.default_value)}</p>}</div>
              </li>))}</ul></Panel>
          ))}
          {unlocked && <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
            {save.error && <p role="alert" className="mr-auto text-sm text-destructive">{save.error.message}</p>}
            <span className="text-sm text-muted-foreground">{changed.length ? `${changed.length} thông số đã đổi` : "Chưa đổi gì"}</span>
            <Button disabled={!changed.length} onClick={() => { setSure(false); setAsking(true); }}>Xem lại và lưu</Button></div>}
          <Dialog open={asking} onOpenChange={setAsking}><DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader><DialogTitle>Bạn chắc chứ?</DialogTitle><DialogDescription>Thay đổi có hiệu lực ngay và được ghi vào nhật ký.</DialogDescription></DialogHeader>
            <ul className="divide-y rounded-lg border">{changed.map((c) => <li key={c.key} className="p-4 text-sm"><p className="font-medium">{c.name}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-2"><span className="text-muted-foreground line-through">{shown(c, c.value)}</span><IconArrowRight className="size-4 shrink-0" aria-label="đổi thành" /><b>{shown(c, edits[c.key])}</b></p>
              <p className="mt-1.5 text-muted-foreground">{c.effect}</p></li>)}</ul>
            <label className="flex items-start gap-3 text-sm"><Checkbox className="mt-0.5" checked={sure} onCheckedChange={(x) => setSure(x === true)} />Tôi đã kiểm tra các giá trị mới và hiểu ảnh hưởng.</label>
            <DialogFooter><Button variant="outline" onClick={() => setAsking(false)}>Quay lại</Button><Button disabled={!sure || save.isPending} onClick={submit}>Lưu thay đổi</Button></DialogFooter>
          </DialogContent></Dialog>
        </div>);
    }}</Loaded>
  );
}

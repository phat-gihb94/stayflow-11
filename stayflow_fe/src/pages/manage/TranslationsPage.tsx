import { useState } from "react";
import { Chips, Search } from "@/components/filters";
import { Flag } from "@/components/flag";
import { Badge, Empty, Loaded, Page, Pager, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { matches } from "@/lib/format";
import { homePath, langNames, langs, type Lang } from "@/lib/i18n";
import { api } from "@/services/api";
import type { Lookup, Translation } from "@/types";

const keyOf = (t: Translation) => `${t.entity}/${t.entity_id}/${t.field}`;

export default function TranslationsPage() {
  const lookups = useApi<Lookup[]>("/lookups");
  const f = useFilters();
  return (
    <Page form title="Bản dịch" guide="translations">
      <Loaded query={lookups}>{(all) => {
        const items = all.filter((l) => l.kind === "LANGUAGE" && (langs as readonly string[]).includes(l.code) && l.code !== "vi" && l.code !== "en");
        const at = items.find((l) => l.code === f.get("lang")) ?? items[0];
        if (!at) return <Empty>Chưa có thứ tiếng nào cần dịch.</Empty>;
        return (
          <>
            <div role="group" aria-label="Chọn thứ tiếng" className="flex flex-wrap gap-2">{items.map((l) => <Button key={l.id} variant={l.id === at.id ? "default" : "outline"} aria-pressed={l.id === at.id} onClick={() => f.set({ lang: l.code })}><Flag country={l.icon} />{l.name_vi}{!l.is_active && " (đang tắt)"}</Button>)}</div>
            <Editor key={at.code} lang={at.code as Lang} name={at.name_vi} active={at.is_active} />
          </>
        );
      }}</Loaded>
    </Page>
  );
}

function Editor({ lang, name, active }: { lang: Lang; name: string; active: boolean }) {
  const query = useApi<Translation[]>("/translations", { lang });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const f = useFilters();
  const show = f.get("status") || "all", q = f.get("search");
  const save = useAction("Đã lưu bản dịch.");
  const list = query.data ?? [];
  const changed = list.filter((t) => draft[keyOf(t)] !== undefined && draft[keyOf(t)] !== t.text);
  const todo = list.filter((t) => !t.text || t.outdated);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Chips label="Lọc câu" value={show} onChange={(v) => f.set({ status: v })} options={[{ value: "all", label: `Tất cả (${list.length})` }, { value: "todo", label: `Cần dịch (${todo.length})` }]} />
        <Search value={q} onChange={f.search} placeholder="Câu tiếng Việt, tiếng Anh, bản dịch" />
        {active && <Button variant="outline" asChild><a href={homePath(lang)} target="_blank" rel="noreferrer">Xem trang {langNames[lang].language}</a></Button>}
      </div>
      <Loaded query={query}>{(items) => {
        // Giữ lại câu đang sửa dở để nó không biến mất giữa chừng.
        const found = items.filter((t) => (show === "all" || !t.text || t.outdated || draft[keyOf(t)] !== undefined) && matches(q, t.group, t.label, t.vi, t.en, t.text));
        const rows = found.slice((f.page - 1) * f.limit, f.page * f.limit);
        if (!found.length) return <Panel><Empty>{q ? "Không có câu nào khớp." : <>Đã dịch hết sang tiếng khách {name}.</>}</Empty></Panel>;
        return <>{[...new Set(rows.map((t) => t.group))].map((g) => (
          <Panel key={g} title={g} flush><ul className="mt-3 divide-y border-t">{rows.filter((t) => t.group === g).map((t) => {
            const k = keyOf(t), value = draft[k] ?? t.text, long = (t.en || t.vi).length > 60;
            const props = { id: k, lang: langNames[lang].html, maxLength: 4000, value, placeholder: "Chưa dịch, khách thấy tiếng Anh", onChange: (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value })) };
            return <li key={k} className="grid gap-x-6 gap-y-2 px-4 py-3 md:grid-cols-2 md:px-5"><label htmlFor={k} className="text-sm"><span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{t.label}{t.outdated && <Badge tone="dirty">Câu gốc đã đổi</Badge>}</span><span className="mt-0.5 block whitespace-pre-line">{t.vi}</span>{t.en && t.en !== t.vi && <span className="block whitespace-pre-line text-muted-foreground">{t.en}</span>}</label>{long ? <Textarea {...props} rows={Math.min(8, Math.ceil((t.en || t.vi).length / 60) + 1)} /> : <Input {...props} className="self-center" />}</li>;
          })}</ul></Panel>))}<div className="rounded-xl border bg-card [&>nav]:border-0"><Pager filters={f} total={found.length} /></div></>;
      }}</Loaded>
      {changed.length > 0 && <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-4 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6"><span className="text-sm text-muted-foreground">Đã sửa {changed.length} câu</span><Button disabled={save.isPending} onClick={() => save.mutate(async () => { await api.put("/translations", { lang, items: changed.map((t) => ({ entity: t.entity, entity_id: t.entity_id, field: t.field, text: draft[keyOf(t)] })) }); setDraft({}); })}>Lưu bản dịch</Button></div>}
    </>
  );
}

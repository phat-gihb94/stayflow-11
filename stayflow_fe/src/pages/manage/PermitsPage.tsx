import { IconBell, IconCopy, IconUsers, IconAlertTriangle } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Popup } from "@/components/popup";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { copy } from "@/lib/copy";
import { country, date } from "@/lib/format";
import type { Tone } from "@/lib/labels";
import { api } from "@/services/api";
import type { List, Permit } from "@/types";

const tones: Record<Permit["level"], Tone> = { "": "neutral", OK: "ready", SOON: "occupied", HIGH: "dirty", URGENT: "maintenance", LATE: "maintenance" };
const left = (p: Permit) => (p.days < 0 ? `Quá hạn ${-p.days} ngày` : p.days === 0 ? "Hết hạn hôm nay" : `Còn ${p.days} ngày`);

function Message({ p, onClose }: { p: Permit; onClose: () => void }) {
  const [text, setText] = useState(p.message);
  const save = useAction("Đã ghi nhận lần nhắc.");
  const { can } = useAuth();
  return (
    <Popup open onClose={onClose} title={`Nhắc ${p.full_name}, phòng ${p.room_number}`} hint="Sửa lại nếu cần, bấm Chép rồi dán vào Zalo hoặc email. App không tự gửi."
      footer={<><Button variant="outline" onClick={(e) => void copy(text, e.currentTarget, "Đã chép lời nhắc.")}><IconCopy />Chép</Button>{can("guests:update") && p.in_house && <Button disabled={save.isPending} onClick={() => save.mutate(() => api.post(`/permits/${p.id}/reminded`).then(onClose))}>Đã nhắc khách</Button>}</>}>
      <Textarea aria-label="Lời nhắc" rows={16} value={text} onChange={(e) => setText(e.target.value)} />
    </Popup>
  );
}

export default function PermitsPage() {
  const f = useFilters();
  const status = f.get("status");
  const query = useApi<List<Permit>>("/permits", { ...f.list, status });
  const [item, setItem] = useState<Permit | null>(null);
  return (
    <Page title="Hạn tạm trú" guide="permits">
      <div className="flex flex-wrap gap-3"><Chips label="Lọc" value={status} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả", icon: IconUsers }, { value: "REMIND", label: "Cần nhắc", icon: IconBell }, { value: "MISSING", label: "Chưa ghi hạn", icon: IconAlertTriangle }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên khách, phòng" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(p) => p.id} empty={status === "REMIND" ? "Không có khách nào cần nhắc hôm nay." : status === "MISSING" ? "Khách nước ngoài nào cũng đã ghi hạn tạm trú." : "Không có khách nước ngoài nào đang ở hoặc sắp đến."} columns={[
        { head: "Khách", cell: (p) => <><Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/manage/guests/${p.guest_id}`}>{p.full_name}</Link><span className="block text-xs text-muted-foreground">{country(p.nationality)}</span></> },
        { head: "Phòng", cell: (p) => <><b>{p.room_number}</b><span className="block text-xs text-muted-foreground">{p.in_house ? "Đang ở" : `Đến ${date(p.check_in)}`}</span></> },
        { head: "Loại", cell: (p) => p.permit_type || "–" },
        { head: "Được ở tới", cell: (p) => p.expiry ? <>{date(p.expiry)}<span className="mt-1 block"><Badge tone={tones[p.level]}>{left(p)}</Badge></span></> : <span className="text-[var(--st-dirty)]">Chưa ghi hạn</span> },
        { head: "Trả phòng", cell: (p) => <>{date(p.check_out)}{p.conflict && <span className="block max-w-72 text-xs whitespace-normal text-[var(--st-maintenance)]">{p.conflict}</span>}</> },
        { head: "Đã nhắc", cell: (p) => p.reminded_on ? <>{date(p.reminded_on)}<span className="block text-xs text-muted-foreground">{p.reminded_by}</span></> : <span className="text-muted-foreground">Chưa</span> },
        { head: "", right: true, cell: (p) => p.expiry && <Button size="sm" variant={p.remind ? "default" : "outline"} onClick={() => setItem(p)}>{p.remind ? "Nhắc khách" : "Lời nhắc"}</Button> },
      ]} /></Panel>
      {item && <Message key={item.id} p={item} onClose={() => setItem(null)} />}
    </Page>
  );
}

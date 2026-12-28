import { IconDoorEnter, IconDoorExit, IconPhoto, IconUsers } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Files } from "@/components/files";
import { Chips, Search } from "@/components/filters";
import { Badge, Loaded, Page, PagedTable, Panel } from "@/components/page";
import { Popup } from "@/components/popup";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { ExportButton } from "@/features/export-button";
import { sideNames } from "@/features/id-photos";
import { useAction, useApi } from "@/features/useApi";
import { useVisitorForm } from "@/features/visitor-form";
import { useFilters } from "@/hooks/useFilters";
import { dateTime } from "@/lib/format";
import { idType } from "@/lib/labels";
import { api } from "@/services/api";
import type { FileInfo, List, Visitor } from "@/types";

function Photos({ v, onClose }: { v: Visitor; onClose: () => void }) {
  const query = useApi<FileInfo[]>(`/visitors/${v.id}/files`);
  return <Popup open onClose={onClose} title={`Ảnh giấy tờ của ${v.full_name}`} hint="Gồm cả ảnh chụp ở những lần đến trước."><Loaded query={query}>{(files) => <Files url={`/visitors/${v.id}/files`} files={files} kinds={["ID_FRONT", "ID_BACK"]} labels={sideNames(v.id_type)} />}</Loaded></Popup>;
}

export default function VisitorsPage() {
  const f = useFilters();
  const status = f.get("status");
  const query = useApi<List<Visitor>>("/visitors", { ...f.list, status });
  const { can } = useAuth();
  const add = useVisitorForm();
  const start = useAction();
  const leave = useAction("Đã ghi giờ ra.");
  const [photos, setPhotos] = useState<Visitor | null>(null);
  const edit = can("guests:update");
  return (
    <Page title="Người đến thăm" guide="visitors" actions={<>{can("guests:declare") && <ExportButton url="/visitors/export" params={{ search: f.get("search") }} />}{edit && <Button disabled={start.isPending} onClick={() => start.mutate(() => add())}>Ghi người đến thăm</Button>}</>}>
      <div className="flex flex-wrap gap-3"><Chips label="Tình trạng" value={status} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả", icon: IconUsers }, { value: "INSIDE", label: "Đang trong nhà", icon: IconDoorEnter }, { value: "LEFT", label: "Đã về", icon: IconDoorExit }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên, phòng, SĐT, số giấy tờ" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(v) => v.id} faded={(v) => Boolean(v.left_at)} empty={f.get("search") ? "Không tìm thấy ai." : status === "INSIDE" ? "Không có người đến thăm nào đang trong nhà." : "Chưa ghi người đến thăm nào."} columns={[
        { head: "Họ và tên", cell: (v) => <><span className="font-medium">{v.full_name}</span>{v.phone && <span className="block text-xs text-muted-foreground">{v.phone}</span>}</> },
        { head: "Giấy tờ", cell: (v) => <>{v.id_number}<span className="block text-xs text-muted-foreground">{idType[v.id_type]}</span></> },
        { head: "Thăm phòng", cell: (v) => <Link className="text-primary underline-offset-4 hover:underline" to={`/manage/bookings/${v.booking_id}`}><b>{v.room_number}</b><span className="block text-xs">{v.host_name}</span></Link> },
        { head: "Vào lúc", cell: (v) => <>{dateTime(v.arrived_at)}<span className="block text-xs text-muted-foreground">{v.recorded_by}</span></> },
        { head: "Ra lúc", cell: (v) => v.left_at ? dateTime(v.left_at) : <Badge tone="occupied">Đang trong nhà</Badge> },
        { head: "Ghi chú", cell: (v) => <span className="block max-w-56 whitespace-normal">{v.notes || "–"}</span> },
        { head: "", right: true, cell: (v) => <span className="flex justify-end gap-2"><Button size="sm" variant="outline" onClick={() => setPhotos(v)}><IconPhoto />Ảnh</Button>{edit && !v.left_at && <Button size="sm" variant="outline" disabled={leave.isPending} onClick={() => leave.mutate(() => api.post(`/visitors/${v.id}/left`))}>Đã về</Button>}</span> },
      ]} /></Panel>
      {photos && <Photos v={photos} onClose={() => setPhotos(null)} />}
    </Page>
  );
}

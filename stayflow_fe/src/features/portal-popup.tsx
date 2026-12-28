import { IconAlertTriangle, IconCheck, IconExternalLink, IconFileSpreadsheet } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Chips } from "@/components/filters";
import { Loaded } from "@/components/page";
import { Dropdown } from "@/components/pickers";
import { Popup } from "@/components/popup";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { PORTAL } from "@/features/declare-popup";
import { useAction, useApi } from "@/features/useApi";
import { date } from "@/lib/format";
import { api } from "@/services/api";
import type { PortalList } from "@/types";

/** Tải file đúng mẫu của cổng Bộ Công an cho nhiều khách một lần, rồi đánh dấu cả nhóm sau khi cổng nhận. */
export function PortalPopup({ onClose }: { onClose: () => void }) {
  const [who, setWho] = useState<"FOREIGN" | "VN">("FOREIGN");
  const [off, setOff] = useState<number[]>([]); // người bị bỏ chọn; mặc định chọn hết người đủ thông tin
  const [reasons, setReasons] = useState<Record<number, number>>({});
  const [sent, setSent] = useState<number[] | null>(null); // những người có trong file vừa tải
  const query = useApi<PortalList>("/declarations/portal", { who });
  const download = useAction();
  const mark = useAction(`Đã đánh dấu ${sent?.length ?? 0} khách.`);
  const vietnamese = who === "VN";
  const items = query.data?.items ?? [];
  const reason = (id: number, suggested: number) => reasons[id] ?? suggested;
  const picked = items.filter((g) => g.problems.length === 0 && !off.includes(g.id));
  const unsure = vietnamese ? picked.filter((g) => !reason(g.id, g.reason)).length : 0;
  const busy = download.isPending || mark.isPending || query.isPlaceholderData;
  const save = () => {
    const ids = picked.map((g) => g.id);
    const pick = picked.map((g) => (vietnamese ? `${g.id}:${reason(g.id, g.reason)}` : `${g.id}`)).join(",");
    download.mutate(async () => { await api.download("/declarations/portal/file", { who, pick }); setSent(ids); });
  };
  return (
    <Popup wide open onClose={onClose} title="File tải lên cổng Bộ Công an" hint="Một file khai cho nhiều khách, đúng mẫu của cổng. Chỉ gồm khách đã đến mà chưa khai báo."
      footer={sent
        ? <><Button variant="outline" onClick={() => setSent(null)}>Quay lại</Button><Button disabled={busy} onClick={() => mark.mutate(async () => { await api.post("/declarations/declared", { ids: sent }); onClose(); })}><IconCheck />Đánh dấu {sent.length} khách đã khai báo</Button></>
        : <Button disabled={busy || picked.length === 0 || unsure > 0} onClick={save}><IconFileSpreadsheet />Tải file ({picked.length} khách)</Button>}>
      {sent ? (
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li>File đã nằm trong thư mục tải về. Mở cổng và đăng nhập tài khoản của cơ sở. <a className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-4" href={PORTAL} target="_blank" rel="noreferrer">Mở cổng<IconExternalLink className="size-4" /></a></li>
          <li>Ở phần tải danh sách từ file, chọn file vừa tải. Xem lại từng dòng trên cổng trước khi gửi.</li>
          <li>Cổng báo nhận thành công thì quay lại đây bấm nút đánh dấu. Cổng báo lỗi thì đừng đánh dấu.</li>
          <li>File có số giấy tờ của khách, nên xóa khỏi máy khi đã gửi xong.</li>
        </ol>
      ) : (
        <div className="space-y-4">
          <Chips label="Loại khách" value={who} onChange={(v) => { setWho(v as typeof who); setOff([]); }} options={[{ value: "FOREIGN", label: "Khách nước ngoài" }, { value: "VN", label: "Khách Việt Nam" }]} />
          <Loaded query={query}>{(d) => d.items.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">Không còn khách nào trong nhóm này chưa khai báo.</p> : (
            <ul className="divide-y rounded-lg border">{d.items.map((g) => {
              const blocked = g.problems.length > 0, id = `portal-${g.id}`;
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3 text-sm">
                  <Checkbox id={id} disabled={blocked} checked={!blocked && !off.includes(g.id)} onCheckedChange={(on) => setOff(on ? off.filter((x) => x !== g.id) : [...off, g.id])} />
                  <label htmlFor={id} className="min-w-0 flex-1 basis-48"><span className="block font-medium">{g.full_name}</span><span className="text-muted-foreground">Phòng {g.room_number}, {date(g.from)} đến {date(g.to)}</span></label>
                  {blocked
                    ? <p className="flex w-full items-start gap-1.5 text-[var(--st-dirty)] sm:w-auto sm:max-w-72"><IconAlertTriangle className="mt-0.5 size-4 shrink-0" /><span>Cần bổ sung {g.problems.join(", ")}. <Link className="font-medium underline underline-offset-4" to={`/manage/guests/${g.guest_id}`}>Mở hồ sơ</Link></span></p>
                    : vietnamese && <div className="w-full sm:w-52"><Dropdown aria-label={`Lý do cư trú của ${g.full_name}`} placeholder="Chọn lý do cư trú" value={String(reason(g.id, g.reason) || "")} onChange={(v) => setReasons({ ...reasons, [g.id]: Number(v) })} options={d.reasons.map((label, i) => ({ value: String(i + 1), label: label.replace(/^\d+ - /, "") }))} /></div>}
                </li>);
            })}</ul>)}</Loaded>
          {unsure > 0 && <p role="status" className="text-sm">Còn {unsure} khách chưa chọn lý do cư trú.</p>}
        </div>
      )}
    </Popup>
  );
}

import { IconCheck, IconClock, IconPrinter } from "@tabler/icons-react";
import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Chips, Search } from "@/components/filters";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { date, dateTime, today } from "@/lib/format";
import { api } from "@/services/api";
import type { DataRequest, GuestDetail, List } from "@/types";

const kinds: Record<DataRequest["kind"], string> = { VIEW: "Xem dữ liệu của mình", CORRECT: "Sửa dữ liệu sai", WITHDRAW: "Ngừng dùng dữ liệu", DELETE: "Xóa dữ liệu" };
const advice: Partial<Record<DataRequest["kind"], string>> = {
  DELETE: "Xóa được: ảnh giấy tờ, điện thoại, email, biển số xe, ghi chú. Nên giữ: tên, số giấy tờ, ngày ở, phiếu thu và hợp đồng, vì còn cần cho công an và thuế. Hãy nói rõ với khách phần nào được giữ lại.",
};

export default function DataRequestsPage() {
  const f = useFilters();
  const status = f.get("status"), done = status === "DONE", guestId = f.get("guest");
  const query = useApi<List<DataRequest>>("/data-requests", { ...f.list, status });
  const guest = useApi<GuestDetail>(guestId ? `/guests/${guestId}` : null);
  const { can } = useAuth();
  const open = useForm();
  const act = useAction();
  const edit = can("guests:update");
  const step = (r: DataRequest, body: object) => api.post(`/data-requests/${r.id}`, { version: r.version, ...body });
  const add = (g?: GuestDetail) => open({
    title: "Ghi yêu cầu về dữ liệu", description: g ? `Yêu cầu của ${g.full_name}. Để trống cách liên hệ thì app lấy từ hồ sơ.` : "Khách đã có hồ sơ thì nên mở hồ sơ rồi bấm Yêu cầu dữ liệu ở đó, để hai bên nối với nhau.", action: "Ghi vào sổ", done: "Đã ghi yêu cầu.", initial: { kind: "", received_date: today() },
    fields: [...(g ? [] : [{ name: "person_name", label: "Tên người yêu cầu", required: true }]), { name: "contact", label: "Cách liên hệ", placeholder: "Điện thoại, email hoặc Zalo" }, { name: "kind", label: "Khách muốn", type: "select", required: true, half: true, options: Object.entries(kinds).map(([value, label]) => ({ value, label })) }, { name: "received_date", label: "Ngày nhận yêu cầu", type: "date", required: true, max: today(), half: true }, { name: "note", label: "Khách nói gì", type: "textarea" }],
    submit: (v) => api.post("/data-requests", { ...v, guest_id: g?.id }),
  });
  // Mở từ hồ sơ khách thì hiện form ngay, một lần.
  const asked = useRef("");
  useEffect(() => { if (guestId && edit && guest.data?.id === Number(guestId) && asked.current !== guestId) { asked.current = guestId; f.set({ guest: "" }); add(guest.data); } });
  const finish = (r: DataRequest) => open({ title: `Đã làm xong yêu cầu của ${r.person_name}?`, description: advice[r.kind] ?? kinds[r.kind], action: "Đã làm xong", done: "Đã ghi kết quả.", fields: [{ name: "result", label: "Đã làm gì cho khách", type: "textarea", required: true, placeholder: "Đã gửi bản thông tin qua email ngày..." }], submit: (v) => step(r, { step: "DONE", result: v.result }) });
  const extend = (r: DataRequest) => open({ title: "Gia hạn trả lời?", description: "Mỗi yêu cầu chỉ gia hạn được một lần. Hãy báo cho khách lý do và ngày trả lời mới.", action: "Gia hạn", done: "Đã gia hạn.", submit: () => step(r, { step: "EXTEND" }) });
  return (
    <Page title="Yêu cầu dữ liệu" guide="dataRequests" actions={<><Button variant="outline" asChild><a href="/print/privacy" target="_blank" rel="noreferrer"><IconPrinter />In thông báo</a></Button>{edit && <Button onClick={() => add()}>Ghi yêu cầu</Button>}</>}>
      <div className="flex flex-wrap gap-3"><Chips label="Tình trạng" value={status} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Đang chờ", icon: IconClock }, { value: "DONE", label: "Đã xong", icon: IconCheck }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên, cách liên hệ" /></div>
      <Panel flush><PagedTable query={query} filters={f} rowKey={(r) => r.id} empty={done ? "Chưa có yêu cầu nào làm xong." : "Không có yêu cầu nào đang chờ."} columns={[
        { head: "Người yêu cầu", cell: (r) => <>{r.guest_id ? <Link className="font-medium text-primary underline-offset-4 hover:underline" to={`/manage/guests/${r.guest_id}`}>{r.person_name}</Link> : <span className="font-medium">{r.person_name}</span>}{r.contact && <span className="block text-xs text-muted-foreground">{r.contact}</span>}</> },
        { head: "Khách muốn", cell: (r) => <span className="block max-w-80 whitespace-normal">{kinds[r.kind]}{r.note && <span className="block text-xs text-muted-foreground">{r.note}</span>}</span> },
        { head: "Ngày nhận", cell: (r) => date(r.received_date) },
        ...(done ? [{ head: "Đã làm gì", cell: (r: DataRequest) => <span className="block max-w-96 whitespace-pre-line">{r.result}</span> }, { head: "Xong lúc", cell: (r: DataRequest) => <>{dateTime(r.done_at)}<span className="block text-xs text-muted-foreground">{r.done_by}</span></> }] : [
          { head: "Việc kế tiếp", cell: (r: DataRequest) => <><Badge tone={r.late ? "maintenance" : "dirty"}>{r.acked ? "Làm xong" : "Báo đã nhận"} {r.late ? `đã trễ, hạn ${date(r.step_due)}` : `chậm nhất ${date(r.step_due)}`}</Badge><span className="mt-1 block text-xs text-muted-foreground">Hạn cuối {date(r.final_due)}{r.extended && ", đã gia hạn"}</span></> },
          { head: "", right: true, cell: (r: DataRequest) => edit && <span className="flex justify-end gap-2">{!r.acked && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate(() => step(r, { step: "ACK" }))}>Đã báo nhận</Button>}{!r.extended && r.final_due >= today() && <Button size="sm" variant="outline" onClick={() => extend(r)}>Gia hạn</Button>}<Button size="sm" variant="outline" onClick={() => finish(r)}>Làm xong</Button></span> }]),
      ]} /></Panel>
    </Page>
  );
}

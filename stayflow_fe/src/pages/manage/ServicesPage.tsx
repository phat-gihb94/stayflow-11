import { IconCalendarMonth, IconHandClick } from "@tabler/icons-react";
import { Link } from "react-router-dom";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Chips, Search } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useServiceForm } from "@/features/service-form";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { money } from "@/lib/format";
import { LookupIcon } from "@/lib/icons";
import type { ExtraService, List, Room } from "@/types";

export default function ServicesPage() {
  const f = useFilters();
  const query = useApi<List<ExtraService>>("/services", { ...f.list, status: f.get("status") });
  const { can } = useAuth();
  const edit = can("inventory:manage");
  const save = useServiceForm();
  const numbers = new Map((useApi<Room[]>("/rooms").data ?? []).map((r) => [r.id, r.room_number]));
  const table = <PagedTable query={query} filters={f} rowKey={(s) => s.id} empty="Chưa có dịch vụ nào. Thêm Internet, gửi xe, giặt ủi, đưa đón sân bay để khỏi gõ lại cho từng khách." columns={[
    { head: "Dịch vụ", cell: (s) => <span className="flex items-center gap-3"><LookupIcon name={s.icon} className="size-5 shrink-0 text-primary" /><span className="font-medium">{s.name_vi}{s.name_en && <span className="block text-xs font-normal text-muted-foreground">{s.name_en}</span>}</span></span> }, { head: "Giá", right: true, cell: (s) => (s.price ? `${money(s.price)} / ${s.unit}` : <span className="text-[var(--st-dirty)]">Chưa có giá</span>) },
    { head: "Cách tính", cell: (s) => (s.billing === "MONTHLY" ? <Badge tone="violet"><IconCalendarMonth className="size-3.5" />Hằng tháng</Badge> : <Badge tone="teal"><IconHandClick className="size-3.5" />Theo lần dùng</Badge>) },
    { head: "Áp dụng", cell: (s) => (s.room_ids.length ? s.room_ids.map((i) => numbers.get(i)).filter(Boolean).join(", ") : "Mọi phòng") }, { head: "Bên cung cấp", cell: (s) => s.provider || "Tự làm" },
    { head: "Trạng thái", cell: (s) => <span className="flex flex-wrap gap-1.5">{!s.is_active ? <Badge>Đang tắt</Badge> : <Badge tone="ready">Đang dùng</Badge>}{s.is_active && s.auto_add && <Badge tone="occupied">Tự điền</Badge>}{s.is_active && s.is_public && <Badge tone="occupied">Khách thấy</Badge>}</span> },
    ...(edit ? [{ head: "", right: true, cell: (s: ExtraService) => <Button size="sm" variant="outline" onClick={() => void save(s)}>{s.price ? "Sửa" : "Nhập giá"}</Button> }] : []),
  ]} />;
  return (
    <Page title="Dịch vụ" guide="services" actions={edit && <Button onClick={() => void save()}>Thêm dịch vụ</Button>}>
      <div className="flex flex-wrap gap-3"><Chips label="Cách tính tiền" value={f.get("status")} onChange={(v) => f.set({ status: v })} options={[{ value: "", label: "Tất cả" }, { value: "MONTHLY", label: "Hằng tháng", icon: IconCalendarMonth }, { value: "USE", label: "Theo lần dùng", icon: IconHandClick }]} /><Search value={f.get("search")} onChange={f.search} placeholder="Tên dịch vụ, bên cung cấp" /></div>
      <Panel flush>{table}</Panel>
      <p className="text-sm text-muted-foreground">Nước uống, mì ly và hàng có tồn kho nằm ở <Link to="/manage/inventory" className="text-primary underline underline-offset-4">Kho</Link>. {can("settings:manage") && <>Điện nước nhập giá ở <Link to="/manage/settings" className="text-primary underline underline-offset-4">Cấu hình</Link>.</>}</p>
    </Page>
  );
}

import { useNavigate } from "react-router-dom";
import { Search } from "@/components/filters";
import { Page, PagedTable, Panel } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { ExportButton } from "@/features/export-button";
import { guestBody, guestFields, newGuest } from "@/features/guest-form";
import { uploadIdPhotos } from "@/features/id-photos";
import { useApi } from "@/features/useApi";
import { country, date } from "@/lib/format";
import { idType } from "@/lib/labels";
import { useFilters } from "@/hooks/useFilters";
import { api } from "@/services/api";
import type { Guest, List } from "@/types";

export default function GuestsPage() {
  const f = useFilters();
  const { get, search } = f;
  const query = useApi<List<Guest>>("/guests", { ...f.list });
  const { can } = useAuth();
  const open = useForm();
  const navigate = useNavigate();
  const secret = can("guests:sensitive");
  return (
    <Page title="Khách lưu trú" guide="guests" actions={<>{secret && can("guests:declare") && <ExportButton url="/guests/export" params={{ search: get("search") }} />}{can("guests:update") && <Button onClick={() => open({ title: "Thêm khách", fields: guestFields, initial: newGuest, done: "Đã thêm khách.", submit: async (v) => { const id = await api.post<number>("/guests", guestBody(v)); await uploadIdPhotos(id, v); return id; }, onDone: (id) => navigate(`/manage/guests/${id}`) })}>Thêm khách</Button>}</>}>
      <Search value={get("search")} onChange={search} placeholder={secret ? "Tên, SĐT hoặc số giấy tờ" : "Tên khách"} />
      <Panel flush><PagedTable query={query} filters={f} rowKey={(g) => g.id} onRow={(g) => navigate(`/manage/guests/${g.id}`)} empty={get("search") ? "Không tìm thấy khách nào." : "Chưa có khách nào."} columns={[
        { head: "Họ và tên", cell: (g) => <span className="font-medium">{g.full_name}</span> }, { head: "Quốc tịch", cell: (g) => country(g.nationality) }, { head: "Giấy tờ", cell: (g) => idType[g.id_type] },
        ...(secret ? [{ head: "Số giấy tờ", cell: (g: Guest) => g.private?.id_number || <span className="text-[var(--st-dirty)]">Chưa có</span> }, { head: "Ngày sinh", cell: (g: Guest) => date(g.private?.date_of_birth) }, { head: "Điện thoại", cell: (g: Guest) => g.private?.phone || "–" }] : []),
        { head: "Số lần ở", right: true, cell: (g) => g.stay_count },
      ]} /></Panel>
    </Page>
  );
}

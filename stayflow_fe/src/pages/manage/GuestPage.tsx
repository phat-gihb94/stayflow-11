import { useNavigate, useParams } from "react-router-dom";
import { Files } from "@/components/files";
import { DataTable, Facts, Loaded, Page, Panel, Status } from "@/components/page";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { guestBody, guestFields, guestValues } from "@/features/guest-form";
import { sideNames } from "@/features/id-photos";
import { useApi } from "@/features/useApi";
import { country, date } from "@/lib/format";
import { bookingStatus, gender, idType } from "@/lib/labels";
import { api } from "@/services/api";
import type { GuestDetail } from "@/types";

export default function GuestPage() {
  const { id } = useParams();
  const query = useApi<GuestDetail>(`/guests/${id}`);
  const { can } = useAuth();
  const open = useForm();
  const navigate = useNavigate();
  const g = query.data;
  const edit = g && can("guests:update") && can("guests:sensitive");
  return (
    <Page title={g?.full_name ?? "Khách"} guide="guests" actions={edit && <><Button variant="outline" onClick={() => navigate(`/manage/data-requests?guest=${g.id}`)}>Yêu cầu dữ liệu</Button><Button onClick={() => open({ title: "Sửa hồ sơ khách", fields: guestFields.filter((f) => f.name !== "scan"), initial: guestValues(g), done: "Đã lưu hồ sơ.", submit: (v) => api.put(`/guests/${g.id}`, guestBody(v)) })}>Sửa hồ sơ</Button></>}>
      <Loaded query={query}>{(d) => (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Panel title="Thông tin">
            <Facts items={[["Quốc tịch", country(d.nationality)], ["Giới tính", gender[d.gender]], ["Loại giấy tờ", idType[d.id_type]], ...(d.private ? ([["Số giấy tờ", d.private.id_number], ["Ngày cấp giấy tờ", date(d.private.id_issued_on)], ["Nơi cấp giấy tờ", d.private.id_issued_by], ["Giấy tờ hết hạn", date(d.private.id_expiry)], ["Ngày sinh", date(d.private.date_of_birth)], ["Điện thoại", d.private.phone], ["Email", d.private.email], ["Địa chỉ thường trú", d.private.permanent_address], ["Biển số xe", d.private.license_plate], ...(d.nationality !== "VN" ? [["Thị thực, thẻ tạm trú", d.private.residence_permit_type], ["Được tạm trú tới", date(d.private.residence_permit_expiry)], ["Số thị thực hoặc thẻ", d.private.visa_number], ["Ngày cấp thị thực", date(d.private.visa_issued_on)], ["Cơ quan cấp thị thực", d.private.visa_issued_by], ["Nhập cảnh ngày", date(d.private.entry_date)], ["Cửa khẩu", d.private.entry_gate]] : []), ["Ghi chú", d.private.notes]] as [string, string][]) : [])]} />
            {!d.private && <p className="mt-4 text-sm text-muted-foreground">Bạn không có quyền xem số giấy tờ, ngày sinh và số điện thoại.</p>}
          </Panel>
          {can("guests:sensitive") && <Panel title="Ảnh giấy tờ"><Files url={`/guests/${d.id}/files`} files={d.files} kinds={["ID_FRONT", "ID_BACK"]} labels={sideNames(d.id_type)} /></Panel>}
          <Panel title="Lịch sử lưu trú" flush className="lg:col-span-2"><DataTable rows={d.stays} rowKey={(s) => s.id} onRow={(s) => navigate(`/manage/bookings/${s.id}`)} empty="Khách này chưa ở lần nào." columns={[{ head: "Mã", cell: (s) => <span className="font-medium">{s.code}</span> }, { head: "Phòng", cell: (s) => s.room_number }, { head: "Từ", cell: (s) => date(s.check_in) }, { head: "Đến", cell: (s) => date(s.check_out) }, { head: "Trạng thái", cell: (s) => <Status value={s.status} map={bookingStatus} /> }]} /></Panel>
        </div>
      )}</Loaded>
    </Page>
  );
}

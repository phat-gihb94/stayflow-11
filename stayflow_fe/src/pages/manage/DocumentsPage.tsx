import { IconExternalLink, IconFileSpreadsheet, IconFileTypeDocx, IconPrinter } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Page, Panel } from "@/components/page";
import { RangeFilter, presets, type Days } from "@/components/range";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { PORTAL } from "@/features/declare-popup";
import { useAction } from "@/features/useApi";
import { api } from "@/services/api";

interface Doc { name: string; text: string; url: string; params?: Record<string, string>; needs: string[]; print?: string; word?: boolean }
const groups: { title: string; text: string; basis?: string; docs: Doc[]; link?: { to: string; label: string } }[] = [
  { title: "Khi cơ quan thuế hỏi", text: "Các sổ thu chi của tòa nhà. Hai sổ doanh thu chỉ dùng một, tùy cách bạn nộp thuế; chưa chắc thì hỏi cơ quan thuế. Tờ khai năm lập ở màn Tờ khai thuế, cùng số liệu với hai sổ này.", basis: "Mẫu sổ theo Thông tư 152/2025/TT-BTC, áp dụng từ 01/01/2026.", link: { to: "/manage/settings?tab=system", label: "Tên hộ kinh doanh, mã số thuế, tỷ lệ thuế" }, docs: [
    { name: "Sổ doanh thu S1a-HKD", text: "Dành cho hộ không phải nộp thuế GTGT và TNCN.", url: "/tax-book/export", params: { form: "S1A" }, needs: ["reports:view"] },
    { name: "Sổ doanh thu S2a-HKD", text: "Dành cho hộ nộp thuế theo tỷ lệ trên doanh thu. Tách lưu trú, cho thuê theo tháng và bán hàng.", url: "/tax-book/export", params: { form: "S2A" }, needs: ["reports:view"] },
    { name: "Danh sách hóa đơn", text: "Từng hóa đơn và từng khoản, có cột thuế. Lọc theo ngày lập.", url: "/invoices/export", needs: ["invoices:view"] },
    { name: "Sổ chi phí", text: "Mọi khoản chi, kèm bảng cộng theo loại.", url: "/expenses/export", needs: ["expenses:view"] },
    { name: "Xuất nhập tồn kho", text: "Đầu kỳ, nhập, bán, dùng, cuối kỳ và từng lần nhập xuất.", url: "/inventory/export", needs: ["inventory:view"] },
  ] },
  { title: "Khi công an hỏi những ai đã ở đây", text: "Danh sách khách đã ở trong khoảng ngày bạn chọn: tên, giấy tờ, phòng, ngày đến, ngày đi, đã khai báo lưu trú chưa. Bạn không cần điền gì thêm, app lấy từ các đặt phòng.", basis: "Mẫu của Bộ Công an: khách Việt Nam mẫu CT14 (Thông tư 116/2026/TT-BCA), khách nước ngoài mẫu NA17 (Thông tư 70/2026/TT-BCA).", docs: [
    { name: "Sổ khách lưu trú", text: "Khách Việt Nam một trang, khách nước ngoài một trang. File có số giấy tờ của khách, nên chỉ đưa cho người có thẩm quyền; mỗi lần tải đều ghi vào nhật ký.", url: "/declarations/register", needs: ["guests:declare", "guests:sensitive"], print: "/print/register?" },
    { name: "Phiếu NA17, khách nước ngoài", text: "Đúng mẫu Phiếu khai báo tạm trú cho người nước ngoài, điền sẵn mọi khách nước ngoài đến trong khoảng ngày. Ký rồi nộp khi công an cần bản giấy.", url: "/declarations/form/word", params: { form: "NA17" }, needs: ["guests:declare", "guests:sensitive"], print: "/print/official-form?form=NA17&", word: true },
    { name: "Phiếu CT14, khách Việt Nam", text: "Đúng mẫu Phiếu thông báo lưu trú, điền sẵn mọi khách Việt Nam đến trong khoảng ngày.", url: "/declarations/form/word", params: { form: "CT14" }, needs: ["guests:declare", "guests:sensitive"], print: "/print/official-form?form=CT14&", word: true },
  ] },
  { title: "Khi Sở Du lịch hoặc cơ quan thống kê hỏi số liệu", text: "Chỉ có số lượng, không có thông tin của từng khách.", docs: [
    { name: "Thống kê khách và công suất", text: "Lượt khách, ngày khách theo quốc tịch, công suất phòng, doanh thu. Xem trang Theo quốc tịch trong file.", url: "/analytics/export", needs: ["reports:view"] },
  ] },
];

export default function DocumentsPage() {
  const { can } = useAuth();
  const download = useAction();
  const [days, setDays] = useState<Days>(() => { const p = presets().find((x) => x.value === "quarter")!; return { from: p.from, to: p.to }; });
  return (
    <Page form title="Hồ sơ cho cơ quan" guide="documents">
      <RangeFilter value={days} onChange={setDays} />
      {groups.map((g) => ({ ...g, docs: g.docs.filter((d) => d.needs.every(can)) })).filter((g) => g.docs.length).map((g) => (
        <Panel key={g.title} title={g.title} flush>
          <p className="max-w-[75ch] px-4 pb-4 text-sm text-muted-foreground md:px-5">{g.text}{g.link && can("settings:manage") && <> <Link className="font-medium text-foreground underline underline-offset-4" to={g.link.to}>{g.link.label}</Link></>}{g.basis && <span className="mt-1 block text-xs">{g.basis}</span>}</p>
          <ul className="divide-y border-t">{g.docs.map((d) => (
            <li key={d.name} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 md:px-5"><div className="min-w-60 flex-1"><p className="font-medium">{d.name}</p><p className="mt-0.5 max-w-[65ch] text-sm text-muted-foreground">{d.text}</p></div>
              <div className="flex gap-2">{d.print && <Button variant="outline" asChild><a href={`${d.print}from=${days.from}&to=${days.to}`} target="_blank" rel="noreferrer"><IconPrinter />{d.word ? "Mở phiếu" : "In"}</a></Button>}<Button variant="outline" aria-label={`Tải ${d.name}`} disabled={download.isPending} onClick={() => download.mutate(() => api.download(d.url, { ...d.params, ...days }))}>{d.word ? <IconFileTypeDocx /> : <IconFileSpreadsheet />}{d.word ? "Tải Word" : "Tải Excel"}</Button></div></li>))}</ul>
        </Panel>))}
      <p className="text-sm text-muted-foreground">Khai báo lưu trú hằng ngày vẫn làm trên <a className="font-medium text-foreground underline underline-offset-4" href={PORTAL} target="_blank" rel="noreferrer">cổng của Bộ Công an<IconExternalLink className="ml-0.5 inline size-3.5" /></a>. File ở đây để lưu và để đưa khi được kiểm tra.</p>
    </Page>
  );
}

import { IconArrowsExchange, IconFileCode } from "@tabler/icons-react";
import type { ComponentProps, ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loaded } from "@/components/page";
import { useAction, useApi } from "@/features/useApi";
import { date, money, num } from "@/lib/format";
import { taxKind, taxPeriod } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { PrintPage, toolButton } from "@/print/kit";
import { api } from "@/services/api";
import type { TaxForm } from "@/types";

/** Xem trước và in tờ khai. Mẫu có 16 cột nên in ngang khổ A4. */
export default function TaxFormPrint() {
  const [q] = useSearchParams();
  const params = { year: q.get("year") ?? "", period: q.get("period") ?? "", kind: q.get("kind") ?? undefined };
  const query = useApi<TaxForm>("/tax-form", params);
  const xml = useAction();
  const f = query.data;
  const other = f?.kind === "MERGED" ? "SPLIT" : "MERGED";
  const notes = f && [f.blocked, !f.blocked && f.absent.length > 0 && `Còn thiếu ${f.absent.join(", ")}.`, !f.ended && `Kỳ này chưa kết thúc, số liệu mới tính tới ngày ${date(f.today)}.`,
    f.outside > 0 && `Tờ này không gồm ${money(f.outside)} tiền cho thuê theo tháng, phải khai riêng ở mẫu 01/BĐS.`].filter((x): x is string => Boolean(x));
  return (
    <PrintPage title={`Tờ khai 01-TKN-CNKD ${f?.label ?? ""}, ${f ? taxKind[f.kind].toLowerCase() : ""}`} size="A4 landscape" margin="10mm" back={`/manage/tax-form?year=${params.year}&period=${params.period}`} note={notes && notes.length > 0 && <ul className="space-y-1">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      tools={f && <><Link className={toolButton} replace to={`?year=${f.year}&period=${f.period}&kind=${other}`}><IconArrowsExchange className="size-4.5" />{taxKind[other]}</Link>{!f.xml_blocked && <button className={toolButton} disabled={xml.isPending} onClick={() => xml.mutate(() => api.download("/tax-form/xml", params))}><IconFileCode className="size-4.5" />Tải XML</button>}</>}>
      <Loaded query={query}>{(d) => d.blocked ? <p className="py-10 text-center">Không lập được tờ khai này. {d.blocked}</p> : <TaxPaper d={d} />}</Loaded>
    </PrintPage>
  );
}

/** Mẫu 01/TKN-CNKD kèm Thông tư 89/2026/TT-BTC. Câu chữ và số chỉ tiêu chép theo mẫu, không tự rút gọn. */


const td = "border border-black px-1 py-0.5 align-middle";
const Row = ({ children }: { children: ReactNode }) => <tr className="break-inside-avoid">{children}</tr>;
const T = ({ children, className, ...p }: ComponentProps<"td">) => (
  <td className={cn(td, className)} {...p}>
    {children}
  </td>
);
const H = ({ children, className, ...p }: ComponentProps<"th">) => (
  <th className={cn(td, "font-bold", className)} {...p}>
    {children}
  </th>
);
const Title = ({ children }: { children: ReactNode }) => (
  <>
    <h2 className="mt-4 text-[1.1em] font-bold break-after-avoid">{children}</h2>
    <p className="text-right italic break-after-avoid">Đơn vị tiền: Đồng Việt Nam</p>
  </>
);
const Table = ({ children, className }: { children: ReactNode; className?: string }) => <table className={cn("w-full border-collapse", className)}>{children}</table>;
const Dots = ({ label, value }: { label: ReactNode; value?: string }) => (
  <p className="flex gap-1">
    <span className="shrink-0">{label}</span>
    <span className="min-w-0 flex-1 border-b border-dotted border-black">{value}</span>
  </p>
);
const Box = ({ on }: { on: boolean }) => <span className="inline-flex size-[1.2em] shrink-0 items-center justify-center border border-black leading-none">{on ? "x" : ""}</span>;
const Numbers = ({ cells }: { cells: number[] }) => cells.map((v, i) => <T key={i} className="text-right whitespace-nowrap tabular-nums">{num(v)}</T>);
const Blank = ({ n }: { n: number }) => Array.from({ length: n }, (_, i) => <T key={i} />);
const Wide = ({ stt, label, code, value }: { stt: number; label: string; code: string; value: number }) => (
  <Row>
    <T className="text-center">{stt}</T>
    <T>{label}</T>
    <T className="text-center font-bold">{code}</T>
    <T colSpan={16} className="text-center tabular-nums">
      {num(value)}
    </T>
  </Row>
);

const KINDS = [
  "Hộ kinh doanh, cá nhân kinh doanh có doanh thu năm từ 01 tỷ đồng trở xuống",
  "Hộ kinh doanh, cá nhân kinh doanh mới ra kinh doanh có doanh thu năm từ 01 tỷ đồng trở xuống",
  "Hộ kinh doanh, cá nhân kinh doanh nộp thuế TNCN theo phương pháp thuế suất nhân với doanh thu tính thuế đề nghị hoàn thuế",
  "Cá nhân hợp tác kinh doanh với tổ chức; cá nhân làm đại lý bán đúng giá đối với hoạt động bảo hiểm, xổ số, bán hàng đa cấp; cá nhân thực hiện hoạt động môi giới thuộc trường hợp phải nộp thuế mà chưa được tổ chức khấu trừ thuế, khai thuế thay, nộp thuế thay trong năm",
  "Cho phép điều chỉnh, bổ sung các tờ khai Mẫu số 01/CNKD đã kê khai theo Thông tư số 40/2021/TT-BTC, Thông tư số 18/2026/TT-BTC; tờ khai Mẫu số 02/CNKD-TMĐT đã kê khai theo Nghị định số 117/2025/NĐ-CP",
  "Giảm thuế do thiên tai, dịch bệnh, hỏa hoạn, tai nạn và bệnh hiểm nghèo",
];
const PERIOD_CODE: Record<TaxForm["period"], string> = { Y: "[01a] Năm", H1: `[01b] ${taxPeriod.H1}`, H2: `[01c] ${taxPeriod.H2}` };
/** Chỗ trống để điền tay số và ngày văn bản. */
const SIGNED = `${"\u00a0".repeat(60)}Số${"\u00a0".repeat(30)}ngày${"\u00a0".repeat(8)}tháng${"\u00a0".repeat(8)}năm`;
const GROUP: Record<string, string> = { "01": "(1)", "02": "(2)" };

function TaxPaper({ d }: { d: TaxForm }) {
  const a = d.section;
  return (
    <div className="scroller">
      <article className="min-w-[950px] text-[13px] leading-snug text-black print:min-w-0 print:text-[9.5pt]" style={{ fontFamily: '"Times New Roman", "Liberation Serif", Tinos, serif' }}>
        <div className="ml-auto w-72 border-2 border-black p-1.5 text-center">
          <p>
            Mẫu số: <strong>01/TKN-CNKD</strong>
          </p>
          <p className="text-[0.9em] italic">(Kèm theo Thông tư số 89/2026/TT-BTC ngày 30 tháng 6 năm 2026 của Bộ trưởng Bộ Tài chính)</p>
        </div>
        <div className="mt-2 text-center">
          <p className="text-[1.1em] font-bold">CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
          <p className="mx-auto w-fit border-b border-black px-2 text-[1.1em] font-bold">Độc lập - Tự do - Hạnh phúc</p>
          <h1 className="mt-3 text-[1.25em] font-bold">THÔNG BÁO DOANH THU/TỜ KHAI THUẾ NĂM</h1>
          <p className="italic">
            (Áp dụng đối với hộ kinh doanh, cá nhân kinh doanh có doanh thu năm từ 01 tỷ đồng trở xuống; hộ kinh doanh, cá nhân kinh doanh nộp thuế TNCN theo phương pháp thuế suất nhân với doanh thu tính thuế đề nghị hoàn thuế; cá nhân hợp tác kinh doanh với tổ chức; cá nhân làm đại lý bán đúng giá đối với hoạt động bảo hiểm, xổ số, bán hàng đa cấp; cá nhân thực hiện hoạt động môi giới thuộc trường hợp phải nộp thuế mà chưa được tổ chức khấu trừ thuế, khai thuế thay, nộp thuế thay trong năm)
          </p>
        </div>
        <ul className="mt-2 space-y-1">
          {KINDS.map((k, i) => (
            <li key={k} className="flex items-center gap-2">
              <Box on={i === (d.period === "Y" ? 0 : 1)} />
              {k}
            </li>
          ))}
        </ul>
        <div className="mx-auto my-3 w-fit space-y-1">
          <p>
            <strong>[01]</strong> Kỳ tính thuế: <span className="ml-8">{PERIOD_CODE[d.period]} {d.year}</span>
          </p>
          <p className="flex items-center gap-1">
            <strong>[02]</strong> Lần đầu: <Box on={d.input.amend === 0} /> <strong className="ml-10">[03]</strong> Bổ sung lần thứ: {d.input.amend || "...."} <Box on={d.input.amend > 0} />
          </p>
        </div>
        <div className="space-y-0.5">
          <Dots label={<strong>[04] Người nộp thuế:</strong>} value={d.shown.name} />
          <Dots label={<><strong>[05]</strong> Mã số thuế:</>} value={d.shown.tax_code} />
          <Dots label={<strong>[06] Tổ chức/cá nhân kê khai, nộp thuế thay theo ủy quyền (nếu có):</strong>} />
          <Dots label={<><strong>[06.1]</strong> Mã số thuế:</>} />
          <Dots label={<><strong>[06.2]</strong> Văn bản uỷ quyền (nếu có):</>} value={SIGNED} />
          <Dots label={<strong>[07] Tên tổ chức, cá nhân cung cấp dịch vụ làm thủ tục về thuế (nếu có):</strong>} />
          <Dots label={<><strong>[07.1]</strong> Mã số thuế:</>} />
          <Dots label={<><strong>[07.2]</strong> Hợp đồng dịch vụ làm thủ tục về thuế:</>} value={SIGNED} />
        </div>

        <div className="print:break-before-page" />
        <Title>A. XÁC ĐỊNH NGHĨA VỤ THUẾ GTGT, TNCN</Title>
        <Table className="text-[0.8em]">
          <thead style={{ display: "table-row-group" }}>
            <Row>
              <H rowSpan={2}>STT</H>
              <H rowSpan={2} className="w-40">Chỉ tiêu</H>
              <H rowSpan={2}>Mã chỉ tiêu</H>
              <H rowSpan={2} className="w-22">Nhóm ngành nghề (chỉ áp dụng với mục 1, 2, 5)</H>
              <H colSpan={4}>Thuế GTGT</H>
              <H colSpan={3}>Thuế TNCN</H>
              <H colSpan={2}>Số tiền người nộp thuế trực tiếp nộp vào NSNN</H>
              <H colSpan={2}>Số tiền do tổ chức khấu trừ, nộp thay</H>
              <H colSpan={2}>Số thuế phải nộp thêm</H>
              <H colSpan={2}>Số thuế nộp thừa</H>
            </Row>
            <Row>
              {["Tổng doanh thu", "Trong đó: doanh thu không chịu thuế GTGT", "Trong đó: doanh thu chịu thuế suất 0%", "Số thuế phải nộp", "Doanh thu chịu thuế", "Doanh thu được trừ để xác định doanh thu tính thuế", "Số thuế phải nộp", "GTGT", "TNCN", "GTGT", "TNCN", "GTGT", "TNCN", "GTGT", "TNCN"].map((h, i) => (
                <H key={i}>{h}</H>
              ))}
            </Row>
            <Row>
              {["", "", "", ...Array.from({ length: 16 }, (_, i) => `(${i + 1})`)].map((h, i) => (
                <T key={i} className="text-center italic">{h}</T>
              ))}
            </Row>
          </thead>
          <tbody>
            <Row>
              <H>I</H>
              <T colSpan={18} className="font-bold">Hoạt động sản xuất, kinh doanh hàng hóa, cung cấp dịch vụ (trừ hoạt động cho thuê bất động sản)</T>
            </Row>
            <Row>
              <H>1</H>
              <T className="font-bold">Hoạt động sản xuất, kinh doanh hàng hóa, cung cấp dịch vụ có địa điểm kinh doanh cố định</T>
              <H>[08]</H>
              <T />
              <Numbers cells={a.c08} />
            </Row>
            {a.fixed.map((l) => (
              <Row key={l.code}>
                <T />
                <T />
                <H>{l.code}</H>
                <T>
                  {GROUP[l.group]} {l.name}
                </T>
                <Numbers cells={l.cells} />
              </Row>
            ))}
            <Row>
              <H>2</H>
              <T className="font-bold">Hoạt động kinh doanh trên nền tảng thương mại điện tử, nền tảng số khác</T>
              <H>[09]</H>
              <T />
              <Numbers cells={a.c09} />
            </Row>
            {a.c09[0] > 0 && (
              <Row>
                <T />
                <T />
                <H>[09.2]</H>
                <T>(2) Dịch vụ, xây dựng không bao thầu nguyên vật liệu</T>
                <Numbers cells={a.c09} />
              </Row>
            )}
            {[
              [3, "Hoạt động đại lý xổ số, bảo hiểm, bán hàng đa cấp", "[10]"],
              [4, "Hoạt động môi giới", "[11]"],
              [5, "Hoạt động cá nhân hợp tác kinh doanh với tổ chức", "[12]"],
            ].map(([n, label, code]) => (
              <Row key={code}>
                <T className="text-center">{n}</T>
                <T>{label}</T>
                <H>{code}</H>
                <Blank n={16} />
              </Row>
            ))}
            <Row>
              <H>6</H>
              <T className="font-bold">Tổng cộng</T>
              <H>[13]</H>
              <T />
              <Numbers cells={a.c13} />
            </Row>
            <Wide stt={7} code="[14]" value={0} label="Số thuế TNCN từ hoạt động sản xuất, kinh doanh (trừ hoạt động cho thuê bất động sản) được giảm do thiên tai, dịch bệnh, hỏa hoạn, tai nạn và bệnh hiểm nghèo theo Quyết định giảm thuế của cơ quan thuế" />
            <Wide stt={8} code="[15]" value={0} label="Số thuế TNCN còn phải nộp" />
            <Wide stt={9} code="[16]" value={0} label="Số thuế TNCN được miễn từ 50.000 đồng trở xuống" />
            <Wide stt={10} code="[17]" value={0} label="Số thuế TNCN còn phải nộp sau miễn số thuế từ 50.000 đồng trở xuống" />
            <Wide stt={11} code="[18]" value={a.c18} label="Số thuế TNCN nộp thừa" />
            <Row>
              <H>II</H>
              <T className="font-bold">Hoạt động cho thuê bất động sản</T>
              <H>[19]</H>
              <T />
              <Numbers cells={a.c19} />
            </Row>
            <Wide stt={1} code="[20]" value={0} label="Số thuế TNCN từ hoạt động cho thuê bất động sản được giảm do thiên tai, dịch bệnh, hỏa hoạn, tai nạn và bệnh hiểm nghèo theo Quyết định giảm thuế của cơ quan thuế" />
            <Wide stt={2} code="[21]" value={0} label="Số thuế TNCN nộp thừa" />
          </tbody>
        </Table>

        <Title>B. KÊ KHAI THUẾ TIÊU THỤ ĐẶC BIỆT</Title>
        <Table>
          <tbody>
            <Row>
              {["STT", "Hàng hóa, dịch vụ chịu thuế TTĐB", "Mã chỉ tiêu", "Đơn vị tính", "Doanh thu tính thuế TTĐB", "Thuế suất", "Số thuế phải nộp"].map((h) => (
                <H key={h}>{h}</H>
              ))}
            </Row>
            <Row>
              {["(1)", "(2)", "(3)", "(4)", "(5)", "(6)", "(7)=(5)*(6)"].map((h) => (
                <T key={h} className="text-center italic">{h}</T>
              ))}
            </Row>
            <Row>
              <H>I</H>
              <T colSpan={6} className="font-bold">Trụ sở kinh doanh:</T>
            </Row>
            <Row>
              <H>II</H>
              <T colSpan={6} className="font-bold">
                Mã địa điểm kinh doanh 1:
                <br />
                Tên địa điểm kinh doanh 1:
              </T>
            </Row>
            <Row>
              <H>III</H>
              <T className="font-bold">Tổng cộng:</T>
              <H>[23]</H>
              <T />
              <T className="text-right">0</T>
              <T />
              <T className="text-right">0</T>
            </Row>
            <Row>
              <H>IV</H>
              <T className="font-bold">Số thuế được miễn từ 50.000 đồng trở xuống</T>
              <H>[24]</H>
              <H colSpan={4}>0</H>
            </Row>
            <Row>
              <H>V</H>
              <T className="font-bold">Số thuế còn phải nộp</T>
              <H>[25]</H>
              <H colSpan={4}>0</H>
            </Row>
          </tbody>
        </Table>

        <Title>C. KÊ KHAI THUẾ TÀI NGUYÊN, BẢO VỆ MÔI TRƯỜNG, PHÍ BẢO VỆ MÔI TRƯỜNG</Title>
        <Table>
          <tbody>
            <Row>
              {["STT", "Tài nguyên, hàng hóa, sản phẩm", "Trụ sở kinh doanh/Mã địa điểm kinh doanh", "Tên địa điểm kinh doanh", "Mã chỉ tiêu", "Đơn vị tính", "Sản lượng/ Số lượng", "Giá tính thuế tài nguyên/ mức thuế hoặc phí BVMT", "Thuế suất/Hệ số K tính phí BVMT", "Số thuế/phí phải nộp"].map((h) => (
                <H key={h}>{h}</H>
              ))}
            </Row>
            <Row>
              {Array.from({ length: 10 }, (_, i) => (
                <T key={i} className="text-center italic">({i + 1})</T>
              ))}
            </Row>
            {[
              ["I", "Khai thuế tài nguyên", "Số thuế được miễn từ 50.000 đồng trở xuống [28]=[27]<=50.000", "Số thuế còn phải nộp [29]=[27]-[28]"],
              ["II", "Khai thuế bảo vệ môi trường", "Số thuế được miễn từ 50.000 đồng trở xuống [31]=[32]<=50.000", "Số thuế còn phải nộp [33]=[31]-[32]"],
              ["III", "Khai phí bảo vệ môi trường đối với khai thác khoáng sản", "Số phí được miễn từ 50.000 đồng trở xuống [36]=[35]<=50.000", "Số phí còn phải nộp [37]=[35]-[36]"],
            ].flatMap(([n, title, free, rest]) => [
              <Row key={n}>
                <H>{n}</H>
                <T colSpan={9} className="font-bold">{title}</T>
              </Row>,
              ...["Tổng cộng", free, rest].map((label) => (
                <Row key={label + n}>
                  <T />
                  <T colSpan={8} className="font-bold">{label}</T>
                  <T className="text-right font-bold">0</T>
                </Row>
              )),
            ])}
          </tbody>
        </Table>

        <Title>D. HỖ TRỢ THÔNG TIN NỘP THUẾ</Title>
        <Table>
          <tbody>
            <Row>
              {["STT", "Mã địa điểm kinh doanh", "Nội dung các khoản nộp NSNN", "Số tiền", "Chương", "Tiểu mục", "Địa bàn hành chính", "Cơ quan thu", "Cơ quan thuế", "Hạn nộp thuế"].map((h) => (
                <H key={h}>{h}</H>
              ))}
            </Row>
            <Row>
              {Array.from({ length: 10 }, (_, i) => (
                <H key={i}>[{38 + i}]</H>
              ))}
            </Row>
            <Row>
              <Blank n={2} />
              <T className="font-bold">Tổng cộng</T>
              <T className="text-right font-bold">0</T>
              <Blank n={6} />
            </Row>
          </tbody>
        </Table>

        <h2 className="mt-4 text-[1.1em] font-bold break-after-avoid">E. ĐỀ NGHỊ XỬ LÝ KHOẢN NỘP THỪA</h2>
        <div className="mt-1 space-y-0.5">
          {[
            ["[49]", "Đề nghị hoàn trả:"],
            ["[49.1]", "Số thuế GTGT:"],
            ["[49.2]", "Số thuế TNCN từ hoạt động sản xuất kinh doanh (trừ hoạt động cho thuê nhà):"],
            ["[49.3]", "Số thuế TNCN từ hoạt động cho thuê nhà:"],
            ["[49.4]", "Tổng cộng:"],
            ["[50]", "Số bù trừ cho các phát sinh của kỳ sau:"],
            ["[50.1]", "Số thuế GTGT:"],
            ["[50.2]", "Số thuế TNCN từ hoạt động sản xuất kinh doanh (trừ hoạt động cho thuê nhà):"],
            ["[50.3]", "Số thuế TNCN từ hoạt động cho thuê nhà:"],
            ["[50.4]", "Tổng cộng:"],
            ["[51]", "Thông tin hoàn trả:"],
            ["[51.1]", "Tên chủ tài khoản:"],
            ["[51.2]", "Tài khoản số:"],
            ["[51.3]", "Tại Ngân hàng/KBNN:"],
          ].map(([code, label]) => (
            <Dots key={code} label={<><strong>{code}</strong> {label}</>} />
          ))}
        </div>
        <p className="mt-3 break-after-avoid">Thông tin người nộp thuế đề nghị bù trừ khoản nộp thừa với khoản nợ, khoản thu phát sinh hoặc đề nghị hoàn kiêm bù trừ thu ngân sách nhà nước:</p>
        <Table className="mt-1 text-[0.85em]">
          <tbody>
            <Row>
              <H rowSpan={2}>STT</H>
              <H colSpan={10}>Thông tin khoản nợ/khoản thu phát sinh</H>
              <H rowSpan={2}>Số tiền còn phải nộp đề nghị bù trừ với số tiền nộp thừa</H>
              <H rowSpan={2}>Số tiền còn phải nộp sau bù trừ</H>
            </Row>
            <Row>
              {["Mã số thuế", "Tên NNT", "Mã định danh khoản phải nộp (ID) (nếu có)", "Nội dung khoản nợ/phát sinh", "Chương", "Tiểu mục", "Cơ quan thu", "Địa bàn hành chính", "Hạn nộp", "Số tiền còn phải nộp"].map((h) => (
                <H key={h}>{h}</H>
              ))}
            </Row>
            <Row>
              {Array.from({ length: 13 }, (_, i) => (
                <H key={i}>{i === 12 ? "[64]=[62]-[63]" : `[${52 + i}]`}</H>
              ))}
            </Row>
            {[0, 1].map((i) => (
              <tr key={i} className="h-7">
                <Blank n={13} />
              </tr>
            ))}
          </tbody>
        </Table>

        <div className="break-inside-avoid">
          <p className="mt-3 text-center">Tôi cam đoan những nội dung kê khai trên là đúng và chịu trách nhiệm trước pháp luật về những nội dung đã khai./.</p>
          <div className="mt-3 grid grid-cols-2 gap-8 pb-24">
            <div className="text-center">
              <p className="font-bold">
                NGƯỜI TRỰC TIẾP THỰC HIỆN DỊCH VỤ
                <br />
                LÀM THỦ TỤC VỀ THUẾ
              </p>
              <p className="mt-1 text-left">Họ và tên: ……………………</p>
              <p className="text-left">Chứng chỉ nghiệp vụ chuyên môn về thuế số:...............</p>
            </div>
            <div className="text-center">
              <p className="italic">....., ngày ..... tháng ....... năm ......</p>
              <p>
                <strong>NGƯỜI NỘP THUẾ</strong> hoặc
                <br />
                <strong>ĐẠI DIỆN HỢP PHÁP CỦA NGƯỜI NỘP THUẾ</strong>
              </p>
              <p className="italic">(Chữ ký, ghi rõ họ tên; chức vụ và đóng dấu (nếu có)/Xác nhận điện tử/Ký điện tử)</p>
            </div>
          </div>
        </div>
        <div className="space-y-0.5 italic">
          <p className="font-bold">Ghi chú:</p>
          <p>- Đối với trường hợp hộ kinh doanh, cá nhân kinh doanh có doanh thu năm từ 01 tỷ đồng trở xuống thì chỉ thực hiện thông báo doanh thu; không thực hiện khai số thuế GTGT, thuế TNCN phải nộp.</p>
          <p>- Chỉ tiêu (1) Nhóm ngành nghề tại mục A khai như sau: (1) Phân phối, cung cấp hàng hóa, (2) Dịch vụ, xây dựng không bao thầu nguyên vật liệu, (3) Hoạt động cho thuê tài sản trừ bất động sản, (4) Sản xuất, vận tải, dịch vụ có gắn với hàng hóa, xây dựng có bao thầu nguyên vật liệu, (5) Hoạt động cung cấp sản phẩm nội dung thông tin số về giải trí, trò chơi điện tử, phim số, ảnh số, nhạc số, quảng cáo số, (6) Hoạt động kinh doanh khác. Trường hợp cá nhân có nhiều ngành nghề thì kê khai mỗi ngành nghề trên 01 dòng.</p>
          <p>- Chỉ tiêu [3.1], [3.2]…tại khoản III, mục C: bao gồm khoáng sản và đất đá bóc, đất đá thải (nếu có).</p>
          <p>- Hệ số K tính phí bảo vệ môi trường đối với khai thác khoáng sản thực hiện theo quy định tại Nghị định số 27/2023/NĐ-CP và các văn bản sửa đổi bổ sung (nếu có)</p>
        </div>
      </article>
    </div>
  );
}

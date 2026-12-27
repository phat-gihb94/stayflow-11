import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/print-button";
import { TaxPaper } from "@/components/tax-paper";
import { buttonVariants } from "@/components/ui/button";
import { Warn } from "@/components/warn";
import { formatDay } from "@/lib/dates";
import { formatVnd } from "@/lib/money";
import { isTaxPeriod } from "@/lib/tax";
import { requirePage } from "@/server/session";
import { getTaxForm } from "@/server/tax";

export const metadata: Metadata = { title: "Xem tờ khai thuế" };

export default async function TaxPreviewPage({ searchParams }: { searchParams: Promise<{ nam?: string; ky?: string }> }) {
  const actor = await requirePage("operate");
  const { nam, ky } = await searchParams;
  if (!/^20\d{2}$/.test(nam ?? "") || !isTaxPeriod(ky)) notFound();
  const f = await getTaxForm(actor, { year: Number(nam), period: ky });
  const query = `nam=${f.year}&ky=${f.period}`;
  return (
    <>
      {/* Mẫu có 16 cột nên in ngang khổ A4. */}
      <style>{"@page { size: A4 landscape; margin: 10mm } @media print { body, main { background: white } }"}</style>
      <div className="print:hidden">
        <p className="mb-3 text-sm">
          <Link href={`/bao-cao/to-khai-thue?${query}`} className="font-medium text-primary underline underline-offset-4">
            Về trang tờ khai thuế
          </Link>
        </p>
        <PageHeader title={`Tờ khai ${f.range.label}`}>{f.blocked ?? "Xem kỹ từng số trước khi nộp. Bấm In rồi chọn Lưu thành PDF nếu cần giữ bản mềm."}</PageHeader>
        {!f.blocked && (
          <>
            {f.absent.length > 0 && <Warn>Còn thiếu {f.absent.join(", ")}.</Warn>}
            {!f.ended && <Warn>Kỳ này chưa kết thúc, số liệu mới tính tới ngày {formatDay(f.day)}.</Warn>}
            {f.profile.longTermAs === "SEPARATE" && f.amounts.rental > 0 && <Warn>Tờ này không gồm {formatVnd(f.amounts.rental)} tiền cho thuê theo tháng, phải khai riêng ở mẫu 01/BĐS.</Warn>}
            <div className="mb-4 flex flex-wrap gap-2">
              <PrintButton />
              {!f.xmlBlocked && (
                <a href={`/api/bao-cao?${query}&file=xml`} className={buttonVariants({ variant: "outline" })}>
                  Tải file XML
                </a>
              )}
            </div>
          </>
        )}
      </div>
      {!f.blocked && <TaxPaper id="to-khai" data={{ year: f.year, period: f.period, amend: f.input.amend, name: f.shown.taxName, taxCode: f.taxCode, a: f.sectionA }} />}
    </>
  );
}

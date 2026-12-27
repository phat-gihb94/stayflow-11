import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BillActions } from "@/components/bill-actions";
import { PageHeader } from "@/components/page-header";
import { MissingNote } from "@/components/slip-note";
import { CheckInPaper } from "@/components/slip-paper";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { requirePage } from "@/server/session";
import { getSlip } from "@/server/slips";

export const metadata: Metadata = { title: "Phiếu nhận phòng" };

export default async function CheckInSlipPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const id = Number((await params).id);
  const page = await getSlip(actor, id, "checkin").catch((e: unknown) => {
    if (e instanceof AppError) return e.message;
    throw e;
  });
  if (!page) notFound();
  return (
    <>
      <div className="print:hidden">
        <p className="mb-3 text-sm">
          <Link href={`/dat-phong/${id}`} className="font-medium text-primary underline underline-offset-4">
            Về trang booking
          </Link>
        </p>
        <PageHeader title="Phiếu nhận phòng">{typeof page === "string" ? page : "In ra để khách và người giao phòng cùng ký. Phiếu có số giấy tờ của khách, chỉ giữ tại cơ sở hoặc đưa cho chính khách."}</PageHeader>
      </div>
      {typeof page !== "string" && (
        <>
          <MissingNote missing={page.missing} settings={can(actor, "settings")} />
          <BillActions targetId="phieu-nhan-phong" fileName={`${page.slip.code}-nhan-phong`} />
          <CheckInPaper id="phieu-nhan-phong" slip={page.slip} images={page.images} />
        </>
      )}
    </>
  );
}

import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ContractPaper } from "@/components/contract-paper";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { Warn } from "@/components/warn";
import { getAddendum } from "@/server/renewals";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Phụ lục gia hạn" };

export default async function AddendumPage({ params }: { params: Promise<{ id: string; so: string }> }) {
  const actor = await requirePage("operate");
  const { id, so } = await params;
  const a = await getAddendum(actor, Number(id), Number(so));
  if (!a) notFound();
  return (
    <>
      <div className="print:hidden">
        <p className="mb-3 text-sm">
          <Link href={`/dat-phong/${a.bookingId}/gia-han`} className="text-primary underline-offset-4 hover:underline">
            Về trang gia hạn
          </Link>
        </p>
        <PageHeader title={`Phụ lục số ${a.number}`}>In 2 bản cho hai bên ký, rồi tải bản đã ký lên trang gia hạn. Nên nhờ người rành luật xem mẫu trước lần dùng đầu tiên.</PageHeader>
        {a.cancelled && <Warn>Phụ lục này đã hủy, không dùng để ký.</Warn>}
        {a.missing.map((m) => (
          <Warn key={m.href}>
            {m.text}. Phụ lục đang chừa dòng chấm ở các chỗ này.{" "}
            <Link href={m.href} className="font-semibold underline underline-offset-4">
              Bổ sung
            </Link>
          </Warn>
        ))}
        {!a.cancelled && (
          <div className="mb-5 flex flex-wrap gap-2">
            <a href={`/api/hop-dong/${a.bookingId}/phu-luc/${a.number}`} className={buttonVariants()}>
              <Download className="size-4" aria-hidden />
              Tải file Word
            </a>
            <PrintButton />
          </div>
        )}
      </div>
      <ContractPaper c={a.paper} />
    </>
  );
}

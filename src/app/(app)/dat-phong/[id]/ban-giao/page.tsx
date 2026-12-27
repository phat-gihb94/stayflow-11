import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { refreshHandoverAction } from "@/app/ops-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BillActions } from "@/components/bill-actions";
import { HandoverPaper } from "@/components/handover-paper";
import { PageHeader } from "@/components/page-header";
import { Warn } from "@/components/warn";
import { isFreshCheck } from "@/lib/assets";
import { AppError } from "@/lib/errors";
import { getHandover } from "@/server/assets";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Biên bản bàn giao" };

export default async function HandoverPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const id = Number((await params).id);
  const h = await getHandover(actor, id).catch((e: unknown) => {
    if (e instanceof AppError) return e.message;
    throw e;
  });
  if (!h) notFound();
  const ready = typeof h !== "string" && h.items.length > 0;
  return (
    <>
      <div className="print:hidden">
        <p className="mb-3 text-sm">
          <Link href={`/dat-phong/${id}`} className="font-medium text-primary underline underline-offset-4">
            Về trang booking
          </Link>
        </p>
        <PageHeader title="Biên bản bàn giao">{typeof h === "string" ? h : "In 2 bản để hai bên cùng ký lúc nhận phòng. Khi khách trả phòng, dùng lại tờ này để đối chiếu và ký phần dưới."}</PageHeader>
        {typeof h !== "string" && !ready && (
          <Warn>
            {h.status === "CONFIRMED" || h.status === "CHECKED_IN" ? `Chưa có danh sách bàn giao phòng ${h.room.number}.` : "Khách đã trả phòng mà chưa có danh sách bàn giao."}{" "}
            <Link href={`/phong/tai-san?phong=${h.room.id}`} className="font-semibold underline underline-offset-4">
              Xem danh sách tài sản của phòng
            </Link>
          </Warn>
        )}
        {ready && h.draft && <Warn>Khách chưa nhận phòng nên đây là bản xem trước. App chốt danh sách lúc bạn bấm Nhận phòng.</Warn>}
        {typeof h !== "string" && h.status === "CHECKED_IN" && !h.recorded && (
          <ActionForm action={refreshHandoverAction} confirmText={ready ? "Thay danh sách đã chốt bằng danh sách hiện tại của phòng? Bản đã ký trước đó sẽ không còn khớp." : undefined} className="mb-4">
            <input type="hidden" name="bookingId" value={h.bookingId} />
            <input type="hidden" name="version" value={h.version} />
            <SubmitButton variant="outline">{ready ? "Danh sách phòng vừa sửa, lấy lại" : "Lấy danh sách của phòng"}</SubmitButton>
          </ActionForm>
        )}
      </div>
      {ready && (
        <>
          <BillActions targetId="bien-ban" fileName={`${h.code}-ban-giao`} />
          {/* Cả tờ cùng cuộn ngang trên điện thoại, để ảnh lưu ra không bị cắt. */}
          <div className="overflow-x-auto print:overflow-visible">
            <HandoverPaper id="bien-ban" h={h} checked={h.status === "CHECKED_OUT" ? h.checkedAt !== null : isFreshCheck(h.checkedAt)} />
          </div>
        </>
      )}
    </>
  );
}

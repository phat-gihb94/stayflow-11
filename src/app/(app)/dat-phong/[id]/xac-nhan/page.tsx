import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { markConfirmationAction, sendConfirmationAction } from "@/app/slip-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BillActions } from "@/components/bill-actions";
import { MessageBox } from "@/components/message-box";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { MissingNote } from "@/components/slip-note";
import { ConfirmPaper } from "@/components/slip-paper";
import { formatDateTime } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { slipText } from "@/lib/slip";
import { requirePage } from "@/server/session";
import { confirmSubject, getSlip, type SlipPage } from "@/server/slips";
import { AppError } from "@/lib/errors";

export const metadata: Metadata = { title: "Phiếu xác nhận đặt phòng" };
const link = "font-medium text-primary underline underline-offset-4";

export default async function ConfirmPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const id = Number((await params).id);
  const page = await getSlip(actor, id, "confirm").catch((e: unknown) => {
    if (e instanceof AppError) return e.message;
    throw e;
  });
  if (!page) notFound();
  const settings = can(actor, "settings");
  return (
    <>
      <div className="print:hidden">
        <p className="mb-3 text-sm">
          <Link href={`/dat-phong/${id}`} className={link}>
            Về trang booking
          </Link>
        </p>
        <PageHeader title="Phiếu xác nhận đặt phòng">{typeof page === "string" ? page : "Lưu thành ảnh để gửi qua Zalo, WhatsApp, hoặc gửi qua email. Bấm In rồi chọn Lưu dưới dạng PDF nếu cần file PDF."}</PageHeader>
      </div>
      {typeof page !== "string" && (
        <>
          <MissingNote missing={page.missing} settings={settings} />
          <BillActions targetId="phieu-xac-nhan" fileName={`${page.slip.code}-xac-nhan`} />
          <ConfirmPaper id="phieu-xac-nhan" slip={page.slip} images={page.images} />
          <div className="mt-5 max-w-2xl print:hidden">
            <SendCard page={page} settings={settings} />
          </div>
        </>
      )}
    </>
  );
}

function SendCard({ page, settings }: { page: SlipPage; settings: boolean }) {
  const { guest, mail, sent, bookingId } = page;
  const text = slipText(page.slip);
  const sentTo = sent && (sent.to ? `Đã gửi tới ${sent.to} lúc ${formatDateTime(sent.at)}, bởi ${sent.by}.` : `Đã đánh dấu tự gửi lúc ${formatDateTime(sent.at)}, bởi ${sent.by}.`);
  return (
    <Section title="Gửi qua email" description={sentTo ?? "Chưa gửi. App không tự gửi, chỉ gửi khi bạn bấm."}>
      {!guest.email ? (
        <p className="mb-3 text-sm">
          Khách chưa có email.{" "}
          <Link href={`/khach/${guest.id}`} className={link}>
            Thêm ở hồ sơ khách
          </Link>{" "}
          để gửi thư, hoặc chép nội dung bên dưới gửi qua Zalo.
        </p>
      ) : mail.ready ? (
        <ActionForm key={sent?.at.getTime()} action={sendConfirmationAction} confirmText={`Gửi thư xác nhận tới ${guest.email}?`} className="mb-3">
          <input type="hidden" name="bookingId" value={bookingId} />
          <input type="hidden" name="to" value={guest.email.trim()} />
          <SubmitButton>{sent ? "Gửi lại email" : "Gửi email"}</SubmitButton>
          <p className="mt-2 text-xs break-all text-muted-foreground">
            Từ {mail.user} tới {guest.email}
          </p>
        </ActionForm>
      ) : (
        <p className="mb-3 text-sm text-muted-foreground">
          {mail.locked ? "App không mở được mật khẩu Gmail đã lưu, cần nhập lại" : "Muốn gửi thẳng từ app thì cài Gmail"}{" "}
          {settings ? (
            <Link href="/cau-hinh/phieu" className={link}>
              ở Cài đặt, mục Phiếu và email
            </Link>
          ) : (
            "ở Cài đặt, mục Phiếu và email (quản lý có quyền cài đặt)"
          )}
          .
        </p>
      )}
      <details open={!mail.ready || !guest.email} className="border-t pt-3">
        <summary className="cursor-pointer text-sm font-medium text-primary underline-offset-4 hover:underline">Mở thư để tự gửi, hoặc chép nội dung</summary>
        <div className="mt-3">
          <MessageBox key={text} label="Nội dung thư, sửa được" message={text} email={guest.email} subject={confirmSubject(page.slip)} note="Cách này chỉ gửi chữ. Muốn kèm phiếu đẹp thì lưu ảnh ở trên rồi đính kèm." />
          <ActionForm action={markConfirmationAction}>
            <input type="hidden" name="bookingId" value={bookingId} />
            <SubmitButton variant="outline">Đánh dấu đã gửi</SubmitButton>
          </ActionForm>
        </div>
      </details>
    </Section>
  );
}

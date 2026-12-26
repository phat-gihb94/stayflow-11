import type { Metadata } from "next";
import Link from "next/link";
import { restoreAction } from "@/app/actions";
import { ActionForm, PasswordField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { previewBackup } from "@/lib/backup/service";
import { formatDateTime } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Khôi phục dữ liệu" };

export default async function RestorePage({ searchParams }: PageProps<"/sao-luu/khoi-phuc">) {
  await requirePage("backup");
  const { noi, file } = await searchParams;
  const place = noi === "drive" ? "drive" : "local";
  const name = typeof file === "string" ? file : "";
  let preview: ReturnType<typeof previewBackup> | null = null;
  let error = "";
  let needsKey = false;
  try {
    preview = previewBackup(place, name);
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    error = e.message;
    needsKey = !!e.fieldErrors?.key;
  }
  return (
    <>
      <PageHeader title="Khôi phục dữ liệu">
        Toàn bộ dữ liệu hiện tại sẽ được thay bằng bản này. App tự sao lưu dữ liệu hiện tại trước khi thay.
      </PageHeader>
      <Section title={preview ? `Bản ngày ${formatDateTime(new Date(preview.createdAt))}` : "Không xem trước được"}>
        {preview && (
          <p className="mb-4 text-sm">
            {preview.counts.rooms} phòng, {preview.counts.bookings} booking, {preview.counts.guests} khách, {preview.counts.users} tài khoản, {preview.photos} ảnh.
            {preview.missing > 0 && (
              <strong className="block text-red-800">Còn thiếu {preview.missing} ảnh. Hãy chờ Google Drive tải về đủ.</strong>
            )}
          </p>
        )}
        {error && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">
            {needsKey ? "Bản này dùng khóa khác với máy hiện tại. Hãy nhập khóa đã in ra giấy." : error}
          </p>
        )}
        {(preview || needsKey) && (
          <ActionForm action={restoreAction} className="max-w-md space-y-2">
            <input type="hidden" name="place" value={place} />
            <input type="hidden" name="name" value={name} />
            {needsKey && <TextField name="key" label="Khóa mã hóa" autoComplete="off" autoCapitalize="characters" spellCheck={false} required />}
            <PasswordField name="password" label="Mật khẩu của bạn" autoComplete="current-password" required />
            <TextField name="confirm" label="Gõ KHOI PHUC để xác nhận" autoComplete="off" autoCapitalize="characters" required />
            <SubmitButton variant="destructive">Thay toàn bộ dữ liệu</SubmitButton>
          </ActionForm>
        )}
        <Link href="/sao-luu" className="mt-4 inline-block py-2 text-sm text-primary underline-offset-4 hover:underline">
          Quay lại, không thay đổi gì
        </Link>
      </Section>
    </>
  );
}

import type { Metadata } from "next";
import { removeBrandImageAction, removeMailAction, saveBrandImageAction, saveMailAction, testMailAction } from "@/app/slip-actions";
import { ActionForm, FileField, PasswordField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "@/components/section-tabs";
import { Section } from "@/components/section";
import { SlipEditor } from "@/components/slip-editor";
import { Warn } from "@/components/warn";
import { today } from "@/lib/dates";
import { mailState } from "@/server/mail";
import { requirePage } from "@/server/session";
import { getSlipSettings } from "@/server/slips";

export const metadata: Metadata = { title: "Phiếu và email" };

export default async function SlipSettingsPage() {
  const actor = await requirePage("settings");
  const [s, mail] = await Promise.all([getSlipSettings(actor), mailState(actor)]);
  return (
    <div data-wide>
      <PageHeader title="Cài đặt">Mẫu phiếu xác nhận gửi khách, phiếu nhận phòng và email gửi thư.</PageHeader>
      <SettingsTabs actor={actor} active="phieu" />
      <div className="space-y-5">
        <Section title="Nội dung phiếu" description="Tiêu đề, lời chào và lời kết dùng cho phiếu xác nhận đặt phòng. Chính sách hủy và nội quy in trên cả phiếu nhận phòng.">
          <SlipEditor {...s} day={today()} />
        </Section>
        <Section title="Ảnh bìa và logo" description="Không bắt buộc. Chưa có logo thì phiếu in tên và địa chỉ cơ sở. Chỉ dùng ảnh của chính cơ sở mình.">
          <div className="grid gap-6 sm:grid-cols-2">
            <ImageForm kind="cover" label="Ảnh bìa" hint="Ảnh ngang là đẹp nhất. Hiện trên phiếu xác nhận." src={s.images.cover} />
            <ImageForm kind="logo" label="Logo" hint="Hiện trên cả hai loại phiếu." src={s.images.logo} />
          </div>
        </Section>
        <Section
          title="Gmail để gửi thư"
          description="Cài xong thì trang phiếu xác nhận có nút gửi thẳng email cho khách. App chỉ gửi khi có người bấm. Không cài vẫn dùng được cách mở thư để tự gửi."
        >
          {mail.locked && <Warn>App không mở được mật khẩu đã lưu, thường do vừa khôi phục dữ liệu trên máy khác. Hãy nhập lại.</Warn>}
          {mail.ready && (
            <div className="mb-4 border-b pb-4">
              <p className="mb-3 text-sm">
                Đang dùng <strong className="break-all">{mail.user}</strong>
              </p>
              <div className="flex flex-wrap items-start gap-2">
                <ActionForm action={testMailAction}>
                  <SubmitButton variant="outline">Gửi thư thử tới chính địa chỉ này</SubmitButton>
                </ActionForm>
                <ActionForm action={removeMailAction} confirmText="Gỡ email này? Nút gửi thẳng sẽ ẩn đi, vẫn tự gửi thư được.">
                  <SubmitButton variant="outline">Gỡ</SubmitButton>
                </ActionForm>
              </div>
            </div>
          )}
          <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Đăng nhập tài khoản Gmail của cơ sở và bật xác minh 2 bước.</li>
            <li>
              Mở{" "}
              <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer" className="font-medium text-primary underline underline-offset-4">
                trang mật khẩu ứng dụng của Google
              </a>
              , đặt tên bất kỳ rồi tạo. Google hiện 16 chữ cái, chỉ một lần.
            </li>
            <li>Chép 16 chữ cái đó vào ô dưới. App mã hóa trước khi lưu và không hiện lại.</li>
          </ol>
          <ActionForm key={mail.user} action={saveMailAction} resetOnSuccess className="space-y-2">
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
              <TextField name="mailUser" label="Địa chỉ Gmail" type="email" autoComplete="off" defaultValue={mail.user} required />
              <PasswordField name="mailPassword" label="Mật khẩu ứng dụng (16 chữ cái)" hint="Không phải mật khẩu Gmail bạn hay dùng." autoComplete="new-password" required />
            </div>
            <SubmitButton>{mail.user ? "Lưu thay đổi" : "Lưu"}</SubmitButton>
          </ActionForm>
        </Section>
      </div>
    </div>
  );
}

function ImageForm({ kind, label, hint, src }: { kind: "cover" | "logo"; label: string; hint: string; src: string | null }) {
  return (
    <div className="space-y-3">
      {src && <img src={src} alt={`${label} đang dùng`} className="max-h-40 max-w-full rounded-lg border object-contain" />}
      <ActionForm action={saveBrandImageAction} resetOnSuccess className="space-y-2">
        <input type="hidden" name="kind" value={kind} />
        <FileField name="image" label={src ? `Thay ${label.toLowerCase()}` : label} hint={hint} accept="image/jpeg,image/png,image/webp" required />
        <SubmitButton variant="outline">Tải lên</SubmitButton>
      </ActionForm>
      {src && (
        <ActionForm action={removeBrandImageAction} confirmText={`Xóa ${label.toLowerCase()}?`}>
          <input type="hidden" name="kind" value={kind} />
          <SubmitButton variant="outline" size="sm">
            Xóa {label.toLowerCase()}
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

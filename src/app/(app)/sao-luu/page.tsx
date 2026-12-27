import type { Metadata } from "next";
import Link from "next/link";
import { backupNowAction, saveBackupDirAction, showKeyAction } from "@/app/actions";
import { ActionForm, PasswordField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "@/components/section-tabs";
import { Section } from "@/components/section";
import { listBackups, readStatus, type BackupInfo } from "@/lib/backup/service";
import { formatDateTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/session";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Sao lưu" };

const size = (n: number) => (n < 1_048_576 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1_048_576).toFixed(1).replace(".", ",")} MB`);

export default async function BackupPage() {
  const actor = await requirePage("backup");
  const { backupRemoteDir } = await getSettings(actor);
  const status = readStatus();
  const last = status.lastSuccessAt ? new Date(status.lastSuccessAt) : null;
  const stale = !last || new Date().getTime() - last.getTime() > 2 * 86_400_000;
  const problem = status.lastError ?? (stale ? "Đã quá 2 ngày chưa có bản sao lưu mới." : null);
  return (
    <>
      <PageHeader title="Cài đặt">
        Tự động khoảng 15 phút sau lần sửa gần nhất và mỗi ngày một bản. Dữ liệu được mã hóa trước khi rời máy này.
      </PageHeader>
      <SettingsTabs actor={actor} active="sao-luu" />
      <div className="space-y-5">
        <div className={cn("rounded-xl border p-4", problem ? "border-red-300 bg-red-50" : "border-emerald-300 bg-emerald-50")}>
          <p className="font-semibold">{last ? `Bản gần nhất: ${formatDateTime(last)}` : "Chưa có bản sao lưu nào"}</p>
          {problem && <p className="mt-1 text-sm text-red-900">{problem}</p>}
          {!backupRemoteDir && <p className="mt-1 text-sm">Mới lưu trên máy này. Hãy thêm thư mục Google Drive bên dưới, phòng khi máy hỏng.</p>}
          {status.driveError && <p className="mt-1 text-sm text-red-900">Google Drive: {status.driveError}</p>}
          <ActionForm action={backupNowAction} className="mt-3">
            <SubmitButton>Sao lưu ngay</SubmitButton>
          </ActionForm>
        </div>

        <Section title="Khóa mã hóa" description="Cần khóa này để khôi phục trên máy khác. Mất khóa và hỏng máy cùng lúc thì không ai lấy lại được dữ liệu.">
          <ActionForm action={showKeyAction} className="max-w-sm">
            <PasswordField name="password" label="Mật khẩu của bạn" autoComplete="current-password" required />
            <SubmitButton variant="outline">Hiện khóa để in</SubmitButton>
          </ActionForm>
        </Section>

        <Section title="Thư mục Google Drive" description="Cài Google Drive for Desktop trên máy này, rồi nhập một thư mục nằm trong Drive.">
          <ActionForm action={saveBackupDirAction} className="max-w-xl">
            <TextField name="backupRemoteDir" label="Đường dẫn" placeholder="G:\My Drive\StayFlow" defaultValue={backupRemoteDir} autoComplete="off" spellCheck={false} />
            <SubmitButton>Lưu thư mục</SubmitButton>
          </ActionForm>
        </Section>

        {backupRemoteDir && <BackupList title="Bản trên Google Drive" backups={listBackups("drive")} />}
        <BackupList title="Bản trên máy này" backups={listBackups("local")} />
      </div>
    </>
  );
}

function BackupList({ title, backups }: { title: string; backups: BackupInfo[] }) {
  return (
    <Section title={title}>
      {backups.length === 0 ? (
        <p className="text-sm text-muted-foreground">Chưa có bản nào.</p>
      ) : (
        <ul className="divide-y">
          {backups.map((b) => (
            <li key={b.name} className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <span className="tabular-nums">
                {formatDateTime(b.createdAt)} <span className="text-muted-foreground">· {size(b.size)}</span>
              </span>
              <Link
                href={{ pathname: "/sao-luu/khoi-phuc", query: { noi: b.place, file: b.name } }}
                className="py-2 font-medium text-primary underline-offset-4 hover:underline"
              >
                Khôi phục…
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { changePasswordAction, logoutAction } from "@/app/actions";
import { ActionForm, PasswordField, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { getActor } from "@/server/session";

export const metadata: Metadata = { title: "Đổi mật khẩu" };

export default async function ChangePasswordPage() {
  const actor = await getActor();
  if (!actor) redirect("/dang-nhap");
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Đổi mật khẩu</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">
        {actor.mustChangePassword
          ? `Chào ${actor.fullName}. Hãy đặt mật khẩu riêng trước khi dùng app.`
          : "Các thiết bị khác của bạn sẽ bị đăng xuất."}
      </p>
      <ActionForm action={changePasswordAction}>
        <input type="hidden" name="username" autoComplete="username" value={actor.username} readOnly />
        <div className="space-y-2">
          <PasswordField name="currentPassword" label="Mật khẩu hiện tại" autoComplete="current-password" required />
          <PasswordField name="newPassword" label="Mật khẩu mới" hint={`Ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`} autoComplete="new-password" required />
          <PasswordField name="repeatPassword" label="Nhập lại mật khẩu mới" autoComplete="new-password" required />
        </div>
        <SubmitButton className="mt-2 w-full">Lưu mật khẩu</SubmitButton>
      </ActionForm>
      <div className="mt-4 flex justify-between text-sm">
        {!actor.mustChangePassword && (
          <Link href="/" className="py-2 text-primary underline-offset-4 hover:underline">
            Quay lại
          </Link>
        )}
        <form action={logoutAction}>
          <Button type="submit" variant="link" className="px-0">
            Đăng xuất
          </Button>
        </form>
      </div>
    </main>
  );
}

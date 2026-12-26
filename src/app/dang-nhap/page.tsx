import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions";
import { ActionForm, PasswordField, SubmitButton, TextField } from "@/components/action-form";
import { getActor } from "@/server/session";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function LoginPage({ searchParams }: PageProps<"/dang-nhap">) {
  if (await getActor()) redirect("/");
  const restored = "khoi-phuc" in (await searchParams);
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-primary">StayFlow 11</h1>
      <p className="mt-1 mb-6 text-sm text-muted-foreground">Quản lý căn hộ 11 phòng</p>
      {restored && (
        <p role="status" className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Đã khôi phục dữ liệu. Hãy đăng nhập lại.
        </p>
      )}
      <ActionForm action={loginAction}>
        <div className="space-y-2">
          <TextField name="username" label="Tên đăng nhập" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
          <PasswordField name="password" label="Mật khẩu" autoComplete="current-password" required />
        </div>
        <SubmitButton className="mt-2 w-full">Đăng nhập</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm text-muted-foreground">Quên mật khẩu? Nhờ người có quyền Quản lý đặt lại giúp.</p>
    </main>
  );
}

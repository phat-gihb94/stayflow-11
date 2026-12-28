import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { FieldInput, type Values } from "@/components/fields";
import { SitePicture } from "@/features/site-photos";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useProperty } from "@/pages/public/site";
import { api, type ApiError } from "@/services/api";

/** Cảnh phố phủ kín màn hình, form nổi phía trước. */
function Shell({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const { data: p } = useProperty();
  return (
    <main className="relative isolate flex min-h-dvh flex-col bg-[#24405c]">
      <SitePicture slot="HERO" kind="still" eager alt="" className="absolute inset-0 -z-10 [&_img]:object-[50%_100%] md:[&_img]:object-[78%_100%]" />
      <header className="flex items-center justify-between p-4 text-white md:px-10 md:py-7"><Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight"><img src="/icon.svg" alt="" className="size-9" />{p?.name}</Link><ThemeToggle /></header>
      <div className="flex flex-1 items-center px-4 pb-16 max-sm:items-end max-sm:pb-6 md:px-[8vw]">
        <div className="w-full max-w-[26rem] rounded-2xl bg-card p-6 text-card-foreground shadow-[0_30px_80px_-24px_rgb(8_30_24/.5)] md:p-9"><h1 className="text-3xl font-bold tracking-[-0.02em]">{title}</h1>{note && <p className="mt-2 text-muted-foreground">{note}</p>}<div className="mt-7">{children}</div></div>
      </div>
    </main>
  );
}

function AuthForm({ fields, action, submit }: { fields: { name: string; label: string; type?: "password" | "text"; hint?: string }[]; action: string; submit: (v: Values) => Promise<void> }) {
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setFailure("");
    try {
      await submit(values);
    } catch (err) {
      const e = err as ApiError;
      setErrors(e.fields ?? {});
      if (!Object.keys(e.fields ?? {}).length) setFailure(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={onSubmit} className="grid grid-cols-2 gap-4">
      {fields.map((f) => <FieldInput key={f.name} field={{ ...f, required: true }} values={values} error={errors[f.name]} set={(p) => setValues((v) => ({ ...v, ...p }))} />)}
      {failure && <p role="alert" className="col-span-full rounded-md bg-[var(--st-maintenance-bg)] p-3 text-sm text-destructive">{failure}</p>}
      <Button type="submit" size="lg" className="col-span-full w-full" disabled={busy}>{busy ? "Đang xử lý…" : action}</Button>
    </form>
  );
}

export function LoginPage() {
  const { user, login, loading } = useAuth();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/manage";
  if (!loading && user) return <Navigate to={from} replace />;
  return (
    <Shell title="Đăng nhập" note="Dành cho người quản lý tòa nhà.">
      <AuthForm action="Đăng nhập" fields={[{ name: "username", label: "Tên đăng nhập" }, { name: "password", label: "Mật khẩu", type: "password" }]} submit={(v) => login(v.username, v.password)} />
      <p className="mt-6 text-sm text-muted-foreground">Quên mật khẩu? Hãy nhờ một quản lý khác đặt lại trong mục Tài khoản.</p>
    </Shell>
  );
}

export function ChangePasswordPage() {
  const { user, reload } = useAuth();
  const navigate = useNavigate();
  return (
    <Shell title="Đổi mật khẩu">
      {user?.must_change_password && <p className="mb-5 rounded-md bg-[var(--st-dirty-bg)] p-3 text-sm">Bạn đang dùng mật khẩu tạm. Hãy đặt mật khẩu riêng để tiếp tục.</p>}
      <AuthForm action="Đổi mật khẩu" submit={async (v) => {
        await api.post("/me/password", v);
        await reload();
        toast.success("Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.");
        navigate("/manage");
      }} fields={[{ name: "current_password", label: "Mật khẩu hiện tại", type: "password" }, { name: "new_password", label: "Mật khẩu mới", type: "password", hint: "Ít nhất 10 ký tự. Một câu ngắn dễ nhớ là tốt nhất." }]} />
      {!user?.must_change_password && <Button variant="link" className="mt-3 px-0" asChild><Link to="/manage">Quay lại</Link></Button>}
    </Shell>
  );
}

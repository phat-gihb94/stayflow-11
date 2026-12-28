import { useState, type FormEvent, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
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

function AuthForm({ fields, action, submit }: { fields: { name: string; label: string; type?: "password" | "text"; hint?: string; autoFocus?: boolean }[]; action: string; submit: (v: Values) => Promise<void> }) {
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
  const [needCode, setNeedCode] = useState(false);
  if (!loading && user) return <Navigate to={from} replace />;
  const submit = async (v: Values) => {
    try {
      await login(v.username, v.password, needCode ? v.code : "");
    } catch (e) {
      if (needCode || (e as ApiError).code !== "NEED_CODE") throw e;
      setNeedCode(true);
    }
  };
  return (
    <Shell title="Đăng nhập" note="Dành cho người quản lý tòa nhà.">
      <AuthForm action="Đăng nhập" fields={[{ name: "username", label: "Tên đăng nhập" }, { name: "password", label: "Mật khẩu", type: "password" }, ...(needCode ? [{ name: "code", label: "Mã trên điện thoại", hint: "6 số trong app xác thực. Mất điện thoại thì nhập một mã dự phòng.", autoFocus: true }] : [])]} submit={submit} />
      <p className="mt-6 text-sm text-muted-foreground">Quên mật khẩu? Hãy nhờ một quản lý khác đặt lại trong mục Tài khoản.</p>
    </Shell>
  );
}

/** Bật, tắt đăng nhập hai bước cho chính mình: nhập mật khẩu, quét mã QR, nhập mã lần đầu, rồi cất mã dự phòng. */
export function TwoStepPage() {
  const { user, reload } = useAuth();
  const [start, setStart] = useState<{ secret: string; link: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const back = <Button variant="link" className="mt-3 px-0" asChild><Link to="/manage">Quay lại</Link></Button>;
  const password = [{ name: "current_password", label: "Mật khẩu hiện tại", type: "password" as const }];
  if (codes) return (
    <Shell title="Đã bật hai bước" note="Cất các mã dự phòng này ở nơi khác điện thoại. Mất điện thoại thì mỗi mã vào được một lần. App không hiện lại nữa.">
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-4 text-center font-mono select-all">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="mt-5 flex flex-wrap gap-2"><Button variant="outline" onClick={() => void navigator.clipboard.writeText(codes.join("\n")).then(() => toast.success("Đã chép."))}>Chép</Button><Button asChild><Link to="/manage">Tôi đã cất mã</Link></Button></div>
    </Shell>
  );
  if (start) return (
    <Shell title="Quét mã QR" note="Mở app xác thực trên điện thoại, ví dụ Google Authenticator, rồi quét mã này.">
      <div className="mx-auto mb-4 w-fit rounded-lg bg-white p-4"><QRCodeSVG value={start.link} size={176} /></div>
      <p className="mb-5 text-sm text-muted-foreground">Không quét được thì nhập tay khóa này: <span className="font-mono break-all text-foreground select-all">{start.secret}</span></p>
      <AuthForm key="code" action="Bật đăng nhập hai bước" fields={[{ name: "code", label: "Mã 6 số app đang hiện", autoFocus: true }]} submit={async (v) => { setCodes(await api.post<string[]>("/me/two-step/confirm", v)); await reload(); }} />
      {back}
    </Shell>
  );
  return user?.two_step ? (
    <Shell title="Đăng nhập hai bước" note="Đang bật. Mỗi lần đăng nhập cần thêm mã trên điện thoại của bạn.">
      <AuthForm key="off" action="Tắt đăng nhập hai bước" fields={password} submit={async (v) => { await api.post("/me/two-step/off", v); await reload(); toast.success("Đã tắt đăng nhập hai bước."); }} />
      {back}
    </Shell>
  ) : (
    <Shell title="Đăng nhập hai bước" note="Ngoài mật khẩu, mỗi lần đăng nhập cần thêm mã 6 số trên điện thoại của bạn. Lộ mật khẩu thì người lạ vẫn không vào được.">
      <AuthForm key="on" action="Tiếp tục" fields={password} submit={async (v) => setStart(await api.post("/me/two-step", v))} />
      {back}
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

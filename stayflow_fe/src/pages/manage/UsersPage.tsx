import { IconCopy } from "@tabler/icons-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Page, PagedTable, Panel } from "@/components/page";
import { Search } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useAction, useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { addDays, dateTime, today } from "@/lib/format";
import { api } from "@/services/api";
import type { Account, List, Role } from "@/types";

interface Temp { username: string; password: string }

export default function UsersPage() {
  const f = useFilters();
  const query = useApi<List<Account>>("/users", f.list);
  const { data: roles = [] } = useApi<Role[]>("/roles");
  const { user } = useAuth();
  const open = useForm();
  const revoke = useAction("Đã thu lại ủy quyền.");
  const [temp, setTemp] = useState<Temp | null>(null);
  const roleOptions = roles.map((r) => ({ value: String(r.id), label: r.name }));
  const viewer = String(roles.find((r) => r.code === "VIEWER")?.id ?? "");
  const operator = String(roles.find((r) => r.code === "OPERATOR")?.id ?? "");
  const body = <T extends { role_id: string }>(v: T) => ({ ...v, role_id: Number(v.role_id) });
  return (
    <Page title="Tài khoản" guide="users" actions={<Button onClick={() => open({ title: "Thêm tài khoản", initial: { role_id: viewer }, onDone: setTemp, submit: (v) => api.post<Temp>("/users", body(v as { role_id: string })), fields: [{ name: "full_name", label: "Họ và tên", required: true }, { name: "username", label: "Tên đăng nhập", required: true, half: true, hint: "Chữ không dấu, viết liền." }, { name: "role_id", label: "Vai trò", type: "select", options: roleOptions, half: true }] })}>Thêm tài khoản</Button>}>
      <Search value={f.get("search")} onChange={f.search} placeholder="Họ tên, tên đăng nhập, vai trò" />
      <Panel flush><PagedTable query={query} filters={f} rowKey={(u) => u.id} empty="" columns={[
        { head: "Người dùng", cell: (u) => <span className="font-medium">{u.full_name}{u.id === user?.id && <span className="font-normal text-muted-foreground"> (bạn)</span>}<span className="block text-xs font-normal text-muted-foreground">{u.username}</span></span> },
        { head: "Vai trò", cell: (u) => <span>{u.role_name}{u.grants.map((g) => <span key={g.id} className="mt-1 flex items-center gap-2 text-xs max-md:justify-end"><Badge tone="dirty">Ủy quyền {g.role_name}, {dateTime(g.starts_at)} – {dateTime(g.ends_at)}</Badge><button className="text-primary underline" onClick={() => revoke.mutate(() => api.del(`/grants/${g.id}`))}>Thu lại</button></span>)}</span> },
        { head: "Tình trạng", cell: (u) => (!u.is_active ? <Badge>Đã khóa</Badge> : u.must_change_password ? <Badge tone="dirty">Chưa đổi mật khẩu</Badge> : <span className="flex flex-wrap gap-1.5 max-md:justify-end"><Badge tone="ready">Đang dùng</Badge>{u.two_step && <Badge>Hai bước</Badge>}</span>) }, { head: "Đăng nhập gần nhất", cell: (u) => (u.last_login_at ? dateTime(u.last_login_at) : "Chưa lần nào") },
        { head: "", right: true, cell: (u) => u.id !== user?.id && <span className="flex flex-wrap justify-end gap-1.5">
          {u.is_active && u.role_code !== "OWNER" && <Button size="sm" variant="outline" onClick={() => open({ title: `Ủy quyền cho ${u.full_name}`, description: "Người này có thêm quyền trong khoảng ngày bạn chọn, rồi tự hết. Mọi thao tác được ghi vào nhật ký.", action: "Ủy quyền", done: "Đã ủy quyền.", initial: { role_id: operator, from: today(), to: addDays(today(), 3) }, submit: (v) => api.post(`/users/${u.id}/grants`, body(v as { role_id: string })), fields: [{ name: "role_id", label: "Thêm quyền của vai trò", type: "select", options: roleOptions.filter((o) => roles.find((r) => String(r.id) === o.value)?.code !== "OWNER") }, { name: "from", label: "Từ ngày", type: "date", required: true, half: true }, { name: "to", label: "Đến hết ngày", type: "date", required: true, half: true }] })}>Ủy quyền</Button>}
          <Button size="sm" variant="outline" onClick={() => open({ title: `Sửa ${u.username}`, done: "Đã lưu tài khoản.", initial: { full_name: u.full_name, role_id: String(u.role_id), is_active: u.is_active, version: u.version }, submit: (v) => api.put(`/users/${u.id}`, body(v as { role_id: string })), fields: [{ name: "full_name", label: "Họ và tên", required: true }, { name: "role_id", label: "Vai trò", type: "select", options: roleOptions }, { name: "is_active", label: "Đang hoạt động", type: "checkbox", hint: "Tắt thì người này bị đăng xuất ngay và không vào được nữa." }] })}>Sửa</Button>
          <Button size="sm" variant="ghost" onClick={() => open({ title: `Đặt lại mật khẩu cho ${u.full_name}?`, description: "Người này bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu khi vào lại. Đăng nhập hai bước, nếu có, cũng tắt để họ bật lại trên điện thoại mới.", action: "Đặt lại mật khẩu", onDone: setTemp, submit: () => api.post<Temp>(`/users/${u.id}/reset-password`) })}>Đặt lại mật khẩu</Button></span> },
      ]} /></Panel>
      <Dialog open={temp !== null} onOpenChange={(o) => !o && setTemp(null)}><DialogContent><DialogHeader><DialogTitle>Mật khẩu tạm của {temp?.username}</DialogTitle><DialogDescription>Chỉ hiện một lần. Hãy đưa trực tiếp cho người dùng, họ sẽ phải đổi khi đăng nhập.</DialogDescription></DialogHeader><p className="rounded-md bg-muted p-4 text-center font-mono text-xl tracking-wide select-all">{temp?.password}</p><DialogFooter><Button variant="outline" onClick={() => void navigator.clipboard.writeText(temp!.password).then(() => toast.success("Đã chép."))}><IconCopy />Chép</Button><Button onClick={() => setTemp(null)}>Xong</Button></DialogFooter></DialogContent></Dialog>
    </Page>
  );
}

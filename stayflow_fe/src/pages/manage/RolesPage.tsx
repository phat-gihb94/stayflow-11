import type { Field, Values } from "@/components/fields";
import { Badge, Empty, Loaded, Page, Pager } from "@/components/page";
import { Search } from "@/components/filters";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { useForm } from "@/contexts/FormContext";
import { useApi } from "@/features/useApi";
import { useFilters } from "@/hooks/useFilters";
import { api } from "@/services/api";
import type { List, Permission, Role } from "@/types";

export default function RolesPage() {
  const f = useFilters();
  const query = useApi<List<Role>>("/roles", f.list);
  const { data: all = [] } = useApi<Permission[]>("/permissions");
  const { user, can } = useAuth();
  const open = useForm();
  const modules = [...new Set(all.map((p) => p.module))];
  const picker = (locked: boolean): Field => ({
    name: "permissions", label: "", type: "custom", render: (v: Values, set) => {
      const have = v.permissions as string[];
      const toggle = (codes: string[], on: boolean) => set({ permissions: on ? [...new Set([...have, ...codes])] : have.filter((c) => !codes.includes(c)) });
      return <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">{modules.map((m) => { const list = all.filter((p) => p.module === m); const count = list.filter((p) => have.includes(p.code)).length; return <fieldset key={m} disabled={locked} className="space-y-2"><legend className="mb-2 flex w-full items-center gap-2 border-b pb-1.5 text-sm font-semibold"><Checkbox aria-label={`Chọn hết ${m}`} disabled={locked} checked={count === list.length ? true : count ? "indeterminate" : false} onCheckedChange={() => toggle(list.map((p) => p.code), count < list.length)} />{m}<span className="ml-auto text-xs font-normal text-muted-foreground">{count}/{list.length}</span></legend>{list.map((p) => <label key={p.code} className="flex items-start gap-2.5 text-sm"><Checkbox className="mt-0.5" disabled={locked || !can(p.code)} checked={have.includes(p.code)} onCheckedChange={(c) => toggle([p.code], c === true)} />{p.description}</label>)}</fieldset>; })}</div>;
    },
  });
  const edit = (r?: Role) => {
    const locked = r?.code === "OWNER" || r?.id === user?.role_id;
    open({ title: r ? `Vai trò ${r.name}` : "Thêm vai trò", description: r?.code === "OWNER" ? "Vai trò Quản lý luôn có mọi quyền, không sửa được." : locked ? "Bạn không thể tự sửa quyền của vai trò mình đang giữ." : r?.user_count ? `Thay đổi áp dụng ngay cho ${r.user_count} người.` : undefined, wide: true, action: locked ? "Đã xem" : "Lưu", done: locked ? undefined : "Đã lưu vai trò.",
      initial: r ? { name: r.name, description: r.description, permissions: r.permissions, version: r.version } : { permissions: ["dashboard:view", "rooms:view"] }, fields: [...(locked ? [] : ([{ name: "name", label: "Tên vai trò", required: true, half: true, placeholder: "Lễ tân" }, { name: "description", label: "Mô tả", half: true }] as Field[])), picker(Boolean(locked))],
      submit: (v) => (locked ? Promise.resolve() : r ? api.put(`/roles/${r.id}`, v) : api.post("/roles", v)) });
  };
  return (
    <Page title="Vai trò và quyền" guide="roles" actions={<Button onClick={() => edit()}>Thêm vai trò</Button>}>
      <Search value={f.get("search")} onChange={f.search} placeholder="Tên vai trò, mô tả" />
      <Loaded query={query}>{(d) => <div className="rounded-xl border bg-card">{!d.items.length && <Empty>Không có vai trò nào khớp.</Empty>}<ul className="divide-y">{d.items.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 md:px-5"><div className="min-w-0 flex-1 basis-64"><p className="font-semibold">{r.name}{r.is_system && <Badge className="ml-2">Có sẵn</Badge>}</p><p className="mt-0.5 text-sm text-muted-foreground">{r.description}</p></div>
        <div className="w-40"><p className="text-sm">{r.permissions.length} / {all.length} quyền</p><div className="mt-1.5 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(r.permissions.length / Math.max(all.length, 1)) * 100}%` }} /></div></div><p className="w-20 text-sm text-muted-foreground">{r.user_count} người</p>
        <div className="flex gap-1.5"><Button size="sm" variant="outline" onClick={() => edit(r)}>{r.code === "OWNER" ? "Xem quyền" : "Sửa quyền"}</Button>{!r.is_system && <Button size="sm" variant="ghost" onClick={() => open({ title: `Xóa vai trò ${r.name}?`, description: "Chỉ xóa được khi không còn ai giữ vai trò này.", action: "Xóa vai trò", danger: true, done: "Đã xóa vai trò.", submit: () => api.del(`/roles/${r.id}`) })}>Xóa</Button>}</div></li>)}</ul><Pager filters={f} total={d.total} /></div>}</Loaded>
    </Page>
  );
}

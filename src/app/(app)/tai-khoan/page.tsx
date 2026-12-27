import type { Metadata } from "next";
import { createUserAction, grantAction, resetPasswordAction, revokeGrantAction, updateUserAction } from "@/app/actions";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "@/components/section-tabs";
import { Section } from "@/components/section";
import { Badge } from "@/components/ui/badge";
import { addDays, formatDateTime, formatDay, today, toDay } from "@/lib/dates";
import { requirePage } from "@/server/session";
import { listUsers } from "@/server/users";

export const metadata: Metadata = { title: "Tài khoản" };

type User = Awaited<ReturnType<typeof listUsers>>[number];
const summaryClass = "cursor-pointer py-2 text-sm font-medium text-primary underline-offset-4 hover:underline";

export default async function UsersPage() {
  const actor = await requirePage("users");
  const users = await listUsers(actor);
  return (
    <>
      <PageHeader title="Cài đặt">
        Quản lý được sửa mọi thứ. Người chỉ xem thấy phòng, người thuê và thống kê, không thấy giấy tờ, SĐT hay mã cửa.
      </PageHeader>
      <SettingsTabs actor={actor} active="tai-khoan" />
      <div className="space-y-5">
        {users.map((u) => (
          <UserCard key={u.id} user={u} isSelf={u.id === actor.id} />
        ))}
        <Section title="Thêm tài khoản">
          <ActionForm action={createUserAction} resetOnSuccess>
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
              <TextField name="username" label="Tên đăng nhập" hint="Chữ không dấu và số." autoCapitalize="none" autoComplete="off" required />
              <TextField name="fullName" label="Họ tên" autoComplete="off" required />
              <SelectField name="role" label="Quyền" defaultValue="VIEWER">
                <option value="VIEWER">Chỉ xem</option>
                <option value="ADMIN">Quản lý</option>
              </SelectField>
            </div>
            <SubmitButton className="mt-2">Thêm tài khoản</SubmitButton>
          </ActionForm>
        </Section>
      </div>
    </>
  );
}

function UserCard({ user, isSelf }: { user: User; isSelf: boolean }) {
  const now = new Date();
  const locked = user.lockedUntil && user.lockedUntil > now;
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">{user.fullName}</h2>
        <span className="text-sm text-muted-foreground">{user.username}</span>
        <Badge variant={user.role === "ADMIN" ? "default" : "secondary"}>{user.role === "ADMIN" ? "Quản lý" : "Chỉ xem"}</Badge>
        {isSelf && <Badge variant="outline">Bạn</Badge>}
        {!user.isActive && <Badge variant="destructive">Đã khóa</Badge>}
        {locked && <Badge variant="destructive">Tạm khóa do nhập sai</Badge>}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {user.lastLoginAt ? `Đăng nhập gần nhất ${formatDateTime(user.lastLoginAt)}` : "Chưa đăng nhập lần nào"}
        {user.mustChangePassword && " · Chưa đổi mật khẩu tạm"}
      </p>

      {user.role === "VIEWER" &&
        user.grants.map((g) => (
          <div key={g.id} className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            <p>
              {g.startsAt <= now ? "Đang được ủy quyền" : "Sẽ được ủy quyền"} từ {formatDay(toDay(g.startsAt))} đến hết{" "}
              {formatDay(addDays(toDay(g.endsAt), -1))}.
            </p>
            <ActionForm action={revokeGrantAction} confirmText={`Thu lại ủy quyền của ${user.fullName}?`} className="mt-2">
              <input type="hidden" name="id" value={g.id} />
              <SubmitButton size="sm" variant="outline">
                Thu lại
              </SubmitButton>
            </ActionForm>
          </div>
        ))}

      <div className="mt-2 divide-y">
        {user.role === "VIEWER" && user.isActive && (
          <details>
            <summary className={summaryClass}>Ủy quyền tạm thời</summary>
            <ActionForm action={grantAction} className="pb-3">
              <p className="mb-3 max-w-prose text-sm text-muted-foreground">
                Người này sẽ được nhận/trả phòng, thu tiền, xem giấy tờ và khai báo khách. Không đổi được cấu hình, tài khoản ngân hàng hay sao lưu.
              </p>
              <input type="hidden" name="userId" value={user.id} />
              <div className="grid max-w-md grid-cols-2 gap-4">
                <TextField name="from" label="Từ ngày" type="date" defaultValue={today()} required />
                <TextField name="to" label="Đến hết ngày" type="date" min={today()} required />
              </div>
              <SubmitButton>Ủy quyền</SubmitButton>
            </ActionForm>
          </details>
        )}
        <details>
          <summary className={summaryClass}>Sửa tài khoản</summary>
          <ActionForm key={user.version} action={updateUserAction} className="pb-3">
            <input type="hidden" name="id" value={user.id} />
            <input type="hidden" name="version" value={user.version} />
            <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
              <TextField name="fullName" label="Họ tên" defaultValue={user.fullName} required />
              <SelectField name="role" label="Quyền" defaultValue={user.role}>
                <option value="VIEWER">Chỉ xem</option>
                <option value="ADMIN">Quản lý</option>
              </SelectField>
              <SelectField name="isActive" label="Trạng thái" defaultValue={user.isActive ? "1" : "0"}>
                <option value="1">Đang hoạt động</option>
                <option value="0">Khóa, không đăng nhập được</option>
              </SelectField>
            </div>
            <SubmitButton>Lưu</SubmitButton>
          </ActionForm>
        </details>
        {!isSelf && (
          <details>
            <summary className={summaryClass}>Đặt lại mật khẩu</summary>
            <ActionForm action={resetPasswordAction} confirmText={`Đặt lại mật khẩu của ${user.fullName}?`} className="pb-3">
              <p className="mb-3 text-sm text-muted-foreground">Người này bị đăng xuất và phải đổi mật khẩu ở lần đăng nhập sau.</p>
              <input type="hidden" name="id" value={user.id} />
              <SubmitButton variant="outline">Tạo mật khẩu tạm</SubmitButton>
            </ActionForm>
          </details>
        )}
      </div>
    </section>
  );
}

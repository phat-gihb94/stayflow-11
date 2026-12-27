import Link from "next/link";
import { logoutAction } from "@/app/actions";
import { Nav, type NavPermission } from "@/components/nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { addDays, formatDay, toDay } from "@/lib/dates";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { requirePage } from "@/server/session";
import { getSettingRow } from "@/server/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePage("view");
  const { propertyName } = await getSettingRow();
  const allowed = (["view", "operate", "settings"] as NavPermission[]).filter((p) => can(actor, p));
  return (
    <div className="print:block! md:grid md:min-h-dvh md:grid-cols-[14rem_minmax(0,1fr)]">
      <aside className="hidden border-r bg-card p-4 md:block print:hidden!">
        <div className="sticky top-4">
          <p className="mb-6 px-3 text-lg font-semibold tracking-tight text-primary">{propertyName}</p>
          <Nav allowed={allowed} variant="side" />
        </div>
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2.5 md:px-8 print:hidden">
          <p className="truncate font-semibold text-primary md:hidden">{propertyName}</p>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <Link href="/doi-mat-khau" className="truncate py-2 text-sm underline-offset-4 hover:underline" title="Đổi mật khẩu">
              {actor.fullName}
            </Link>
            <Badge variant="secondary">{ROLE_LABEL[actor.effectiveRole]}</Badge>
            <form action={logoutAction}>
              <Button type="submit" variant="ghost" size="sm">
                Đăng xuất
              </Button>
            </form>
          </div>
        </header>
        {actor.grantEndsAt && (
          <p className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950 md:px-8 print:hidden">
            Bạn đang được ủy quyền vận hành đến hết ngày {formatDay(addDays(toDay(actor.grantEndsAt), -1))}. Mọi thao tác đều được ghi lại.
          </p>
        )}
        <main className="mx-auto max-w-5xl has-[[data-wide]]:max-w-7xl px-4 pt-5 pb-28 md:px-8 md:pt-8 md:pb-12">{children}</main>
      </div>
      <Nav allowed={allowed} variant="bottom" />
    </div>
  );
}

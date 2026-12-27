import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { SettingsTabs } from "@/components/section-tabs";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/dates";
import { listAudit } from "@/server/audit";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Nhật ký" };

export default async function AuditPage({ searchParams }: PageProps<"/nhat-ky">) {
  const actor = await requirePage("audit");
  const before = Number((await searchParams).truoc) || undefined;
  const { entries, nextBefore } = await listAudit(actor, before);
  return (
    <>
      <PageHeader title="Cài đặt">Ai đã làm gì, lúc nào. Không ai sửa hay xóa được từ trong app.</PageHeader>
      <SettingsTabs actor={actor} active="nhat-ky" />
      <ul className="divide-y rounded-xl border bg-card">
        {entries.map((e) => (
          <li key={e.id} className="px-4 py-2.5 text-sm">
            <p>{e.summary}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="tabular-nums">{formatDateTime(e.createdAt)}</span>
              <span>{e.user?.fullName ?? "Hệ thống"}</span>
              {e.viaGrant && <Badge variant="outline">Theo ủy quyền</Badge>}
            </p>
          </li>
        ))}
        {entries.length === 0 && <li className="px-4 py-6 text-sm text-muted-foreground">Chưa có thao tác nào.</li>}
      </ul>
      {nextBefore && (
        <Link href={{ query: { truoc: nextBefore } }} className="mt-4 inline-block py-2 text-sm font-medium text-primary underline-offset-4 hover:underline">
          Xem cũ hơn
        </Link>
      )}
    </>
  );
}

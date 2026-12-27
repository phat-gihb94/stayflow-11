import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { markCleanAction, markDirtyAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PageHeader } from "@/components/page-header";
import { CareTabs } from "@/components/section-tabs";
import { buttonVariants } from "@/components/ui/button";
import { jobState } from "@/lib/assets";
import { formatDateTime } from "@/lib/dates";
import { listCleaning } from "@/server/rooms";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Dọn phòng" };

export default async function CleaningPage() {
  const actor = await requirePage("operate");
  const rooms = await listCleaning(actor);
  const arriving = (r: (typeof rooms)[number]) => r.bookings.some((b) => b.status === "CONFIRMED");
  // Phòng có khách sắp vào hôm nay được dọn trước.
  const dirty = rooms.filter((r) => r.cleanStatus === "DIRTY").sort((a, b) => Number(arriving(b)) - Number(arriving(a)));
  const clean = rooms.filter((r) => r.cleanStatus === "CLEAN");
  return (
    <>
      <PageHeader title="Dọn phòng & bảo trì">{dirty.length ? `${dirty.length} phòng chờ dọn.` : "Không còn phòng nào chờ dọn."}</PageHeader>
      <CareTabs actor={actor} active="don-phong" />
      <ul className="grid gap-3 sm:grid-cols-2">
        {dirty.map((r) => (
          <li key={r.id} className="rounded-xl border border-amber-300 bg-amber-50 p-4">
            <p className="text-2xl font-semibold">{r.roomNumber}</p>
            <p className="mt-0.5 text-sm">
              {arriving(r) ? <strong>Có khách nhận phòng hôm nay</strong> : r.bookings.some((b) => b.status === "CHECKED_IN") ? "Khách đang ở" : "Phòng trống"}
            </p>
            <Broken jobs={r.maintenances} />
            <ActionForm action={markCleanAction} className="mt-3">
              <input type="hidden" name="id" value={r.id} />
              <SubmitButton className="h-12 w-full text-base md:h-12">Đã dọn xong</SubmitButton>
            </ActionForm>
            <ReportLink roomId={r.id} roomNumber={r.roomNumber} className="mt-2 h-10 w-full bg-card" />
          </li>
        ))}
      </ul>
      <h2 className="mt-7 mb-3 font-semibold">Phòng sạch</h2>
      <ul className="divide-y rounded-xl border bg-card">
        {clean.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 p-3">
            <div className="min-w-0">
              <p className="font-medium">{r.roomNumber}</p>
              <p className="truncate text-xs text-muted-foreground">
                {r.cleaningLogs[0] ? `Dọn ${formatDateTime(r.cleaningLogs[0].cleanedAt)}, ${r.cleaningLogs[0].user.fullName}` : "Chưa có lần dọn nào được ghi"}
              </p>
              <Broken jobs={r.maintenances} />
            </div>
            <div className="flex shrink-0 gap-2">
              <ReportLink roomId={r.id} roomNumber={r.roomNumber} />
              <ActionForm action={markDirtyAction}>
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton variant="outline" size="sm">
                  Cần dọn
                </SubmitButton>
              </ActionForm>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Đồ đang hỏng hoặc tới hạn bảo trì của phòng, để người dọn biết luôn. */
function Broken({ jobs }: { jobs: { id: number; equipment: string; nextDueDate: string | null; assetIssue: { kind: "DAMAGED" | "LOST" } | null }[] }) {
  if (jobs.length === 0) return null;
  return (
    <p className="mt-1.5 flex items-start gap-1.5 text-sm font-medium text-red-800">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {jobs.map((j) => `${j.nextDueDate ? "Tới hạn bảo trì" : jobState(j.assetIssue).short}: ${j.equipment}`).join(". ")}.{" "}
        <Link href="/bao-tri" className="underline underline-offset-4">
          Xem
        </Link>
      </span>
    </p>
  );
}

function ReportLink({ roomId, roomNumber, className }: { roomId: number; roomNumber: string; className?: string }) {
  return (
    <Link href={`/bao-tri?phong=${roomId}`} aria-label={`Báo hỏng ở ${roomNumber}`} className={buttonVariants({ variant: "outline", size: "sm", className })}>
      Báo hỏng
    </Link>
  );
}

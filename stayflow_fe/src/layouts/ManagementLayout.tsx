import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AppSidebar } from "@/components/app-sidebar";
import { ErrorBoundary } from "@/components/error-boundary";
import { VnClock } from "@/components/vn-clock";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { nav } from "@/data/nav";
import { useApi } from "@/features/useApi";
import { dateTime } from "@/lib/format";
import type { PublicInfo } from "@/types";

export default function ManagementLayout() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const name = useApi<PublicInfo>("/public/property").data?.name;
  const group = nav.find((g) => g.items.some((i) => i.url !== "/manage" && pathname.startsWith(i.url)));
  return (
    <SidebarProvider defaultOpen={!document.cookie.includes("sidebar_state=false")}>
      <AppSidebar />
      <SidebarInset className="min-w-0">
        <div className="no-print flex h-12 shrink-0 items-center gap-3 border-b px-4 text-sm text-muted-foreground"><SidebarTrigger aria-label="Mở hoặc đóng menu" className="md:hidden" />{group?.title || name}<span className="ml-auto" /><VnClock />
          {user?.grant_role && <span className="truncate rounded-full bg-[var(--st-dirty-bg)] px-3 py-1 text-xs text-foreground">Đang được ủy quyền {user.grant_role} tới {dateTime(user.grant_ends_at)}</span>}
        </div>
        <ErrorBoundary key={pathname}><Suspense fallback={<div className="space-y-4 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64" /></div>}><Outlet /></Suspense></ErrorBoundary>
      </SidebarInset>
    </SidebarProvider>
  );
}

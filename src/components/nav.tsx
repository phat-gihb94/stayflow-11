"use client";

import { DatabaseBackup, LayoutGrid, ScrollText, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Tổng quan", icon: LayoutGrid, permission: "view" },
  { href: "/cau-hinh", label: "Cấu hình", icon: Settings, permission: "settings" },
  { href: "/tai-khoan", label: "Tài khoản", icon: Users, permission: "users" },
  { href: "/sao-luu", label: "Sao lưu", icon: DatabaseBackup, permission: "backup" },
  { href: "/nhat-ky", label: "Nhật ký", icon: ScrollText, permission: "audit" },
] as const;

export type NavPermission = (typeof ITEMS)[number]["permission"];

export function Nav({ allowed, variant }: { allowed: NavPermission[]; variant: "side" | "bottom" }) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => allowed.includes(i.permission));
  if (variant === "bottom" && items.length < 2) return null;
  return (
    <nav
      aria-label="Chính"
      className={
        variant === "side"
          ? "space-y-1"
          : "fixed inset-x-0 bottom-0 z-10 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      }
    >
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              variant === "side"
                ? "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium"
                : "flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium",
              active ? "text-primary" : "text-muted-foreground hover:text-foreground",
              active && variant === "side" && "bg-primary/10",
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

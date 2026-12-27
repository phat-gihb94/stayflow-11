"use client";

import { BedDouble, BrushCleaning, CalendarDays, ChartColumn, DatabaseBackup, DoorOpen, FileCheck, HandCoins, IdCard, LayoutGrid, Menu, NotebookPen, Receipt, ScrollText, Settings, UserCog, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/", label: "Tổng quan", icon: LayoutGrid, permission: "view" },
  { href: "/lich", label: "Lịch phòng", icon: CalendarDays, permission: "view" },
  { href: "/dat-phong", label: "Đặt phòng", icon: BedDouble, permission: "view" },
  { href: "/don-phong", label: "Dọn phòng", icon: BrushCleaning, permission: "operate" },
  { href: "/thu-tien", label: "Thu tiền", icon: HandCoins, permission: "operate" },
  { href: "/khach", label: "Khách", icon: Users, permission: "operate" },
  { href: "/khai-bao", label: "Khai báo", icon: FileCheck, permission: "operate" },
  { href: "/khach/tam-tru", label: "Hạn tạm trú", icon: IdCard, permission: "operate" },
  { href: "/khach/tham", label: "Người đến thăm", icon: NotebookPen, permission: "operate" },
  { href: "/chi-phi", label: "Chi phí", icon: Receipt, permission: "operate" },
  { href: "/bao-tri", label: "Bảo trì", icon: Wrench, permission: "operate" },
  { href: "/bao-cao", label: "Báo cáo", icon: ChartColumn, permission: "view" },
  { href: "/phong", label: "Phòng và giá", icon: DoorOpen, permission: "operate" },
  { href: "/cau-hinh", label: "Cấu hình", icon: Settings, permission: "settings" },
  { href: "/tai-khoan", label: "Tài khoản", icon: UserCog, permission: "users" },
  { href: "/sao-luu", label: "Sao lưu", icon: DatabaseBackup, permission: "backup" },
  { href: "/nhat-ky", label: "Nhật ký", icon: ScrollText, permission: "audit" },
] as const;

export type NavPermission = (typeof ITEMS)[number]["permission"];
const BOTTOM = 4;
const under = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
/** Mục khớp dài nhất: ở /khach/tham thì chỉ sáng "Người đến thăm", không sáng "Khách". */
const isActive = (pathname: string, href: string) => under(pathname, href) && !ITEMS.some((i) => i.href.length > href.length && under(pathname, i.href));
const bottomClass = "flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium";

export function Nav({ allowed, variant }: { allowed: NavPermission[]; variant: "side" | "bottom" }) {
  const pathname = usePathname();
  const items = ITEMS.filter((i) => allowed.includes(i.permission));
  return variant === "side" ? (
    <nav aria-label="Chính" className="space-y-1">
      <SideLinks items={items} pathname={pathname} />
    </nav>
  ) : (
    <BottomNav items={items} pathname={pathname} />
  );
}

type Items = readonly (typeof ITEMS)[number][];

function SideLinks({ items, pathname, onNavigate }: { items: Items; pathname: string; onNavigate?: () => void }) {
  return items.map(({ href, label, icon: Icon }) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium",
          active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
        )}
      >
        <Icon className="size-5 shrink-0" aria-hidden />
        {label}
      </Link>
    );
  });
}

/** Điện thoại: 4 mục dùng hằng ngày, phần còn lại nằm trong "Thêm". */
function BottomNav({ items, pathname }: { items: Items; pathname: string }) {
  const [open, setOpen] = useState(false);
  const main = items.slice(0, BOTTOM);
  const more = items.slice(BOTTOM);
  return (
    <div className="md:hidden print:hidden">
      {open && (
        <>
          <button type="button" aria-label="Đóng" onClick={() => setOpen(false)} className="fixed inset-0 z-10 bg-black/30" />
          <nav aria-label="Mục khác" className="fixed inset-x-0 bottom-0 z-20 grid max-h-dvh grid-cols-2 gap-1 overflow-y-auto rounded-t-2xl border-t bg-card p-3 pb-[calc(5rem+env(safe-area-inset-bottom))]">
            <SideLinks items={more} pathname={pathname} onNavigate={() => setOpen(false)} />
          </nav>
        </>
      )}
      <nav aria-label="Chính" className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-card pb-[env(safe-area-inset-bottom)]">
        {main.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(bottomClass, active ? "text-primary" : "text-muted-foreground")}
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              <span className="truncate">{label}</span>
            </Link>
          );
        })}
        {more.length > 0 && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className={cn(bottomClass, open || more.some((i) => isActive(pathname, i.href)) ? "text-primary" : "text-muted-foreground")}
          >
            <Menu className="size-5 shrink-0" aria-hidden />
            Thêm
          </button>
        )}
      </nav>
    </div>
  );
}

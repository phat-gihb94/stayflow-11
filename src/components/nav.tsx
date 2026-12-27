"use client";

import { BedDouble, BrushCleaning, CalendarDays, ChartColumn, DoorOpen, FileCheck, HandCoins, LayoutGrid, Menu, Settings, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  /** Tên ngắn cho thanh dưới của điện thoại. */
  short?: string;
  icon: typeof LayoutGrid;
  permission: "view" | "operate" | "settings";
  /** Địa chỉ của các tab khác cùng nằm trong mục này. */
  also?: string[];
};

/** Bốn mục đầu nằm sẵn ở thanh dưới của điện thoại. */
const ITEMS: Item[] = [
  { href: "/", label: "Tổng quan", icon: LayoutGrid, permission: "view" },
  { href: "/lich", label: "Lịch phòng", icon: CalendarDays, permission: "view" },
  { href: "/dat-phong", label: "Đặt phòng", icon: BedDouble, permission: "view" },
  { href: "/don-phong", label: "Dọn phòng & bảo trì", short: "Dọn & sửa", icon: BrushCleaning, permission: "operate", also: ["/bao-tri"] },
  { href: "/khach", label: "Khách", icon: Users, permission: "operate" },
  { href: "/khai-bao", label: "Khai báo & tạm trú", icon: FileCheck, permission: "operate", also: ["/khach/tam-tru"] },
  { href: "/thu-tien", label: "Thu chi", icon: HandCoins, permission: "operate", also: ["/chi-phi"] },
  { href: "/bao-cao", label: "Báo cáo", icon: ChartColumn, permission: "view" },
  { href: "/phong", label: "Phòng và giá", icon: DoorOpen, permission: "operate" },
  { href: "/cau-hinh", label: "Cài đặt", icon: Settings, permission: "settings", also: ["/tai-khoan", "/sao-luu", "/nhat-ky"] },
];

export type NavPermission = Item["permission"];
const BOTTOM = 4;
const PATHS = ITEMS.flatMap((i) => [i.href, ...(i.also ?? [])].map((path) => ({ path, href: i.href })));
const under = (pathname: string, path: string) => (path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`));
/** Địa chỉ khớp dài nhất: ở /khach/tam-tru thì sáng "Khai báo & tạm trú", không sáng "Khách". */
const activeHref = (pathname: string) => PATHS.filter((p) => under(pathname, p.path)).sort((a, b) => b.path.length - a.path.length)[0]?.href;
const isActive = (pathname: string, href: string) => activeHref(pathname) === href;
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

type Items = readonly Item[];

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
        {main.map(({ href, label, short, icon: Icon }) => {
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
              <span className="truncate">{short ?? label}</span>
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

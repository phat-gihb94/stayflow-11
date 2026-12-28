import { useState } from "react";
import { IconChevronDown, IconKey, IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconLogout, IconMoon, IconSelector, IconShieldLock, IconSun } from "@tabler/icons-react";
import { useTheme } from "next-themes";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar } from "@/components/ui/sidebar";
import { useAuth } from "@/contexts/AuthContext";
import { nav } from "@/data/nav";
import { useApi } from "@/features/useApi";
import { cn } from "@/lib/utils";
import type { PublicInfo } from "@/types";

const KEY = "stayflow-nav-closed";
const readClosed = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };

export function AppSidebar() {
  const { user, can, logout } = useAuth();
  const { pathname } = useLocation();
  const { setOpenMobile, isMobile, state, toggleSidebar } = useSidebar();
  const [closed, setClosed] = useState(readClosed);
  const small = state === "collapsed" && !isMobile;
  const toggle = (title: string) => setClosed((c) => { const n = c.includes(title) ? c.filter((x) => x !== title) : [...c, title]; localStorage.setItem(KEY, JSON.stringify(n)); return n; });
  const { resolvedTheme, setTheme } = useTheme();
  const navigate = useNavigate();
  const name = useApi<PublicInfo>("/public/property").data?.name;
  const active = (url: string) => (url === "/manage" ? pathname === url : pathname === url || pathname.startsWith(`${url}/`));
  return (
    <Sidebar variant="inset" collapsible="icon" className="no-print">
      <SidebarHeader className={cn("flex-row items-center", small && "flex-col")}>
        <Link to="/manage" aria-label={name} className={cn("flex min-w-0 flex-1 items-center gap-2.5 py-2 font-semibold", !small && "px-2")}><img src="/icon.svg" alt="" className="size-8 shrink-0 rounded-lg ring-1 ring-white/20" />{!small && <span className="min-w-0 truncate text-base">{name}</span>}</Link>
        {!isMobile && <button type="button" onClick={toggleSidebar} aria-label={small ? "Mở rộng menu" : "Thu gọn menu"} title={small ? "Mở rộng menu (Ctrl+B)" : "Thu gọn menu (Ctrl+B)"} className="flex size-8 shrink-0 items-center justify-center rounded-md text-sidebar-foreground/70 outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring">{small ? <IconLayoutSidebarLeftExpand className="size-5" /> : <IconLayoutSidebarLeftCollapse className="size-5" />}</button>}
      </SidebarHeader>
      <SidebarContent className="gap-0 [scrollbar-width:none] group-data-[collapsible=icon]:overflow-y-auto [&::-webkit-scrollbar]:hidden">
        {nav.map((g) => {
          const items = g.items.filter((i) => !i.permission || can(i.permission));
          const open = small || !g.title || !closed.includes(g.title);
          const here = items.some((i) => active(i.url));
          return items.length > 0 && (
            <SidebarGroup key={g.title} className="py-1">
              {g.title && !small && <SidebarGroupLabel asChild className="h-7 text-sidebar-foreground/65 hover:text-sidebar-foreground"><button type="button" aria-expanded={open} onClick={() => toggle(g.title)} className="w-full justify-between">{g.title}<span className="flex items-center gap-1.5">{!open && here && <i className="size-1.5 rounded-full bg-sidebar-primary" />}<IconChevronDown className={cn("transition-transform", !open && "-rotate-90")} /></span></button></SidebarGroupLabel>}
              <SidebarGroupContent hidden={!open}><SidebarMenu>{items.map((i) => (
                <SidebarMenuItem key={i.url}><SidebarMenuButton asChild tooltip={i.title} isActive={active(i.url)} className="data-[active=true]:font-semibold data-[active=true]:[&>svg]:text-sidebar-primary">
                  <NavLink to={i.url} onClick={() => setOpenMobile(false)} ref={(el) => { if (el && active(i.url)) el.scrollIntoView({ block: "nearest" }); }}><i.icon /><span>{i.title}</span>{i.soon && <span className="ml-auto rounded-full bg-sidebar-accent px-2 py-0.5 text-[0.7rem] text-sidebar-foreground/80">Sắp có</span>}</NavLink>
                </SidebarMenuButton></SidebarMenuItem>))}
              </SidebarMenu></SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu><SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <SidebarMenuButton size="lg"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary font-semibold text-sidebar-primary-foreground">{user?.full_name.trim().split(" ").pop()?.[0]?.toUpperCase()}</span>
                <span className="grid flex-1 text-left leading-tight"><span className="truncate font-medium">{user?.full_name}</span><span className="truncate text-xs text-sidebar-foreground/70">{user?.role_name}{user?.grant_role && ` + ${user.grant_role}`}</span></span><IconSelector className="ml-auto" /></SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="w-56">
              <DropdownMenuLabel className="font-normal text-muted-foreground">{user?.username}</DropdownMenuLabel><DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>{resolvedTheme === "dark" ? <IconSun /> : <IconMoon />}{resolvedTheme === "dark" ? "Giao diện sáng" : "Giao diện tối"}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate("/change-password")}><IconKey />Đổi mật khẩu</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate("/two-step")}><IconShieldLock />Đăng nhập hai bước</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void logout()}><IconLogout />Đăng xuất</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem></SidebarMenu>
      </SidebarFooter>
      <SidebarRail title="Thu gọn hoặc mở rộng menu" aria-label="Thu gọn hoặc mở rộng menu" />
    </Sidebar>
  );
}

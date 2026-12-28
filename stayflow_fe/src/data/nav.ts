import {
  IconArticle, IconBook2, IconHelpCircle, IconBrush, IconBuilding, IconBuildingBank, IconCalendarEvent, IconChartBar, IconClipboardList, IconDatabase, IconDoor, IconFileInvoice, IconFolder, IconGauge, IconHistory,
  IconBellRinging, IconDoorEnter, IconFileCheck, IconHourglass, IconId, IconInbox, IconLanguage, IconListDetails, IconMessage2, IconPackage, IconReceipt, IconReceiptTax, IconSettings, IconShieldLock, IconTool, IconUserCog, IconUsers, IconWorld, type Icon,
} from "@tabler/icons-react";
import type { Tone } from "@/lib/labels";

export interface NavItem { title: string; url: string; icon: Icon; permission?: string; soon?: boolean }
export const nav: { title: string; tone: Tone; items: NavItem[] }[] = [
  { title: "", tone: "ready", items: [{ title: "Tổng quan", url: "/manage", icon: IconGauge, permission: "dashboard:view" }] },
  { title: "Phòng", tone: "occupied", items: [
    { title: "Sơ đồ tòa nhà", url: "/manage/building", icon: IconBuilding, permission: "rooms:view" },
    { title: "Lịch phòng", url: "/manage/calendar", icon: IconCalendarEvent, permission: "bookings:view" },
    { title: "Đặt phòng", url: "/manage/bookings", icon: IconClipboardList, permission: "bookings:view" },
    { title: "Yêu cầu đặt phòng", url: "/manage/requests", icon: IconInbox, permission: "bookings:view" },
    { title: "Dọn phòng", url: "/manage/housekeeping", icon: IconBrush, permission: "rooms:view" },
    { title: "Phòng và giá", url: "/manage/rooms", icon: IconDoor, permission: "rooms:view" },
    { title: "Bảo trì", url: "/manage/maintenance", icon: IconTool, permission: "maintenance:view" },
  ] },
  { title: "Khách", tone: "violet", items: [
    { title: "Khách lưu trú", url: "/manage/guests", icon: IconUsers, permission: "guests:view" },
    { title: "Người đến thăm", url: "/manage/visitors", icon: IconDoorEnter, permission: "guests:sensitive" },
    { title: "Lịch sử khách", url: "/manage/history", icon: IconHistory, permission: "guests:view" },
    { title: "Khai báo lưu trú", url: "/manage/declarations", icon: IconId, permission: "guests:view" },
    { title: "Hạn tạm trú", url: "/manage/permits", icon: IconHourglass, permission: "guests:sensitive" },
    { title: "Yêu cầu dữ liệu", url: "/manage/data-requests", icon: IconFileCheck, permission: "guests:sensitive" },
  ] },
  { title: "Tiền và hàng", tone: "dirty", items: [
    { title: "Hóa đơn", url: "/manage/invoices", icon: IconFileInvoice, permission: "invoices:view" },
    { title: "Chốt tháng", url: "/manage/monthly", icon: IconBuildingBank, permission: "invoices:create" },
    { title: "Chi phí", url: "/manage/expenses", icon: IconReceipt, permission: "expenses:view" },
    { title: "Kho", url: "/manage/inventory", icon: IconPackage, permission: "inventory:view" },
    { title: "Dịch vụ", url: "/manage/services", icon: IconBellRinging, permission: "bookings:view" },
    { title: "Báo cáo", url: "/manage/reports", icon: IconChartBar, permission: "reports:view" },
    { title: "Tờ khai thuế", url: "/manage/tax-form", icon: IconReceiptTax, permission: "tax:manage" },
    { title: "Hồ sơ cho cơ quan", url: "/manage/documents", icon: IconFolder, permission: "reports:view" },
  ] },
  { title: "Trang web", tone: "ready", items: [
    { title: "Trang giới thiệu", url: "/manage/site", icon: IconWorld, permission: "settings:manage" },
    { title: "Câu hỏi hay gặp", url: "/manage/faqs", icon: IconHelpCircle, permission: "settings:manage" },
    { title: "Blog", url: "/manage/blog", icon: IconArticle, permission: "settings:manage" },
    { title: "Bản dịch", url: "/manage/translations", icon: IconLanguage, permission: "settings:manage" },
  ] },
  { title: "Hệ thống", tone: "teal", items: [
    { title: "Tài khoản", url: "/manage/users", icon: IconUserCog, permission: "users:manage" },
    { title: "Vai trò và quyền", url: "/manage/roles", icon: IconShieldLock, permission: "roles:manage" },
    { title: "Cấu hình", url: "/manage/settings", icon: IconSettings, permission: "settings:manage" },
    { title: "Danh mục", url: "/manage/catalog", icon: IconListDetails, permission: "settings:manage" },
    { title: "Gửi khách", url: "/manage/guest-messages", icon: IconMessage2, permission: "settings:manage" },
    { title: "Sao lưu", url: "/manage/backups", icon: IconDatabase, permission: "backup:manage" },
    { title: "Nhật ký", url: "/manage/audit", icon: IconHistory, permission: "audit:view" },
    { title: "Hướng dẫn", url: "/manage/guide", icon: IconBook2 },
  ] },
];

/** Mục menu của đường dẫn đang mở, cả khi đang ở trang con như /manage/rooms/3. */
export function navOf(path: string) {
  let best: (NavItem & { tone: Tone }) | undefined;
  for (const g of nav) for (const i of g.items) if ((path === i.url || (i.url !== "/manage" && path.startsWith(`${i.url}/`))) && i.url.length > (best?.url.length ?? 0)) best = { ...i, tone: g.tone };
  return best;
}

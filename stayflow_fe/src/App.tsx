import { lazy, Suspense, type ComponentType } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import LandingPage from "@/pages/public/LandingPage";
import RoomPage from "@/pages/public/RoomPage";
import { langs, pageKeys, pagePath, type PageKey } from "@/lib/i18n";
import { RequireLogin, RequirePermission } from "@/routes/guards";

// Khách chỉ tải phần trang giới thiệu; phần quản lý tải riêng khi mở.
const ManagementLayout = lazy(() => import("@/layouts/ManagementLayout"));
const StayPage = lazy(() => import("@/pages/public/StayPage"));
const LoginPage = lazy(() => import("@/pages/public/AuthPages").then((m) => ({ default: m.LoginPage })));
const TwoStepPage = lazy(() => import("@/pages/public/AuthPages").then((m) => ({ default: m.TwoStepPage })));
const ChangePasswordPage = lazy(() => import("@/pages/public/AuthPages").then((m) => ({ default: m.ChangePasswordPage })));
const pages = import.meta.glob<{ default: ComponentType }>("./pages/manage/*.tsx");
const page = (name: string) => lazy(pages[`./pages/manage/${name}.tsx`]);

// [đường dẫn, tên file trong pages/manage, quyền xem]
const routes: [string, ComponentType, string][] = [
  ["building", page("BuildingPage"), "rooms:view"],
  ["calendar", page("CalendarPage"), "bookings:view"],
  ["bookings", page("BookingsPage"), "bookings:view"],
  ["bookings/new", page("NewBookingPage"), "bookings:create"],
  ["bookings/:id", page("BookingPage"), "bookings:view"],
  ["requests", page("RequestsPage"), "bookings:view"],
  ["housekeeping", page("HousekeepingPage"), "rooms:view"],
  ["rooms", page("RoomsPage"), "rooms:view"],
  ["rooms/:id", page("RoomPage"), "rooms:view"],
  ["maintenance", page("MaintenancePage"), "maintenance:view"],
  ["guests", page("GuestsPage"), "guests:view"],
  ["guests/:id", page("GuestPage"), "guests:view"],
  ["declarations", page("DeclarationsPage"), "guests:view"],
  ["visitors", page("VisitorsPage"), "guests:sensitive"],
  ["history", page("StayHistoryPage"), "guests:view"],
  ["permits", page("PermitsPage"), "guests:sensitive"],
  ["data-requests", page("DataRequestsPage"), "guests:sensitive"],
  ["invoices", page("InvoicesPage"), "invoices:view"],
  ["invoices/:id", page("InvoicePage"), "invoices:view"],
  ["monthly", page("MonthlyPage"), "invoices:create"],
  ["expenses", page("ExpensesPage"), "expenses:view"],
  ["inventory", page("InventoryPage"), "inventory:view"],
  ["services", page("ServicesPage"), "bookings:view"],
  ["reports", page("ReportsPage"), "reports:view"],
  ["tax-form", page("TaxFormPage"), "tax:manage"],
  ["documents", page("DocumentsPage"), "reports:view"],
  ["users", page("UsersPage"), "users:manage"],
  ["roles", page("RolesPage"), "roles:manage"],
  ["settings", page("SettingsPage"), "settings:manage"],
  ["site", page("SitePage"), "settings:manage"],
  ["faqs", page("FaqsPage"), "settings:manage"],
  ["blog", page("PostsPage"), "settings:manage"],
  ["blog/:id", page("PostEditPage"), "settings:manage"],
  ["translations", page("TranslationsPage"), "settings:manage"],
  ["catalog", page("CatalogPage"), "settings:manage"],
  ["guest-messages", page("GuestMessagesPage"), "settings:manage"],
  ["backups", page("BackupsPage"), "backup:manage"],
  ["audit", page("AuditPage"), "audit:view"],
];
// Bản in: mở ở tab riêng, không có thanh bên.
const prints: [string, ComponentType, string][] = [
  ["invoice/:id", lazy(() => import("@/print/InvoicePrint")), "invoices:view"],
  ["receipt/:invoiceId/:paymentId", lazy(() => import("@/print/ReceiptPrint")), "invoices:view"],
  ["deposit/:bookingId/:depositId", lazy(() => import("@/print/DepositPrint")), "bookings:view"],
  ["settlement/:bookingId", lazy(() => import("@/print/SettlementPrint")), "bookings:view"],
  ["registration/:bookingId", lazy(() => import("@/print/RegistrationPrint")), "bookings:view"],
  ["handover/:bookingId", lazy(() => import("@/print/HandoverPrint")), "bookings:view"],
  ["contract/:id", lazy(() => import("@/print/ContractPrint")), "bookings:update"],
  ["addendum/:id", lazy(() => import("@/print/AddendumPrint")), "bookings:update"],
  ["confirmation/:bookingId", lazy(() => import("@/print/ConfirmPrint")), "bookings:update"],
  ["deposit-slip/:bookingId", lazy(() => import("@/print/DepositSlipPrint")), "payments:create"],
  ["privacy", lazy(() => import("@/print/PrivacyPrint")), "guests:view"],
  ["register", lazy(() => import("@/print/RegisterPrint")), "guests:view"],
  ["official-form", lazy(() => import("@/print/OfficialFormPrint")), "guests:declare"],
  ["report", lazy(() => import("@/print/ReportPrint")), "reports:view"],
  ["tax-form", lazy(() => import("@/print/TaxFormPrint")), "tax:manage"],
  ["cleaning", lazy(() => import("@/print/CleaningPrint")), "rooms:view"],
];
const GuidePage = page("GuidePage");
const HomePage = page("HomePage");

const publicPages: Record<PageKey, ComponentType> = { about: lazy(() => import("@/pages/public/AboutPage")), faq: lazy(() => import("@/pages/public/FaqPage")), blog: lazy(() => import("@/pages/public/BlogPage")) };
const PostPage = lazy(() => import("@/pages/public/PostPage"));

export default function App() {
  return (
    <Suspense>
    <Routes>
      <Route path="/" element={<LandingPage />} />
      {langs.slice(1).map((l) => <Route key={l} path={`/${l}`} element={<LandingPage />} />)}
      <Route path="/phong/:slug" element={<RoomPage />} />
      {langs.slice(1).map((l) => <Route key={l} path={`/${l}/rooms/:slug`} element={<RoomPage />} />)}
      {pageKeys.flatMap((key) => langs.map((l) => { const Page = publicPages[key]; return <Route key={l + key} path={pagePath(l, key)} element={<Page />} />; }))}
      {langs.map((l) => <Route key={`${l}post`} path={pagePath(l, "blog", ":slug")} element={<PostPage />} />)}
      <Route path="/stay" element={<StayPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/two-step" element={<RequireLogin><TwoStepPage /></RequireLogin>} />
      <Route path="/change-password" element={<RequireLogin><ChangePasswordPage /></RequireLogin>} />
      <Route path="/manage" element={<RequireLogin><ManagementLayout /></RequireLogin>}>
        {routes.map(([path, Component, code]) => <Route key={path} path={path} element={<RequirePermission code={code}><Component /></RequirePermission>} />)}
        <Route index element={<HomePage />} />
        <Route path="guide" element={<GuidePage />} />
      </Route>
      {prints.map(([path, Component, code]) => <Route key={path} path={`/print/${path}`} element={<RequireLogin><RequirePermission code={code}><Suspense><Component /></Suspense></RequirePermission></RequireLogin>} />)}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
  );
}

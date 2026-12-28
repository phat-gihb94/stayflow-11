import { lazy } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { nav } from "@/data/nav";

const DashboardPage = lazy(() => import("@/pages/manage/DashboardPage"));

/** Trang đầu sau khi đăng nhập. Ai không xem được Tổng quan, như nhân viên dọn phòng, vào thẳng mục đầu tiên họ được xem. */
export default function HomePage() {
  const { can } = useAuth();
  if (can("dashboard:view")) return <DashboardPage />;
  return <Navigate to={nav.flatMap((g) => g.items).find((i) => i.permission && can(i.permission))?.url ?? "/manage/guide"} replace />;
}

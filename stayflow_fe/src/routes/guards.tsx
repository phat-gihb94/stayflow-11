import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/page";
import { useAuth } from "@/contexts/AuthContext";

export function RequireLogin({ children }: { children: ReactNode }) {
  const { user, loading, error, reload } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return null;
  if (error) return <Empty action={<Button onClick={() => void reload()}>Thử lại</Button>}>{error}</Empty>;
  if (!user) return <Navigate to="/login" replace state={{ from: pathname + search }} />;
  if (user.must_change_password && pathname !== "/change-password") return <Navigate to="/change-password" replace />;
  return children;
}

// Chỉ để giao diện gọn. Máy chủ mới là nơi chặn thật.
export function RequirePermission({ code, children }: { code: string; children: ReactNode }) {
  const { can } = useAuth();
  return can(code) ? children : <Empty>Bạn không có quyền xem mục này. Hãy nhờ quản lý cấp quyền nếu cần.</Empty>;
}

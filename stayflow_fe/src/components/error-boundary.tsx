import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="flex flex-col items-center gap-4 p-16 text-center"><p>Màn hình này gặp lỗi khi hiển thị. Dữ liệu của bạn không bị ảnh hưởng.</p><Button onClick={() => window.location.reload()}>Tải lại trang</Button></div>;
  }
}

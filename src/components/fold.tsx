"use client";

import { useState } from "react";

/** Khối gập mở. Chỉ lấy `defaultOpen` lần đầu, để lưu xong không tự đóng lại khi người dùng còn đang xem. */
export function Fold({ defaultOpen = false, summary, children, className }: { defaultOpen?: boolean; summary: React.ReactNode; children: React.ReactNode; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details open={open} onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)} className={className}>
      <summary className="cursor-pointer py-3">{summary}</summary>
      {children}
    </details>
  );
}

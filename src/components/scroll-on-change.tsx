"use client";

import { useEffect, useRef } from "react";

/** Màn hình hẹp: chọn mục khác thì cuộn tới phần chi tiết nằm bên dưới. */
export function ScrollOnChange({ value, children, className }: { value: string; children: React.ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    if (window.matchMedia("(max-width: 1023px)").matches) box.current?.scrollIntoView({ block: "start" });
  }, [value]);
  return (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}

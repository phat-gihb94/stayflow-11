"use client";

import { useEffect, useRef } from "react";

const ASK = "Bạn đang sửa dở và chưa lưu. Bỏ các thay đổi này?";

/**
 * Hỏi lại khi còn thay đổi chưa lưu mà bấm sang trang khác, đóng trang,
 * hoặc gửi một form sẽ rời trang (form có ô mang `data-leaves`). Đồng ý bỏ thì gọi `onDrop`.
 */
export function useUnsavedGuard(isDirty: () => boolean, ask = ASK, onDrop?: () => void) {
  const latest = useRef({ isDirty, ask, onDrop });
  useEffect(() => {
    latest.current = { isDirty, ask, onDrop };
  });
  useEffect(() => {
    let dropped = false;
    const stop = (e: Event) => {
      const { isDirty, ask, onDrop } = latest.current;
      if (!isDirty()) return;
      if (window.confirm(ask)) {
        dropped = true;
        onDrop?.();
      } else {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Bắt ở window, pha capture, để chạy trước khi Next chuyển trang.
    const onClick = (e: MouseEvent) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      const link = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (link && link.getAttribute("target") !== "_blank" && !link.getAttribute("href")!.startsWith("#")) stop(e);
    };
    const onSubmit = (e: SubmitEvent) => {
      if (e.target instanceof Element && e.target.querySelector("[data-leaves]")) stop(e);
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!dropped && latest.current.isDirty()) e.preventDefault();
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("submit", onSubmit, true);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, []);
}

/** Đặt `key` theo phiên bản để lưu xong thì hết hỏi. */
export function UnsavedGuard({ children }: { children: React.ReactNode }) {
  const dirty = useRef(false);
  useUnsavedGuard(
    () => dirty.current,
    ASK,
    () => (dirty.current = false),
  );
  return <div onInput={() => (dirty.current = true)}>{children}</div>;
}

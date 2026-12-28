import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Thanh lưu dính đáy cho form dài. Đang có thay đổi chưa lưu thì trình duyệt hỏi lại trước khi đóng trang. */
export function SaveBar({ dirty, busy, error, label = "Lưu", onReset, onSave }: { dirty: boolean; busy: boolean; error?: string; label?: string; onReset: () => void; onSave?: () => void }) {
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
      <p role={error ? "alert" : "status"} className={error ? "mr-auto text-sm text-destructive" : "mr-auto text-sm text-muted-foreground"}>{error || (dirty ? "Có thay đổi chưa lưu." : "")}</p>
      {dirty && <Button type="button" variant="outline" disabled={busy} onClick={onReset}>Bỏ thay đổi</Button>}
      <Button type={onSave ? "button" : "submit"} disabled={busy || !dirty} onClick={onSave}>{busy ? "Đang lưu…" : label}</Button>
    </div>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import { IconCheck, IconRefresh } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const REST = 3000; // nghỉ chừng này giữa hai lần bấm

/**
 * Tải lại số liệu đang hiện trên màn hình. Trang, ô tìm và bộ lọc nằm trên địa chỉ trang nên giữ nguyên: đang ở trang 2 thì tải lại đúng trang 2.
 * Một nút cho cả trang, kể cả nhiều biểu đồ: các số cùng một thời điểm mới khớp nhau. Bấm liên tục cũng chỉ gọi máy chủ một lần.
 */
export function RefreshButton() {
  const client = useQueryClient();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => setState("idle"), REST);
    return () => clearTimeout(t);
  }, [state]);
  const refresh = async () => {
    if (state !== "idle") return;
    if (!navigator.onLine) return void toast.error("Máy đang mất mạng nên chưa tải lại được.");
    setState("busy");
    try { await client.refetchQueries({ type: "active" }, { cancelRefetch: false, throwOnError: true }); }
    catch (e) { toast.error((e as Error).message); }
    setState("done"); // lỗi cũng nghỉ, để không bấm dồn lúc máy chủ đang quá tải
  };
  return (
    <Button variant="outline" aria-disabled={state !== "idle"} onClick={() => void refresh()} title="Tải lại số liệu đang xem, giữ nguyên trang và bộ lọc" className="aria-disabled:cursor-default aria-disabled:opacity-60">
      {state === "done" ? <IconCheck /> : <IconRefresh className={cn(state === "busy" && "motion-safe:animate-spin")} />}
      <span className="max-sm:sr-only" aria-live="polite">{state === "busy" ? "Đang tải…" : state === "done" ? "Đã tải lại" : "Tải lại"}</span>
    </Button>
  );
}

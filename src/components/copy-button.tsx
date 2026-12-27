"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

export async function copy(value: string) {
  // Qua http://192.168... trình duyệt không cho dùng navigator.clipboard.
  if (window.isSecureContext && navigator.clipboard) return navigator.clipboard.writeText(value);
  const area = document.createElement("textarea");
  area.value = value;
  area.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copy");
}

export function CopyButton({ label, value }: { label: string; value: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await copy(value);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 1500);
      }}
      className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={state === "done" ? `Đã chép ${label}` : `Sao chép ${label}`}
      title={state === "failed" ? "Không chép được, hãy bôi đen để chép" : "Sao chép"}
    >
      {state === "done" ? <Check className="size-4 text-emerald-700" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

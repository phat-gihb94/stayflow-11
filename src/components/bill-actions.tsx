"use client";

import { Download, Printer } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Lưu phiếu thành ảnh để gửi khách qua Zalo, WhatsApp. Ảnh được tạo ngay trên máy đang dùng. */
export function BillActions({ targetId, fileName, printable = true }: { targetId: string; fileName: string; /** Tắt khi phiếu nằm chung trang với nội dung khác. */ printable?: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  async function save() {
    setState("busy");
    try {
      const { toBlob } = await import("html-to-image");
      const blob = await toBlob(document.getElementById(targetId)!, { pixelRatio: 2, backgroundColor: "#ffffff", skipFonts: true });
      if (!blob) throw new Error("blob");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${fileName}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setState("idle");
    } catch {
      setState("failed");
    }
  }
  return (
    <div className="mb-4 print:hidden">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant={printable ? "default" : "outline"} onClick={save} disabled={state === "busy"}>
          <Download className="size-4" aria-hidden />
          {state === "busy" ? "Đang tạo ảnh…" : "Lưu thành ảnh"}
        </Button>
        {printable && (
          <Button type="button" variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden />
            In
          </Button>
        )}
      </div>
      {state === "failed" && (
        <p role="alert" className="mt-2 text-sm text-red-800">
          Không tạo được ảnh. Hãy chụp màn hình phiếu bên dưới.
        </p>
      )}
    </div>
  );
}

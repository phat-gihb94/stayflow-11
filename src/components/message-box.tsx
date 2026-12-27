"use client";

import { useState } from "react";
import { copy } from "@/components/copy-button";
import { Button, buttonVariants } from "@/components/ui/button";

/** Lời nhắn soạn sẵn. App không tự gửi: chép sang Zalo, WhatsApp hoặc mở email. */
export function MessageBox({ label, message, email, subject, note = "", children }: { label: string; message: string; email: string; subject: string; note?: string; children?: React.ReactNode }) {
  const [text, setText] = useState(message);
  const [copied, setCopied] = useState("");
  // Windows bỏ qua đường dẫn mở thư dài quá 2.048 ký tự, và chữ có dấu chiếm nhiều chỗ.
  const head = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}`;
  const full = `${head}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`;
  const fits = full.length < 2000;
  return (
    <div className="space-y-2 pb-2">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">{label}</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={11} className="w-full rounded-lg border border-input bg-card px-2.5 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm" />
      </label>
      <div className="flex flex-wrap items-start gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            copy(text).then(
              () => setCopied("Đã chép. Dán vào Zalo, WhatsApp hoặc tin nhắn của khách."),
              () => setCopied("Không chép được, hãy bôi đen rồi chép."),
            )
          }
        >
          Sao chép
        </Button>
        {email && (
          <a
            href={fits ? full : head}
            onClick={() => {
              if (!fits) void copy(text).then(() => setCopied("Nội dung dài nên app đã chép sẵn. Dán vào thư vừa mở."), () => setCopied("Hãy chép nội dung ở trên rồi dán vào thư vừa mở."));
            }}
            className={buttonVariants({ variant: "outline" })}
          >
            Mở email
          </a>
        )}
        {children}
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {copied || note}
      </p>
    </div>
  );
}

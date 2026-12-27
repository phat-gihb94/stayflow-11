"use client";

import { useState } from "react";
import { markRemindedAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { copy } from "@/components/copy-button";
import { Button, buttonVariants } from "@/components/ui/button";

/** Lời nhắc soạn sẵn. App không tự gửi: chép sang Zalo, WhatsApp hoặc mở email. */
export function PermitReminder({ id, message, email }: { id: number; message: string; email: string }) {
  const [text, setText] = useState(message);
  const [copied, setCopied] = useState("");
  return (
    <div className="space-y-2 pb-2">
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">Lời nhắc gửi khách, sửa được</span>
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
          <a href={`mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Your permitted stay in Vietnam")}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`} className={buttonVariants({ variant: "outline" })}>
            Mở email
          </a>
        )}
        <ActionForm action={markRemindedAction}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton>Đã nhắc khách</SubmitButton>
        </ActionForm>
      </div>
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {copied || "App không tự gửi. Gửi xong hãy bấm Đã nhắc khách để app nhắc lại ở mốc sau."}
      </p>
    </div>
  );
}

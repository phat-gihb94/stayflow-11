"use client";

import { markRemindedAction } from "@/app/stay-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { MessageBox } from "@/components/message-box";

export function PermitReminder({ id, message, email }: { id: number; message: string; email: string }) {
  return (
    <MessageBox label="Lời nhắc gửi khách, sửa được" message={message} email={email} subject="Your permitted stay in Vietnam" note="App không tự gửi. Gửi xong hãy bấm Đã nhắc khách để app nhắc lại ở mốc sau.">
      <ActionForm action={markRemindedAction}>
        <input type="hidden" name="id" value={id} />
        <SubmitButton>Đã nhắc khách</SubmitButton>
      </ActionForm>
    </MessageBox>
  );
}

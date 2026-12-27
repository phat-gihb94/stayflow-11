"use client";

import { useRef, useState } from "react";
import { saveSlipAction } from "@/app/slip-actions";
import { ActionForm, SubmitButton, TextareaField, TextField } from "@/components/action-form";
import { ConfirmPaper } from "@/components/slip-paper";
import { Button } from "@/components/ui/button";
import { addDays } from "@/lib/dates";
import { buildSlip, DEFAULT_TEMPLATE, SAMPLE_RULES, TOKENS, type SlipTemplate } from "@/lib/slip";

type Props = {
  version: number;
  template: SlipTemplate;
  property: { name: string; address: string; phone: string };
  checkInTime: string;
  checkOutTime: string;
  day: string;
  images: { cover: string | null; logo: string | null };
};

/** Khách và số tiền giả, chỉ để xem trước cách trình bày. */
const sample = (p: Props, template: SlipTemplate) =>
  buildSlip({
    kind: "confirm",
    foreign: true,
    template,
    property: p.property,
    code: "SF-VIDU",
    guest: { name: "Khách Ví Dụ", phone: "", email: "", nationality: { vi: "", en: "" }, idLabel: { vi: "", en: "" }, idNumber: "" },
    others: ["Người đi cùng"],
    room: { number: "201", type: "Studio" },
    from: p.day,
    to: addDays(p.day, 2),
    checkInTime: p.checkInTime,
    checkOutTime: p.checkOutTime,
    actualCheckInAt: null,
    long: null,
    nights: [0, 1].map((i) => ({ date: addDays(p.day, i), price: 500_000 })),
    extras: [],
    total: 1_000_000,
    paid: 300_000,
    due: 700_000,
    keepMonths: 36,
    exportedAt: new Date(0),
    exportedBy: "",
  });

export function SlipEditor(p: Props) {
  const start: SlipTemplate = {
    ...p.template,
    titleVi: p.template.titleVi || DEFAULT_TEMPLATE.titleVi,
    titleEn: p.template.titleEn || DEFAULT_TEMPLATE.titleEn,
    greetingVi: p.template.greetingVi || DEFAULT_TEMPLATE.greetingVi,
    greetingEn: p.template.greetingEn || DEFAULT_TEMPLATE.greetingEn,
    closingVi: p.template.closingVi || DEFAULT_TEMPLATE.closingVi,
    closingEn: p.template.closingEn || DEFAULT_TEMPLATE.closingEn,
    privacyVi: p.template.privacyVi || DEFAULT_TEMPLATE.privacyVi,
    privacyEn: p.template.privacyEn || DEFAULT_TEMPLATE.privacyEn,
  };
  const [t, setT] = useState(start);
  const last = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const form = useRef<HTMLDivElement>(null);
  const field = (key: keyof SlipTemplate, name: string) => ({
    name,
    value: t[key],
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement> & React.ChangeEvent<HTMLInputElement>) => {
      const { value } = e.target;
      setT((old) => ({ ...old, [key]: value }));
    },
  });
  /** Các ô chèn được mục tự điền thì nhớ lại con trỏ khi rời ô. */
  const withTokens = (key: keyof SlipTemplate, name: string) => ({
    ...field(key, name),
    "data-key": key,
    onFocus: (e: React.FocusEvent<HTMLTextAreaElement> & React.FocusEvent<HTMLInputElement>) => {
      last.current = e.target;
    },
  });
  function insert(token: string) {
    // Chưa bấm vào ô nào thì chèn vào cuối lời chào.
    const el = last.current ?? form.current?.querySelector<HTMLTextAreaElement>('[data-key="greetingVi"]');
    if (!el) return;
    const key = el.dataset.key as keyof SlipTemplate;
    const [from, to] = [el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length];
    const text = `{${token}}`;
    const next = el.value.slice(0, from) + text + el.value.slice(to);
    setT((old) => ({ ...old, [key]: next }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from + text.length, from + text.length);
    });
  }
  return (
    <div ref={form} className="grid items-start gap-6 lg:grid-cols-2">
      <ActionForm action={saveSlipAction} className="min-w-0 space-y-2">
        <input type="hidden" name="version" value={p.version} />
        <div className="sticky top-0 z-10 -mx-1 border-b bg-card px-1 pt-1 pb-2">
          <p className="mb-1.5 text-xs text-muted-foreground">Bấm vào ô tiêu đề, lời chào hoặc lời kết, rồi chọn mục để app tự điền theo từng booking:</p>
          <div className="flex flex-wrap gap-1.5">
            {TOKENS.map((token) => (
              <Button key={token} type="button" variant="outline" size="sm" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(token)}>
                {token}
              </Button>
            ))}
          </div>
        </div>
        <TextField label="Tiêu đề" maxLength={100} autoComplete="off" {...withTokens("titleVi", "confirmTitleVi")} />
        <TextField label="Tiêu đề tiếng Anh" maxLength={100} autoComplete="off" {...withTokens("titleEn", "confirmTitleEn")} />
        <TextareaField label="Lời chào" rows={5} {...withTokens("greetingVi", "confirmGreetingVi")} />
        <TextareaField label="Lời chào tiếng Anh" rows={5} {...withTokens("greetingEn", "confirmGreetingEn")} />
        <TextareaField label="Lời kết" {...withTokens("closingVi", "confirmClosingVi")} />
        <TextareaField label="Lời kết tiếng Anh" {...withTokens("closingEn", "confirmClosingEn")} />
        <TextareaField label="Chính sách hủy" hint="Mỗi dòng một ý. Để trống thì không in." rows={4} {...field("cancelPolicyVi", "cancelPolicyVi")} />
        <TextareaField label="Chính sách hủy tiếng Anh" rows={4} {...field("cancelPolicyEn", "cancelPolicyEn")} />
        {!t.houseRulesVi && !t.houseRulesEn && (
          <p className="text-sm text-muted-foreground">
            <Button type="button" variant="outline" size="sm" className="mr-2" onClick={() => setT((old) => ({ ...old, houseRulesVi: SAMPLE_RULES.vi, houseRulesEn: SAMPLE_RULES.en }))}>
              Điền nội quy mẫu
            </Button>
            rồi sửa lại cho đúng nhà mình.
          </p>
        )}
        <TextareaField label="Nội quy" hint="Mỗi dòng một ý. Để trống thì không in. Dòng 1 tiếng Việt đi cùng dòng 1 tiếng Anh." rows={7} {...field("houseRulesVi", "houseRulesVi")} />
        <TextareaField label="Nội quy tiếng Anh" rows={7} {...field("houseRulesEn", "houseRulesEn")} />
        <TextareaField
          label="Thông báo về dữ liệu cá nhân"
          hint="Chỉ in trên phiếu nhận phòng. Mỗi dòng một ý. Số tháng giữ ảnh lấy từ trang Cấu hình. Xóa trống thì dùng lại câu có sẵn."
          rows={9}
          {...field("privacyVi", "privacyNoticeVi")}
        />
        <TextareaField label="Thông báo về dữ liệu cá nhân, tiếng Anh" rows={9} {...field("privacyEn", "privacyNoticeEn")} />
        <SubmitButton>Lưu mẫu phiếu</SubmitButton>
      </ActionForm>
      <div className="min-w-0 lg:sticky lg:top-4">
        <p className="mb-2 text-sm text-muted-foreground">Xem trước với khách nước ngoài, số liệu ví dụ. Khách Việt chỉ thấy phần tiếng Việt.</p>
        <div className="lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto">
          <ConfirmPaper slip={sample(p, t)} images={p.images} />
        </div>
      </div>
    </div>
  );
}

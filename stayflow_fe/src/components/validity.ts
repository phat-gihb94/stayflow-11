import { useState, type FormEvent } from "react";
import { num } from "@/lib/format";
import { currentLang, say, type Vars } from "@/lib/i18n";

type Control = HTMLInputElement | HTMLTextAreaElement;

/** Câu báo lỗi của riêng mình, thay cho bong bóng mặc định của trình duyệt. */
function message(c: Control) {
  const L = (vi: string, en: string, vars?: Vars) => say(currentLang(), vi, en, vars);
  const v = c.validity, i = c as HTMLInputElement;
  const name = (c.labels?.[0]?.firstChild?.textContent ?? "").trim().replace(/^./, (x) => x.toLowerCase());
  if (v.customError) return c.validationMessage;
  if (v.valueMissing) return name ? L("Bạn chưa điền {name}.", "Please fill in: {name}.", { name }) : L("Bạn chưa điền mục này.", "Please fill this in.");
  if (v.rangeUnderflow) return L("Nhỏ nhất là {n}.", "The minimum is {n}.", { n: num(Number(i.min)) });
  if (v.rangeOverflow) return L("Lớn nhất là {n}.", "The maximum is {n}.", { n: num(Number(i.max)) });
  if (v.stepMismatch) return L("Chỉ nhập số nguyên.", "Enter a whole number.");
  if (v.badInput) return L("Chỉ nhập số.", "Enter a number.");
  return L("Kiểm tra lại mục này.", "Please check this field.");
}

/**
 * Hiện lỗi thiếu hoặc sai ngay dưới ô nhập. Gắn `props` vào thẻ bọc ô nhập, in `error` ở dưới.
 * Lỗi tự mất khi giá trị thay đổi.
 */
export function useValidity(value: unknown) {
  const [own, setOwn] = useState<{ text: string; value: unknown } | null>(null);
  return {
    error: own && Object.is(own.value, value) ? own.text : undefined,
    props: {
      "data-field": "",
      onInvalidCapture: (e: FormEvent<HTMLElement>) => {
        const c = e.target as Control;
        if (c.closest("[data-field]") !== e.currentTarget) return; // để ô bên trong tự báo
        e.preventDefault();
        setOwn({ text: message(c), value });
        if (c.form?.querySelector("input:invalid, textarea:invalid") !== c) return;
        const seen = c.getAttribute("aria-hidden") ? (c.parentElement?.querySelector("button") ?? c) : c;
        seen.focus({ preventScroll: true });
        seen.scrollIntoView({ block: "center", behavior: "smooth" });
      },
    },
  };
}

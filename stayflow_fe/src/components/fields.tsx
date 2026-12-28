import { useId, type ReactNode } from "react";
import { DateInput, Dropdown, TimeInput } from "@/components/pickers";
import { useValidity } from "@/components/validity";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { num } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Values = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Field {
  name: string;
  label: string;
  type?: "text" | "number" | "money" | "date" | "time" | "select" | "textarea" | "checkbox" | "password" | "email" | "tel" | "custom";
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: ReactNode;
  placeholder?: string;
  half?: boolean;
  autoFocus?: boolean;
  min?: string;
  max?: string;
  /** Ô số chỉ nhận số nguyên. Số điện nước thì được lẻ. */
  whole?: boolean;
  show?: (v: Values) => boolean;
  render?: (v: Values, set: (patch: Values) => void) => ReactNode;
}

/** Ô nhập tiền tự chấm hàng nghìn. Giá trị là số hoặc "" khi để trống. */
export function MoneyInput({ value, onChange, ...props }: { value: number | ""; onChange: (v: number | "") => void } & Omit<React.ComponentProps<"input">, "value" | "onChange">) {
  return (
    <div className="relative">
      <Input {...props} inputMode="numeric" className={cn("pr-7 tabular-nums", props.className)} value={value === "" || value == null ? "" : num(value)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 12);
          onChange(digits === "" ? "" : Number(digits));
        }} />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">₫</span>
    </div>
  );
}

export function FieldInput({ field: f, values, set, error: serverError }: { field: Field; values: Values; set: (patch: Values) => void; error?: string }) {
  const id = useId();
  const v = values[f.name];
  const check = useValidity(v);
  const error = check.error ?? serverError;
  const common = { id, "aria-invalid": Boolean(error), "aria-describedby": f.hint || error ? `${id}-h` : undefined, required: f.required };
  const change = (value: unknown) => set({ [f.name]: value });
  let input: ReactNode;
  switch (f.type) {
    case "custom":
      return <div {...check.props} className="col-span-2">{f.render?.(values, set)}{error && <p className="mt-1 text-sm text-destructive">{error}</p>}</div>;
    case "checkbox":
      return (
        <div className="col-span-2">
          <label className="flex items-start gap-2.5 text-sm"><Checkbox checked={Boolean(v)} onCheckedChange={(c) => change(c === true)} className="mt-0.5" /><span>{f.label}{f.hint && <span className="block text-muted-foreground">{f.hint}</span>}</span></label>
          {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
        </div>
      );
    case "select":
      input = <Dropdown {...common} value={String(v ?? "")} onChange={change} options={f.options ?? []} />;
      break;
    case "date":
      input = <DateInput {...common} min={f.min} max={f.max} value={v ?? ""} onChange={change} />;
      break;
    case "time":
      input = <TimeInput {...common} value={v ?? ""} onChange={change} />;
      break;
    case "textarea":
      input = <Textarea {...common} placeholder={f.placeholder} rows={3} value={v ?? ""} onChange={(e) => change(e.target.value)} />;
      break;
    case "money":
      input = <MoneyInput {...common} placeholder={f.placeholder} value={v ?? ""} onChange={change} />;
      break;
    case "number":
      input = <Input {...common} placeholder={f.placeholder} type="number" step={f.whole ? 1 : "any"} min={f.min ?? 0} max={f.max} inputMode={f.whole ? "numeric" : "decimal"} value={v ?? ""} onChange={(e) => change(e.target.value === "" ? "" : Number(e.target.value))} />;
      break;
    default:
      input = <Input {...common} autoFocus={f.autoFocus} placeholder={f.placeholder} type={f.type ?? "text"} min={f.min} max={f.max} autoComplete={f.type === "password" ? "current-password" : f.type === "email" || f.type === "tel" ? f.type : "off"} value={v ?? ""} onChange={(e) => change(e.target.value)} />;
  }
  return (
    <div {...check.props} className={cn("flex min-w-0 flex-col gap-1.5", f.half ? "col-span-2 sm:col-span-1" : "col-span-2")}>
      <Label htmlFor={id}>{f.label}{f.required && <span className="-ml-1 text-destructive" title="Bắt buộc">*</span>}</Label>
      {input}
      {(error || f.hint) && <p id={`${id}-h`} role={error ? "alert" : undefined} className={cn("text-[0.8rem] leading-snug", error ? "text-destructive" : "text-muted-foreground")}>{error || f.hint}</p>}
    </div>
  );
}

/** Ô để trống không gửi lên, để máy chủ dùng giá trị mặc định thay vì báo sai định dạng. */
export const clean = (v: Values): Values => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== "" && x !== undefined));

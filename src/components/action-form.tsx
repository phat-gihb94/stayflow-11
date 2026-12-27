"use client";

import { createContext, startTransition, use, useActionState, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/session";

type Ctx = { state: ActionState; pending: boolean };
const FormContext = createContext<Ctx>({ state: null, pending: false });

export function ActionForm({
  action,
  children,
  className,
  confirmText,
  resetOnSuccess = false,
  id,
}: {
  action: (state: ActionState, data: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  className?: string;
  /** Hỏi lại trước khi gửi. */
  confirmText?: string;
  resetOnSuccess?: boolean;
  /** Để ô nhập nằm ngoài form vẫn gửi cùng, qua thuộc tính `form`. */
  id?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, dispatch, pending] = useActionState(async (prev: ActionState, data: FormData) => {
    const next = await action(prev, data);
    if (next?.ok && resetOnSuccess) ref.current?.reset();
    return next;
  }, null);
  return (
    <FormContext value={{ state, pending }}>
      {/* method="post": nếu bấm gửi trước khi trang sẵn sàng, dữ liệu không lộ lên thanh địa chỉ. */}
      <form
        ref={ref}
        id={id}
        method="post"
        className={className}
        onSubmit={(e) => {
          e.preventDefault();
          if (pending || (confirmText && !window.confirm(confirmText))) return;
          const data = new FormData(e.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        {children}
        <FormMessage />
      </form>
    </FormContext>
  );
}

function FormMessage() {
  const { state } = use(FormContext);
  if (!state?.message && !state?.secret) return null;
  return (
    <div role={state.ok ? "status" : "alert"} className="mt-3 space-y-2">
      {state.message && (
        <p
          className={cn(
            "rounded-lg px-3 py-2 text-sm",
            state.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800",
          )}
        >
          {state.message}
        </p>
      )}
      {state.secret && <Secret {...state.secret} />}
    </div>
  );
}

function Secret({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
      <p className="text-sm">{label}</p>
      <p className="mt-1 font-mono text-base font-semibold break-words select-all">{value}</p>
    </div>
  );
}

export function SubmitButton({ children, disabled, ...props }: React.ComponentProps<typeof Button>) {
  const { pending } = use(FormContext);
  return (
    <Button type="submit" disabled={pending || disabled} {...props}>
      {pending ? "Đang xử lý…" : children}
    </Button>
  );
}

export const controlClass =
  "h-10 md:h-9 w-full min-w-0 rounded-lg border border-input bg-card px-2.5 text-base md:text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";

type FieldProps = { name: string; label: string; hint?: string; className?: string };

export function useField(name: string) {
  const id = useId();
  const error = use(FormContext).state?.fieldErrors?.[name];
  return { id, error, aria: { id, name, "aria-invalid": !!error || undefined, "aria-describedby": `${id}-note` } };
}

function FieldFrame({ id, label, hint, error, className, children }: Omit<FieldProps, "name"> & { id: string; error?: string; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children}
      <p id={`${id}-note`} className={cn("text-xs", error ? "text-red-700" : "text-muted-foreground")}>
        {error ?? hint}
      </p>
    </div>
  );
}

export function TextField({ name, label, hint, className, ...input }: FieldProps & Omit<React.ComponentProps<"input">, "name" | "id">) {
  const { id, error, aria } = useField(name);
  return (
    <FieldFrame {...{ id, label, hint, error, className }}>
      <input {...input} {...aria} className={controlClass} />
    </FieldFrame>
  );
}

export function PasswordField(props: FieldProps & Omit<React.ComponentProps<"input">, "name" | "id" | "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <TextField {...props} type={shown ? "text" : "password"} autoCapitalize="none" spellCheck={false} />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        className="absolute top-0 right-0 text-sm text-primary underline-offset-4 hover:underline"
      >
        {shown ? "Ẩn" : "Hiện"}
      </button>
    </div>
  );
}

export function SelectField({ name, label, hint, className, children, ...select }: FieldProps & Omit<React.ComponentProps<"select">, "name" | "id">) {
  const { id, error, aria } = useField(name);
  return (
    <FieldFrame {...{ id, label, hint, error, className }}>
      <select {...select} {...aria} className={controlClass}>
        {children}
      </select>
    </FieldFrame>
  );
}

export function TextareaField({ name, label, hint, className, ...input }: FieldProps & Omit<React.ComponentProps<"textarea">, "name" | "id">) {
  const { id, error, aria } = useField(name);
  return (
    <FieldFrame {...{ id, label, hint, error, className }}>
      <textarea rows={3} {...input} {...aria} className={cn(controlClass, "h-auto py-2 md:h-auto")} />
    </FieldFrame>
  );
}

export function MoneyField(props: React.ComponentProps<typeof TextField>) {
  return <TextField inputMode="numeric" autoComplete="off" {...props} />;
}

export function CheckField({ name, label, className, ...input }: Omit<FieldProps, "hint"> & Omit<React.ComponentProps<"input">, "name" | "id">) {
  const { id, error, aria } = useField(name);
  return (
    <div className={className}>
      <label htmlFor={id} className={cn("flex min-h-10 items-center gap-2.5 text-sm", error && "font-medium text-red-700")}>
        <input type="checkbox" value="1" {...input} {...aria} className="size-4.5 shrink-0 accent-primary" />
        {label}
      </label>
      <p id={`${id}-note`} className="sr-only">
        {error}
      </p>
    </div>
  );
}

export function FileField({ name, label, hint, className, ...input }: FieldProps & Omit<React.ComponentProps<"input">, "name" | "id" | "type">) {
  const { id, error, aria } = useField(name);
  return (
    <FieldFrame {...{ id, label, hint, error, className }}>
      <input
        type="file"
        {...input}
        {...aria}
        className="block w-full min-w-0 text-sm file:mr-3 file:h-10 file:rounded-lg file:border file:border-solid file:border-input file:bg-card file:px-3 file:text-sm file:font-medium"
      />
    </FieldFrame>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { IconAlertTriangle } from "@tabler/icons-react";
import { FieldInput, type Field, type Values } from "@/components/fields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/services/api";
import { cn } from "@/lib/utils";

export interface FormSpec {
  title: string;
  description?: ReactNode;
  fields?: Field[];
  initial?: Values;
  /** confirm = true khi người dùng đã bấm "Vẫn tiếp tục" sau cảnh báo của máy chủ. */
  submit: (values: Values, confirm: boolean) => Promise<unknown>;
  action?: string;
  done?: string | ((result: any) => ReactNode); // eslint-disable-line @typescript-eslint/no-explicit-any
  onDone?: (result: any) => void; // eslint-disable-line @typescript-eslint/no-explicit-any
  danger?: boolean;
  wide?: boolean;
}

const Context = createContext<(spec: FormSpec) => void>(() => {});
/** Mở form hoặc hộp xác nhận từ bất cứ đâu: const openForm = useForm(); openForm({...}) */
export const useForm = () => useContext(Context);

export function FormProvider({ children }: { children: ReactNode }) {
  const [spec, setSpec] = useState<FormSpec | null>(null);
  const [key, setKey] = useState(0);
  const [open, setOpen] = useState(false);
  const openForm = useCallback((s: FormSpec) => { setSpec(s); setKey((k) => k + 1); setOpen(true); }, []);
  return (
    <Context.Provider value={openForm}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={cn("max-h-[92dvh] overflow-y-auto", spec?.wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
          {spec && <FormBody key={key} spec={spec} close={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </Context.Provider>
  );
}

function FormBody({ spec, close }: { spec: FormSpec; close: () => void }) {
  const client = useQueryClient();
  const [values, setValues] = useState<Values>(spec.initial ?? {});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [warning, setWarning] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const fields = (spec.fields ?? []).filter((f) => !f.show || f.show(values));
  const set = (patch: Values) => { setValues((v) => ({ ...v, ...patch })); setWarning(""); setFailure(""); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setErrors({});
    setFailure("");
    try {
      const result = await spec.submit(values, warning !== "");
      close();
      if (spec.done) toast.success(typeof spec.done === "string" ? spec.done : spec.done(result));
      await client.invalidateQueries();
      spec.onDone?.(result);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "CONFIRM") { setWarning(e.message); return; }
      const shown = Object.keys(e.fields ?? {}).some((name) => fields.some((f) => f.name === name));
      setErrors(e.fields ?? {});
      if (!shown) setFailure([e.message, ...Object.values(e.fields ?? {}).filter((m) => m !== e.message)].join(" "));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{spec.title}</DialogTitle>
        <DialogDescription asChild className={spec.description ? "" : "sr-only"}><div>{spec.description ?? spec.title}</div></DialogDescription>
      </DialogHeader>
      {fields.length > 0 && <div className="grid grid-cols-2 gap-4">{fields.map((f) => <FieldInput key={f.name} field={f} values={values} set={set} error={errors[f.name]} />)}</div>}
      {warning && <p role="alert" className="flex gap-2 rounded-md bg-[var(--st-dirty-bg)] p-3 text-sm"><IconAlertTriangle className="size-5 shrink-0 text-[var(--st-dirty)]" />{warning}</p>}
      {failure && <p role="alert" className="rounded-md bg-[var(--st-maintenance-bg)] p-3 text-sm text-destructive">{failure}</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={close}>Đóng</Button>
        <Button type="submit" disabled={busy} variant={spec.danger ? "destructive" : "default"}>{busy ? "Đang lưu…" : warning ? "Vẫn tiếp tục" : (spec.action ?? "Lưu")}</Button>
      </DialogFooter>
    </form>
  );
}

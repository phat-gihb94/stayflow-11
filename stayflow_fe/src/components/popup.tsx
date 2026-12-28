import { IconX } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Popup giữa màn hình: tên và nút cuối đứng yên, phần giữa cuộn. Mở bằng trigger, hoặc điều khiển từ ngoài bằng open và onClose. */
export function Popup({ title, hint, trigger, open, onClose, footer, wide, flush, children }: { title: ReactNode; hint?: ReactNode; trigger?: ReactNode; open?: boolean; onClose?: () => void; footer?: ReactNode; wide?: boolean; flush?: boolean; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onClose && ((o) => !o && onClose())}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent showCloseButton={false} className={cn("flex max-h-[min(90dvh,54rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0", wide ? "sm:max-w-3xl" : "sm:max-w-xl")}>
        <div className="flex items-start gap-3 border-b px-5 py-4 md:px-6">
          <div className="min-w-0 flex-1"><DialogTitle className="text-lg leading-snug font-semibold">{title}</DialogTitle><DialogDescription className={hint ? "mt-1" : "sr-only"}>{hint ?? "Chi tiết và thao tác"}</DialogDescription></div>
          <DialogClose asChild><Button type="button" size="icon-sm" variant="ghost" aria-label="Đóng" className="-mt-1 -mr-2"><IconX /></Button></DialogClose>
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", !flush && "px-5 py-5 md:px-6")}>{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t px-5 py-4 max-sm:[&>*]:flex-1 md:px-6">{footer}</div>}
      </DialogContent>
    </Dialog>
  );
}

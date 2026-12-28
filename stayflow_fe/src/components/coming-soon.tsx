import { IconTools } from "@tabler/icons-react";

export const ComingSoon = ({ children }: { children?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-3 rounded-xl border bg-card px-6 py-16 text-center">
    <span className="flex size-12 items-center justify-center rounded-full bg-accent text-primary"><IconTools className="size-6" /></span>
    <p className="text-lg font-semibold">Chức năng đang phát triển</p>
    {children && <p className="max-w-md text-sm text-muted-foreground">{children}</p>}
  </div>
);

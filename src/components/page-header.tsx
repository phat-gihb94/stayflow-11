export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
      {children && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

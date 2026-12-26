import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SearchBox({ action, q, placeholder, hidden = {} }: { action: string; q: string; placeholder: string; hidden?: Record<string, string> }) {
  return (
    <form action={action} role="search" className="mb-4 flex max-w-lg gap-2">
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Input type="search" name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} className="bg-card" />
      <Button type="submit" variant="outline">
        Tìm
      </Button>
    </form>
  );
}

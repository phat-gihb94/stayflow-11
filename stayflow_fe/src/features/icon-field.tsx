import type { ReactNode } from "react";
import type { Field } from "@/components/fields";
import { brandIcons, iconChoices, LookupIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";

export function Choices({ legend, className, children }: { legend: string; className?: string; children: ReactNode }) {
  return <fieldset><legend className="mb-2 text-sm font-medium">{legend}</legend><div className={cn("flex flex-wrap gap-2", className)}>{children}</div></fieldset>;
}
export const choice = "flex cursor-pointer items-center gap-2 rounded-md border text-sm has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-checked:border-primary has-checked:bg-accent hover:border-primary/50";

/** Ô chọn hình: logo thương hiệu, hoặc hình đồ vật. */
export const iconField = (brand: boolean): Field => ({ name: "icon", label: "Hình", type: "custom", render: (v, set) => <Choices legend={brand ? "Logo" : "Hình"} className="max-h-48 overflow-y-auto p-1">{iconChoices.filter((x) => brandIcons.includes(x.name) === brand).map((x) => <label key={x.name} title={x.label} className={cn(choice, "size-10 justify-center")}><input type="radio" name="icon" aria-label={x.label} className="sr-only" checked={v.icon === x.name} onChange={() => set({ icon: x.name })} /><LookupIcon name={x.name} className="size-5" /></label>)}</Choices> });

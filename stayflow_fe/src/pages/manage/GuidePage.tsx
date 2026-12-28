import { IconChevronDown } from "@tabler/icons-react";
import { GuideBody, Page } from "@/components/page";
import { guides, type GuideKey } from "@/data/guides";

export default function GuidePage() {
  return <Page form title="Hướng dẫn" guide="guide"><div className="max-w-3xl divide-y rounded-xl border bg-card">{(Object.keys(guides) as GuideKey[]).filter((k) => k !== "guide").map((k) => <details key={k} className="group"><summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{guides[k].title}<IconChevronDown className="size-5 text-muted-foreground transition-transform group-open:rotate-180" /></summary><div className="px-5 pb-6"><GuideBody id={k} /></div></details>)}</div></Page>;
}

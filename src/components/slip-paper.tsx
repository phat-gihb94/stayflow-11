import type { Bi } from "@/lib/contract";
import { money, say, type Lang, type Slip } from "@/lib/slip";
import { cn } from "@/lib/utils";

type Images = { cover: string | null; logo: string | null };
const paper = "max-w-2xl overflow-hidden rounded-xl border bg-white text-sm leading-relaxed text-neutral-900 print:max-w-none print:rounded-none print:border-0";

function Brand({ slip, logo }: { slip: Slip; logo: string | null }) {
  const p = slip.property;
  return (
    <div className="flex items-center gap-3">
      {logo && <img src={logo} alt="" className="h-12 w-auto max-w-32 object-contain" />}
      <div className="min-w-0">
        <p className="text-base font-semibold">{p.name}</p>
        {(p.address || p.phone) && <p className="text-xs text-neutral-600">{[p.address, p.phone].filter(Boolean).join(" · ")}</p>}
      </div>
    </div>
  );
}

/** Phiếu xác nhận đặt phòng: mỗi thứ tiếng một phần trọn vẹn, để khách chỉ cần đọc phần của mình. */
export function ConfirmPaper({ slip, images, id }: { slip: Slip; images: Images; id?: string }) {
  return (
    <article id={id} className={paper}>
      {images.cover && <img src={images.cover} alt="" className="max-h-72 w-full object-cover" />}
      <div className="p-5 sm:p-7 print:px-0">
        <Brand slip={slip} logo={images.logo} />
        {slip.langs.map((l, i) => (
          <Part key={l} slip={slip} l={l} first={i === 0} />
        ))}
      </div>
    </article>
  );
}

function Part({ slip, l, first }: { slip: Slip; l: Lang; first: boolean }) {
  return (
    <section lang={l} className={cn("mt-5", !first && "border-t-2 border-neutral-300 pt-5")}>
      <h2 className="text-xl font-semibold text-primary">{say(slip.title, l)}</h2>
      {slip.greeting && <p className="mt-2 break-words whitespace-pre-line">{say(slip.greeting, l)}</p>}
      <dl className="mt-4 divide-y border-y">
        {slip.facts.map((f) => (
          <div key={f.label.vi} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-1.5">
            <dt className="text-neutral-600">{say(f.label, l)}</dt>
            <dd className="font-medium break-words">{say(f.value, l)}</dd>
          </div>
        ))}
      </dl>
      <Money slip={slip} text={(b) => say(b, l)} amount={(n) => money(n, l)} />
      {slip.notes.map((n) => (
        <p key={n.vi} className="mt-3 text-neutral-600">
          {say(n, l)}
        </p>
      ))}
      {slip.blocks.map((b) => (
        <div key={b.title.vi} className="mt-4 break-inside-avoid">
          <h3 className="font-semibold">{say(b.title, l)}</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {b.items.map((x, i) => (
              <li key={i}>{say(x, l)}</li>
            ))}
          </ul>
        </div>
      ))}
      {slip.closing && <p className="mt-4 break-words whitespace-pre-line">{say(slip.closing, l)}</p>}
    </section>
  );
}

function Money({ slip, text, amount }: { slip: Slip; text: (b: Bi) => string; amount: (n: number) => string }) {
  return (
    <div className="mt-4">
      <ul className="divide-y border-b">
        {slip.lines.map((x, i) => (
          <li key={i} className="flex justify-between gap-4 py-1.5">
            <span className="min-w-0">
              {text(x.label)}
              {text(x.detail) && <span className="block text-xs text-neutral-600">{text(x.detail)}</span>}
            </span>
            <span className="shrink-0 tabular-nums">{amount(x.amount)}</span>
          </li>
        ))}
      </ul>
      <dl className="space-y-0.5 pt-2">
        {slip.sums.map((x) => (
          <div key={x.label.vi} className={cn("flex justify-between gap-4", x.strong && "text-base font-semibold")}>
            <dt>{text(x.label)}</dt>
            <dd className="shrink-0 tabular-nums">{amount(x.amount)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Phiếu nhận phòng để ký: hai thứ tiếng trên cùng một dòng cho gọn trong một tờ A4. */
export function CheckInPaper({ slip, images, id }: { slip: Slip; images: Images; id?: string }) {
  const both = (b: Bi) => [...new Set(slip.langs.toReversed().map((l) => say(b, l)))].filter(Boolean).join(" / ");
  const foreign = slip.langs.length > 1;
  return (
    <article id={id} className={cn(paper, "p-5 sm:p-7 print:p-0 print:text-[12px] print:leading-snug")}>
      <Brand slip={slip} logo={images.logo} />
      <h2 className="mt-4 text-center text-xl font-semibold">{slip.title.vi}</h2>
      {foreign && <p className="text-center text-neutral-600">{slip.title.en}</p>}
      <dl className="mt-3 grid gap-x-6 border-y py-1 sm:grid-cols-2 print:grid-cols-2">
        {slip.facts.map((f) => (
          <div key={f.label.vi} className="min-w-0 py-1">
            <dt className="text-xs text-neutral-600">{both(f.label)}</dt>
            <dd className="font-medium break-words">{both(f.value)}</dd>
          </div>
        ))}
      </dl>
      <Money slip={slip} text={both} amount={(n) => money(n, "vi")} />
      {slip.notes.map((n) => (
        <p key={n.vi} className="mt-2 text-neutral-600">
          {both(n)}
        </p>
      ))}
      {slip.blocks.map((b) => (
        <div key={b.title.vi} className="mt-3 text-xs">
          <h3 className="font-semibold">{both(b.title)}</h3>
          <ul className="mt-0.5 list-disc pl-4">
            {b.items.map((x, i) => (
              <li key={i}>
                {x.vi || x.en}
                {foreign && x.vi && x.en && (
                  <span lang="en" className="text-neutral-600 italic">
                    {" "}
                    / {x.en}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-6 grid break-inside-avoid grid-cols-2 gap-4 text-center">
        {slip.signatures.map((s) => (
          <div key={s.title.vi}>
            <p className="font-semibold">{both(s.title)}</p>
            <p className="text-xs text-neutral-600">{foreign ? "(Ký, ghi rõ họ tên / Signature, full name)" : "(Ký, ghi rõ họ tên)"}</p>
            <p className="mt-16 font-medium">{s.name}</p>
          </div>
        ))}
      </div>
    </article>
  );
}

import { NATION, SIGN_NOTE, type Contract } from "@/lib/contract";

const En = ({ children }: { children: React.ReactNode }) => (
  <span lang="en" className="text-neutral-600 italic">
    {children}
  </span>
);

/** Bản in song ngữ của hợp đồng và phụ lục. */
export function ContractPaper({ c }: { c: Contract }) {
  return (
    <article className="max-w-3xl rounded-xl border bg-white p-5 text-sm leading-relaxed text-neutral-900 sm:p-8 print:max-w-none print:border-0 print:p-0">
      <header className="mb-5 text-center">
        {NATION.map((n) => (
          <p key={n.vi} className="font-semibold">
            {n.vi}
          </p>
        ))}
        <p className="text-xs">
          <En>{NATION.map((n) => n.en).join(". ")}</En>
        </p>
        <h1 className="mt-5 text-lg font-semibold">{c.title.vi}</h1>
        <p>
          <En>{c.title.en}</En>
        </p>
        <p className="mt-1">Số / No.: {c.number}</p>
      </header>
      <p>{c.place.vi}</p>
      <p>
        <En>{c.place.en}</En>
      </p>
      {c.parties.map((p) => (
        <section key={p.title.vi} className="mt-4">
          <h2 className="font-semibold">
            {p.title.vi}{" "}
            <span className="font-normal">
              / <En>{p.title.en}</En>
            </span>
          </h2>
          <dl>
            {p.rows.map((r) => (
              <div key={r.label.vi} className="mt-0.5">
                <dt className="inline">
                  {r.label.vi} / <En>{r.label.en}</En>:{" "}
                </dt>
                <dd className="inline font-medium break-words">{r.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      {c.clauses.map((k, i) => (
        <section key={k.title.vi} className="mt-5">
          <h2 className="break-after-avoid font-semibold">
            Điều {i + 1}. {k.title.vi}{" "}
            <span className="font-normal">
              /{" "}
              <En>
                Article {i + 1}. {k.title.en}
              </En>
            </span>
          </h2>
          <ol className="space-y-2">
            {k.items.map((t, j) => (
              <li key={j} className="grid grid-cols-[2.5rem_minmax(0,1fr)] break-inside-avoid pt-1">
                <span className="tabular-nums">
                  {i + 1}.{j + 1}
                </span>
                <div>
                  {t.vi && <p>{t.vi}</p>}
                  {t.en && (
                    <p>
                      <En>{t.en}</En>
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <div className="mt-10 grid break-inside-avoid grid-cols-2 gap-4 text-center">
        {c.signatures.map((s) => (
          <div key={s.title.vi}>
            <p className="font-semibold">{s.title.vi}</p>
            <p>
              <En>{s.title.en}</En>
            </p>
            <p className="text-xs">
              <En>
                ({SIGN_NOTE.vi} / {SIGN_NOTE.en})
              </En>
            </p>
            <p className="mt-20 font-medium">{s.name}</p>
          </div>
        ))}
      </div>
    </article>
  );
}

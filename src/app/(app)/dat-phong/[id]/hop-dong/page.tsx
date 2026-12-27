import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { PrintButton } from "@/components/print-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Warn } from "@/components/warn";
import { CONTRACT_TITLE, NATION, SIGN_NOTE, type Contract } from "@/lib/contract";
import { AppError } from "@/lib/errors";
import { draftContract } from "@/server/contracts";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Soạn hợp đồng" };

type Query = { "ngay-ky"?: string; "bao-truoc"?: string; "hoan-coc"?: string };

export default async function ContractPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const actor = await requirePage("operate");
  const id = Number((await params).id);
  const q = await searchParams;
  const draft = await draftContract(actor, id, { signDate: q["ngay-ky"], noticeDays: q["bao-truoc"], refundDays: q["hoan-coc"] }).catch((e: unknown) => {
    if (e instanceof AppError) return e.message;
    throw e;
  });
  if (!draft) notFound();
  const back = (
    <Link href={`/dat-phong/${id}`} className="text-primary underline-offset-4 hover:underline">
      Về trang booking
    </Link>
  );
  if (typeof draft === "string")
    return (
      <>
        <PageHeader title="Soạn hợp đồng">{draft}</PageHeader>
        <p className="text-sm">{back}</p>
      </>
    );
  const { signDate, noticeDays, refundDays } = draft.options;
  const input = "h-10 w-full rounded-lg border border-input bg-card px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:h-9 md:text-sm";
  return (
    <>
      <div className="print:hidden">
        <p className="mb-3 text-sm">{back}</p>
        <PageHeader title="Soạn hợp đồng">
          App điền sẵn từ booking. Tải file Word để sửa thêm, in 2 bản cho hai bên ký, rồi tải bản đã ký lên trang booking. Nên nhờ người rành luật xem mẫu trước lần dùng đầu tiên.
        </PageHeader>
        {draft.missing.map((m) => (
          <Warn key={m.href}>
            {m.text}. Hợp đồng đang chừa dòng chấm ở các chỗ này.{" "}
            <Link href={m.href} className="font-semibold underline underline-offset-4">
              Bổ sung
            </Link>
          </Warn>
        ))}
        <form className="mt-4 mb-4 grid max-w-3xl items-end gap-x-4 gap-y-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">Ngày ký</span>
            <input type="date" name="ngay-ky" defaultValue={signDate} required className={input} />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">Báo trước (30 đến 90 ngày)</span>
            <input type="number" name="bao-truoc" min={30} max={90} defaultValue={noticeDays} required className={input} />
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span className="block">Trả cọc trong (1 đến 30 ngày)</span>
            <input type="number" name="hoan-coc" min={1} max={30} defaultValue={refundDays} required className={input} />
          </label>
          <Button type="submit" variant="outline">
            Cập nhật
          </Button>
        </form>
        <div className="mb-5 flex flex-wrap gap-2">
          <a href={`/api/hop-dong/${id}/ban-soan?ngay-ky=${signDate}&bao-truoc=${noticeDays}&hoan-coc=${refundDays}`} className={buttonVariants()}>
            <Download className="size-4" aria-hidden />
            Tải file Word
          </a>
          <PrintButton />
        </div>
      </div>
      <Paper c={draft.contract} />
    </>
  );
}

const En = ({ children }: { children: React.ReactNode }) => (
  <span lang="en" className="text-neutral-600 italic">
    {children}
  </span>
);

function Paper({ c }: { c: Contract }) {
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
        <h1 className="mt-5 text-lg font-semibold">{CONTRACT_TITLE.vi}</h1>
        <p>
          <En>{CONTRACT_TITLE.en}</En>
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

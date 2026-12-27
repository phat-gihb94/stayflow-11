import type { Metadata } from "next";
import Link from "next/link";
import { MonthNav } from "@/components/month-nav";
import { PageHeader } from "@/components/page-header";
import { Section } from "@/components/section";
import { Tabs } from "@/components/tabs";
import { TaxNotice } from "@/components/tax-notice";
import { buttonVariants } from "@/components/ui/button";
import { today } from "@/lib/dates";
import { EXPENSE_CATEGORY } from "@/lib/labels";
import { formatAmount, formatReading, formatVnd } from "@/lib/money";
import { can } from "@/lib/permissions";
import { formatMonth, isMonth, monthOf } from "@/lib/rent";
import { cn } from "@/lib/utils";
import { getReport, getTaxState, getYearMonths, monthPeriod, yearPeriod } from "@/server/reports";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Báo cáo" };

const percent = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ thang?: string; nam?: string }> }) {
  const actor = await requirePage("view");
  const q = await searchParams;
  const month = isMonth(q.thang) ? q.thang : monthOf(today());
  const byYear = /^20\d{2}$/.test(q.nam ?? "");
  const year = byYear ? Number(q.nam) : Number(month.slice(0, 4));
  const period = byYear ? yearPeriod(year) : monthPeriod(month);
  const [r, tax, months] = await Promise.all([getReport(actor, period), getTaxState(actor, year), byYear ? getYearMonths(actor, year) : []]);
  const debt = r.debts.reduce((s, d) => s + Math.max(0, d.due), 0);
  return (
    <>
      <PageHeader title="Báo cáo">Tính theo ngày thực nhận tiền và ngày thực chi. Tiền cọc đang giữ không phải doanh thu.</PageHeader>
      <Tabs
        items={[
          { href: `/bao-cao?thang=${byYear && String(year) !== today().slice(0, 4) ? `${year}-12` : month}`, label: "Theo tháng", active: !byYear },
          { href: `/bao-cao?nam=${year}`, label: "Theo năm", active: byYear },
        ]}
      />
      {byYear ? (
        <div className="mb-4 flex items-center gap-2">
          <Link href={`/bao-cao?nam=${year - 1}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {year - 1}
          </Link>
          <p className="min-w-24 text-center font-semibold">Năm {year}</p>
          <Link href={`/bao-cao?nam=${year + 1}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            {year + 1}
          </Link>
        </div>
      ) : (
        <MonthNav month={month} href="/bao-cao?thang=" />
      )}
      <TaxNotice tax={tax} />
      <dl className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4">
        <Stat label="Thực thu" value={formatVnd(r.income.total)} />
        <Stat label="Chi phí" value={formatVnd(r.cost)} />
        <Stat label="Lợi nhuận" value={formatVnd(r.profit)} negative={r.profit < 0} />
        <Stat label="Lấp đầy" value={percent(r.occupancy.rate)} note={`${r.occupancy.nights}/${r.occupancy.sellable} đêm`} />
      </dl>
      <div className="grid gap-5 md:grid-cols-2">
        <Section title="Thực thu">
          <Table
            rows={[
              ["Khách ngắn hạn", r.income.SHORT_TERM],
              ["Khách dài hạn", r.income.LONG_TERM],
            ]}
            total={r.income.total}
          />
        </Section>
        <Section title="Chi phí">
          {r.costs.length === 0 ? <p className="text-sm text-muted-foreground">Chưa ghi khoản chi nào.</p> : <Table rows={r.costs.map((c) => [EXPENSE_CATEGORY[c.category], c.amount])} total={r.cost} />}
        </Section>
        {r.services.length > 0 && (
          <Section title="Dịch vụ đã bán" description="Theo ngày ghi dịch vụ, gồm cả khoản khách chưa trả.">
            <Table rows={r.services.map((s) => [`${s.name}: ${formatReading(s.quantity)} ${s.unit}`, s.amount])} total={r.services.reduce((sum, s) => sum + s.amount, 0)} />
          </Section>
        )}
        <Section title="Hiện tại" description="Số liệu của hôm nay, không theo kỳ đang xem.">
          <Table
            rows={[
              ["Khách còn nợ", debt],
              ["Trong đó đã quá hạn", r.debts.reduce((s, d) => s + (d.overdue ? Math.max(0, d.due) : 0), 0)],
              ["Tiền cọc đang giữ", r.deposits],
            ]}
          />
        </Section>
        <Section title={`Doanh thu năm ${year} so với ngưỡng thuế`} description="Ngưỡng do quản lý đặt ở Cấu hình. Hãy hỏi cơ quan thuế về cách tính chính thức.">
          <Table
            rows={[
              ["Ngắn hạn", tax.income.SHORT_TERM],
              ["Dài hạn", tax.income.LONG_TERM],
              ["Ngưỡng", tax.threshold],
            ]}
          />
          <p className="mt-2 text-sm">
            Đã đạt <strong>{percent(tax.ratio)}</strong> ngưỡng.
          </p>
        </Section>
      </div>
      {months.length > 0 && (
        <div className="mt-5 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-xl text-sm tabular-nums">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                {["Tháng", "Ngắn hạn", "Dài hạn", "Chi phí", "Lợi nhuận", "Lấp đầy"].map((h, i) => (
                  <th key={h} scope="col" className={cn("p-3 font-medium", i ? "text-right" : "text-left")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {months.map((m) => (
                <tr key={m.month}>
                  <th scope="row" className="p-3 text-left font-medium">
                    <Link href={`/bao-cao?thang=${m.month}`} className="text-primary underline-offset-4 hover:underline">
                      {formatMonth(m.month)}
                    </Link>
                  </th>
                  {[m.income.SHORT_TERM, m.income.LONG_TERM, m.cost, m.profit].map((v, i) => (
                    <td key={i} className={cn("p-3 text-right", v < 0 && "text-red-800")}>
                      {formatAmount(v)}
                    </td>
                  ))}
                  <td className="p-3 text-right">{percent(m.rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {can(actor, "operate") && (
        <div className="mt-5 space-y-2">
          <div className="flex flex-wrap gap-2">
            <a href={`/api/bao-cao?${byYear ? `nam=${year}` : `thang=${month}`}`} className={buttonVariants({ variant: "outline" })}>
              Xuất Excel
            </a>
            <a href={`/api/bao-cao?${byYear ? `nam=${year}` : `thang=${month}`}&so=s1a`} className={buttonVariants({ variant: "outline" })}>
              Sổ doanh thu S1a-HKD
            </a>
          </div>
          <p className="max-w-prose text-xs text-muted-foreground">
            {tax.level === "over"
              ? "Doanh thu năm đã vượt ngưỡng thuế. Mẫu S1a chỉ dành cho hộ chưa phải nộp thuế, hãy hỏi cơ quan thuế về mẫu S2a."
              : "Mẫu S1a dành cho hộ kinh doanh chưa phải nộp thuế. Mỗi khoản một dòng theo ngày nhận tiền, không gồm tiền cọc đang giữ."}
          </p>
        </div>
      )}
    </>
  );
}

function Stat({ label, value, note, negative }: { label: string; value: string; note?: string; negative?: boolean }) {
  return (
    <div className="bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-0.5 text-base font-semibold tabular-nums sm:text-lg", negative && "text-red-800")}>{value}</dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}

function Table({ rows, total }: { rows: (readonly [string, number])[]; total?: number }) {
  return (
    <dl className="space-y-1.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt>{label}</dt>
          <dd className="tabular-nums">{formatVnd(value)}</dd>
        </div>
      ))}
      {total !== undefined && (
        <div className="flex justify-between gap-4 border-t pt-1.5 font-semibold">
          <dt>Tổng</dt>
          <dd className="tabular-nums">{formatVnd(total)}</dd>
        </div>
      )}
    </dl>
  );
}

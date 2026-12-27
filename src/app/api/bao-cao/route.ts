import { monthOf, isMonth } from "@/lib/rent";
import { today } from "@/lib/dates";
import { isTaxPeriod, taxRange } from "@/lib/tax";
import { serveFile } from "@/server/download";
import { exportReport, exportRevenueBook, monthPeriod, yearPeriod } from "@/server/reports";
import { exportTaxXml } from "@/server/tax";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const year = /^20\d{2}$/.test(q.get("nam") ?? "") ? Number(q.get("nam")) : null;
  const month = q.get("thang");
  const half = q.get("ky");
  const tax = year && isTaxPeriod(half) ? { year, period: half } : null;
  if (tax && q.get("file") === "xml")
    return serveFile(async (actor) => ({ body: await exportTaxXml(actor, tax.year, tax.period), type: "application/xml; charset=utf-8", name: `to-khai-01-TKN-CNKD-${tax.year}-${tax.period}.xml` }));
  const period = tax ? taxRange(tax.year, tax.period) : year ? yearPeriod(year) : monthPeriod(isMonth(month) ? month : monthOf(today()));
  const book = q.get("so") === "s1a";
  return serveFile(async (actor) => ({
    body: await (book ? exportRevenueBook : exportReport)(actor, period),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `${book ? "so-doanh-thu-s1a" : "bao-cao"}-${year ? period.from.slice(0, 4) : period.from.slice(0, 7)}${tax && tax.period !== "Y" ? `-${tax.period}` : ""}.xlsx`,
  }));
}

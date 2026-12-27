import { monthOf, isMonth } from "@/lib/rent";
import { today } from "@/lib/dates";
import { serveFile } from "@/server/download";
import { exportReport, exportRevenueBook, monthPeriod, yearPeriod } from "@/server/reports";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const year = q.get("nam");
  const month = q.get("thang");
  const period = year && /^20\d{2}$/.test(year) ? yearPeriod(Number(year)) : monthPeriod(isMonth(month) ? month : monthOf(today()));
  const book = q.get("so") === "s1a";
  return serveFile(async (actor) => ({
    body: await (book ? exportRevenueBook : exportReport)(actor, period),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `${book ? "so-doanh-thu-s1a" : "bao-cao"}-${year ? period.from.slice(0, 4) : period.from.slice(0, 7)}.xlsx`,
  }));
}

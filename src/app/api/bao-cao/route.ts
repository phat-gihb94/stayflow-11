import { monthOf, isMonth } from "@/lib/rent";
import { today } from "@/lib/dates";
import { serveFile } from "@/server/download";
import { exportReport, monthPeriod, yearPeriod } from "@/server/reports";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const year = q.get("nam");
  const month = q.get("thang");
  const period = year && /^20\d{2}$/.test(year) ? yearPeriod(Number(year)) : monthPeriod(isMonth(month) ? month : monthOf(today()));
  return serveFile(async (actor) => ({
    body: await exportReport(actor, period),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `bao-cao-${year ? period.from.slice(0, 4) : period.from.slice(0, 7)}.xlsx`,
  }));
}

import { today } from "@/lib/dates";
import { isMonth } from "@/lib/rent";
import { serveFile } from "@/server/download";
import { exportHistory } from "@/server/history";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const month = q.get("thang");
  return serveFile(async (actor) => ({
    body: await exportHistory(actor, { room: q.get("phong") ?? "", month: isMonth(month) ? month : "", q: q.get("q") ?? "" }),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `lich-su-khach-${today()}.xlsx`,
  }));
}

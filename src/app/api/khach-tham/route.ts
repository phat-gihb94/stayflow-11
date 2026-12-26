import { today } from "@/lib/dates";
import { serveFile } from "@/server/download";
import { exportVisitors } from "@/server/visitors";

export async function GET() {
  return serveFile(async (actor) => ({
    body: await exportVisitors(actor),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `nguoi-den-tham-${today()}.xlsx`,
  }));
}

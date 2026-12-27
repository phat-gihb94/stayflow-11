import { today } from "@/lib/dates";
import { exportDeclarations, exportForPortal } from "@/server/declarations";
import { serveFile } from "@/server/download";

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const kind = q.get("loai") === "viet-nam" ? "viet-nam" : "nuoc-ngoai";
  const format = q.get("dang") === "csv" ? "csv" : "xlsx";
  // File tải lên cổng: ?mau=cong&id=1&id=2&ly-do-1=...
  if (q.get("mau") === "cong") {
    const ids = q.getAll("id").map(Number).filter(Number.isInteger);
    const reasons = Object.fromEntries(ids.map((id) => [id, q.get(`ly-do-${id}`) ?? ""]));
    return serveFile(async (actor) => ({
      body: await exportForPortal(actor, kind, ids, reasons),
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      name: `tai-len-cong-${kind}-${today()}.xlsx`,
    }));
  }
  return serveFile(async (actor) => ({
    body: await exportDeclarations(actor, kind, q.get("xong") === "1", format),
    type: format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `khai-bao-${kind}-${today()}.${format}`,
  }));
}

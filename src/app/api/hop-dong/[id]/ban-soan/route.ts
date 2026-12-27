import { exportContract } from "@/server/contracts";
import { serveFile } from "@/server/download";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const q = new URL(request.url).searchParams;
  return serveFile(async (actor) => {
    const file = await exportContract(actor, Number(id) || 0, { signDate: q.get("ngay-ky"), noticeDays: q.get("bao-truoc"), refundDays: q.get("hoan-coc") });
    return file && { body: file.body, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", name: `hop-dong-${file.code}.docx` };
  });
}

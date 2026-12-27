import { serveFile } from "@/server/download";
import { exportAddendum, readSignedAddendum } from "@/server/renewals";

/** Mặc định là file Word để in ký; `?ban=da-ky` là bản PDF đã ký được tải lên. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string; so: string }> }) {
  const { id, so } = await params;
  const signed = new URL(request.url).searchParams.get("ban") === "da-ky";
  return serveFile(async (actor) => {
    if (signed) {
      const file = await readSignedAddendum(actor, Number(id), Number(so));
      return file && { body: new Uint8Array(file.data), type: "application/pdf", name: `phu-luc-${so}-${file.code}.pdf` };
    }
    const file = await exportAddendum(actor, Number(id), Number(so));
    return file && { body: file.body, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", name: `phu-luc-${so}-${file.code}.docx` };
  });
}

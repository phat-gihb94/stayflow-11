import { serveFile } from "@/server/download";
import { readBrandImage } from "@/server/slips";

/** Ảnh bìa và logo của phiếu xác nhận. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  return serveFile(async (actor) => {
    const data = kind === "cover" || kind === "logo" ? await readBrandImage(actor, kind) : null;
    return data && { body: new Uint8Array(data), type: "image/jpeg" };
  });
}

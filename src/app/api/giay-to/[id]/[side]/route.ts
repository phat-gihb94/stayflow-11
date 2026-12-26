import { serveFile } from "@/server/download";
import { readPhoto } from "@/server/guests";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; side: string }> }) {
  const { id, side } = await params;
  return serveFile(async (actor) => {
    const data = await readPhoto(actor, Number(id) || 0, side === "sau" ? "sau" : "truoc");
    return data && { body: new Uint8Array(data), type: "image/jpeg" };
  });
}

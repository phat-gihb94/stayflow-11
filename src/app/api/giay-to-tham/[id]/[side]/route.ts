import { serveFile } from "@/server/download";
import { readVisitorPhoto } from "@/server/visitors";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; side: string }> }) {
  const { id, side } = await params;
  return serveFile(async (actor) => {
    const data = await readVisitorPhoto(actor, Number(id) || 0, side === "sau" ? "sau" : "truoc");
    return data && { body: new Uint8Array(data), type: "image/jpeg" };
  });
}

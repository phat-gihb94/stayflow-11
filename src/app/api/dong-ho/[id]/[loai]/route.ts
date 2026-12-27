import { serveFile } from "@/server/download";
import { readMeterPhoto } from "@/server/readings";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; loai: string }> }) {
  const { id, loai } = await params;
  return serveFile(async (actor) => {
    const data = await readMeterPhoto(actor, Number(id) || 0, loai === "nuoc" ? "water" : "electric");
    return data && { body: new Uint8Array(data), type: "image/jpeg" };
  });
}

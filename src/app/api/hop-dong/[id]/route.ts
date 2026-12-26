import { readContract } from "@/server/bookings";
import { serveFile } from "@/server/download";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return serveFile(async (actor) => {
    const file = await readContract(actor, Number(id) || 0);
    return file && { body: new Uint8Array(file.data), type: "application/pdf", name: `hop-dong-${file.code}.pdf` };
  });
}

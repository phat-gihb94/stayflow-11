import "server-only";
import { AppError, ForbiddenError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import { getActor } from "./session";

type File = { body: Uint8Array | string; type: string; name?: string };

/** Trả file riêng tư: phải đăng nhập, đủ quyền, và trình duyệt không được lưu lại. */
export async function serveFile(job: (actor: Actor) => Promise<File | null>) {
  try {
    const actor = await getActor();
    if (!actor) return new Response("Hãy đăng nhập.", { status: 401 });
    const file = await job(actor);
    if (!file) return new Response("Không tìm thấy.", { status: 404 });
    return new Response(file.body as BodyInit, {
      headers: {
        "Content-Type": file.type,
        "Cache-Control": "private, no-store",
        ...(file.name && { "Content-Disposition": `attachment; filename="${file.name}"` }),
      },
    });
  } catch (e) {
    if (e instanceof ForbiddenError) return new Response(e.message, { status: 403 });
    if (e instanceof AppError) return new Response(e.message, { status: 400 });
    throw e;
  }
}

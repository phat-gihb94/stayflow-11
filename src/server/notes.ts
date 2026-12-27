import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { assertCan, type Actor } from "@/lib/permissions";
import { parse, STALE, zId, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";

const content = zText(500).refine((v) => v !== "", "Hãy nhập ghi chú.");
const short = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
const DONE_SHOWN = 10;

/** Ghi chú chung hiện cho mọi người dùng app, kể cả người chỉ xem. */
export async function listNotes(actor: Actor) {
  assertCan(actor, "view");
  const select = { id: true, content: true, version: true, createdAt: true, doneAt: true, createdBy: { select: { fullName: true } }, doneBy: { select: { fullName: true } } } as const;
  const [open, done] = await Promise.all([
    db.note.findMany({ where: { doneAt: null }, orderBy: { id: "desc" }, select }),
    db.note.findMany({ where: { doneAt: { not: null } }, orderBy: { doneAt: "desc" }, take: DONE_SHOWN, select }),
  ]);
  return { open, done };
}

export async function addNote(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(z.object({ content }), raw);
  await db.$transaction(async (tx) => {
    const n = await tx.note.create({ data: { ...input, createdById: actor.id } });
    await audit(tx, actor, { action: "CREATE", entity: "Note", entityId: n.id, summary: `Thêm ghi chú: ${short(n.content)}` });
  });
}

export async function editNote(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { id, version, ...data } = parse(z.object({ id: zId, version: zVersion, content }), raw);
  await db.$transaction(async (tx) => {
    const before = await tx.note.findUnique({ where: { id } });
    const { count } = await tx.note.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
    if (!before || count === 0) throw new AppError(STALE);
    await audit(tx, actor, { action: "UPDATE", entity: "Note", entityId: id, summary: `Sửa ghi chú: ${short(data.content)}`, before: { content: before.content }, after: data });
  });
}

/** Đánh dấu đã xong, hoặc đưa lại vào danh sách. */
export async function toggleNote(actor: Actor, id: number, done: boolean) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const { count } = await tx.note.updateMany({
      where: { id, doneAt: done ? null : { not: null } },
      data: { doneAt: done ? new Date() : null, doneById: done ? actor.id : null, version: { increment: 1 } },
    });
    if (count === 0) throw new AppError(STALE);
    const n = await tx.note.findUniqueOrThrow({ where: { id } });
    await audit(tx, actor, { action: done ? "DONE" : "REOPEN", entity: "Note", entityId: id, summary: `${done ? "Xong" : "Mở lại"} ghi chú: ${short(n.content)}` });
  });
}

export async function deleteNote(actor: Actor, id: number) {
  assertCan(actor, "operate");
  await db.$transaction(async (tx) => {
    const n = await tx.note.findUnique({ where: { id } });
    if (!n) throw new AppError("Ghi chú này đã được xóa.");
    await tx.note.delete({ where: { id } });
    await audit(tx, actor, { action: "DELETE", entity: "Note", entityId: id, summary: `Xóa ghi chú: ${short(n.content)}`, before: { content: n.content } });
  });
}

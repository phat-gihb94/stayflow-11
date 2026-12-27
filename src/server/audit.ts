import { db, type Tx } from "@/lib/db";
import { assertCan, type Actor } from "@/lib/permissions";

const HIDDEN = new Set(["passwordHash", "doorCode", "idNumber", "tokenHash", "mailPassword"]);
const clean = (value: unknown) =>
  value == null ? null : JSON.stringify(value, (k, v) => (HIDDEN.has(k) && v ? "***" : v));

/** Mọi thay đổi dữ liệu phải ghi nhật ký trong cùng giao dịch; lịch sao lưu cũng dựa vào đây. */
export async function audit(
  tx: Pick<Tx, "auditLog">,
  actor: Pick<Actor, "id" | "effectiveRole"> | null,
  entry: {
    action: string;
    entity: string;
    entityId?: string | number;
    summary: string;
    before?: unknown;
    after?: unknown;
  },
) {
  await tx.auditLog.create({
    data: {
      userId: actor?.id ?? null,
      viaGrant: actor?.effectiveRole === "OPERATOR",
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId?.toString(),
      summary: entry.summary,
      before: clean(entry.before),
      after: clean(entry.after),
    },
  });
}

const PAGE = 50;

export async function listAudit(actor: Actor, before?: number) {
  assertCan(actor, "audit");
  const rows = await db.auditLog.findMany({
    where: before ? { id: { lt: before } } : undefined,
    orderBy: { id: "desc" },
    take: PAGE + 1,
    select: { id: true, summary: true, createdAt: true, viaGrant: true, user: { select: { fullName: true } } },
  });
  const entries = rows.slice(0, PAGE);
  return { entries, nextBefore: rows.length > PAGE ? entries.at(-1)!.id : null };
}

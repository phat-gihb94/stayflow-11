import { toDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { createBackup, readStatus } from "./service";

const QUIET_MS = 15 * 60_000; // chờ 15 phút sau lần sửa gần nhất
const MAX_WAIT_MS = 60 * 60_000; // sửa liên tục thì vẫn sao lưu sau 1 giờ
const RETRY_MS = 15 * 60_000;

export function isBackupDue(input: {
  now: number;
  lastSuccess: number | null;
  lastError: number | null;
  /** Lần sửa đầu tiên và cuối cùng kể từ bản sao lưu gần nhất. */
  firstChange: number | null;
  lastChange: number | null;
}) {
  const { now, lastSuccess, lastError, firstChange, lastChange } = input;
  if (lastError && now - lastError < RETRY_MS) return false;
  if (!lastSuccess || toDay(new Date(lastSuccess)) !== toDay(new Date(now))) return true;
  if (!firstChange || !lastChange) return false;
  return now - lastChange >= QUIET_MS || now - firstChange >= MAX_WAIT_MS;
}

export async function tick() {
  const status = readStatus();
  const since = status.lastSuccessAt ? new Date(status.lastSuccessAt) : new Date(0);
  const changes = await db.auditLog.aggregate({
    where: { createdAt: { gt: since } },
    _min: { createdAt: true },
    _max: { createdAt: true },
  });
  const due = isBackupDue({
    now: Date.now(),
    lastSuccess: status.lastSuccessAt ? since.getTime() : null,
    lastError: status.lastErrorAt ? Date.parse(status.lastErrorAt) : null,
    firstChange: changes._min.createdAt?.getTime() ?? null,
    lastChange: changes._max.createdAt?.getTime() ?? null,
  });
  if (due) await createBackup();
}

export function startScheduler() {
  const g = globalThis as unknown as { __stayflowTimer?: NodeJS.Timeout };
  if (g.__stayflowTimer) return;
  const safeTick = () => tick().catch((e) => console.error("[sao lưu]", e instanceof Error ? e.message : e));
  g.__stayflowTimer = setInterval(safeTick, 60_000);
  g.__stayflowTimer.unref();
  setTimeout(safeTick, 5_000).unref();
}

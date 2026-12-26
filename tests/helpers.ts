import fs from "node:fs";
import path from "node:path";
import { afterAll } from "vitest";
import { closeDatabase, db } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import type { Actor } from "@/lib/permissions";
import { actorFromToken, login } from "@/server/auth";

export const PASSWORD = "mat-khau-thu-1";

/** Mỗi file kiểm thử có thư mục dữ liệu riêng, không đụng tới dữ liệu thật. */
export function useTempData(name: string) {
  const root = path.resolve(".test-tmp", name);
  process.env.DATA_DIR = path.join(root, "data");
  process.env.BACKUP_DIR = path.join(root, "backups");
  fs.mkdirSync(process.env.DATA_DIR, { recursive: true });
  fs.copyFileSync(path.resolve(".test-tmp/template.db"), path.join(process.env.DATA_DIR, "stayflow.db"));
  afterAll(closeDatabase);
  return root;
}

export async function createActor(username: string, role: "ADMIN" | "VIEWER") {
  const user = await db.user.create({
    data: { username, fullName: username, role, mustChangePassword: false, passwordHash: await hashPassword(PASSWORD) },
  });
  return { id: user.id, ...(await session(username)) };
}

export async function session(username: string, password = PASSWORD) {
  const { token } = await login(username, password);
  return { token, actor: (await actorFromToken(token)) as Actor };
}

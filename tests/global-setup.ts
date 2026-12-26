import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dbUrl } from "../src/lib/paths";

/** Tạo một database trống đúng schema; mỗi file kiểm thử chép ra dùng riêng. */
export default function setup() {
  const root = path.resolve(".test-tmp");
  fs.rmSync(root, { recursive: true, force: true });
  fs.mkdirSync(root);
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, PRISMA_DB_URL: dbUrl(path.join(root, "template.db")) },
    stdio: "pipe",
  });
  return () => fs.rmSync(root, { recursive: true, force: true });
}

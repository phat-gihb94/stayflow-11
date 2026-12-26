/** Cài đặt lần đầu, chạy lại nhiều lần vẫn an toàn: npm run setup [-- --no-sample] */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { ensureKey } from "../src/lib/backup/key";
import { dataDir } from "../src/lib/paths";
import { run } from "./_run";

run(() => {
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error("Cần Node.js 24 trở lên.");
  if (!fs.existsSync(".env")) fs.copyFileSync(".env.example", ".env");
  fs.mkdirSync(dataDir(), { recursive: true });
  const node = (...args: string[]) => execFileSync(process.execPath, args, { stdio: "inherit" });
  const prisma = "node_modules/prisma/build/index.js";
  node(prisma, "generate");
  node(prisma, "migrate", "deploy");
  ensureKey();
  node("node_modules/tsx/dist/cli.mjs", "prisma/seed.ts", ...process.argv.slice(2));
  console.log("\nXong. Chạy app: npm run build, rồi npm start.");
});

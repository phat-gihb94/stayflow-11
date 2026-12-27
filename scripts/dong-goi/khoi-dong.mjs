/** Mở bản dùng thử: chuẩn bị dữ liệu nếu là lần đầu, chạy app rồi mở trình duyệt. Được gọi từ file .bat. */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const appDir = import.meta.dirname;
const root = path.dirname(appDir);
const wifi = process.argv.includes("--wifi");
const data = path.join(root, "du-lieu");
const ready = path.join(data, ".da-cai-dat");
const running = path.join(data, ".dang-chay.json");
const env = {
  ...process.env,
  DATA_DIR: data,
  BACKUP_DIR: path.join(root, "sao-luu"),
  NODE_ENV: "production",
  NEXT_TELEMETRY_DISABLED: "1",
  CHECKPOINT_DISABLE: "1",
  PRISMA_HIDE_UPDATE_MESSAGE: "1",
};

const open = (target) => {
  if (!process.env.STAYFLOW_KHONG_MO) spawn("explorer.exe", [target], { detached: true, stdio: "ignore" }).unref();
};
const answers = async (port) => {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/dang-nhap`, { signal: AbortSignal.timeout(3000) });
    return res.ok && (await res.text()).includes("StayFlow");
  } catch {
    return false;
  }
};
const isFree = (port) =>
  new Promise((resolve) => {
    const s = net.createServer().once("error", () => resolve(false));
    s.listen(port, "0.0.0.0", () => s.close(() => resolve(true)));
  });
const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
function step(...args) {
  const r = spawnSync(process.execPath, args, { cwd: appDir, env, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${r.stdout ?? ""}\n${r.stderr ?? ""}\n${r.error ?? ""}`.trim());
}

try {
  if (fs.existsSync(running)) {
    const { pid, port } = JSON.parse(fs.readFileSync(running, "utf8"));
    // Chưa có cổng: cửa sổ trước còn đang chuẩn bị. Quá 5 phút thì coi như lần đó đã hỏng.
    if (!port && isAlive(pid) && Date.now() - fs.statSync(running).mtimeMs < 300_000) {
      console.log("App đang được chuẩn bị ở cửa sổ khác. Hãy chờ cửa sổ đó, có thể mất 1 đến 3 phút.");
      process.exit(1);
    }
    if (isAlive(pid) && (await answers(port))) {
      console.log("App đang chạy ở cửa sổ khác. Đã mở lại trình duyệt.");
      if (wifi) console.log("Muốn vào bằng điện thoại: đóng cửa sổ kia trước, rồi mở lại file này.");
      open(`http://localhost:${port}`);
      process.exit(0);
    }
  }

  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(running, JSON.stringify({ pid: process.pid }));
  const first = !fs.existsSync(ready);
  console.log(first ? "Đang chuẩn bị lần đầu, mất khoảng 1 đến 3 phút. Đừng đóng cửa sổ này..." : "Đang mở app...");
  step("node_modules/prisma/build/index.js", "migrate", "deploy");
  if (first) {
    step("node_modules/tsx/dist/cli.mjs", "prisma/seed.ts");
    fs.writeFileSync(ready, "");
  }

  let port = 3000;
  while (!(await isFree(port))) if (++port > 3020) throw new Error("Không còn cổng trống từ 3000 đến 3020.");

  if (first) console.log("Đã tạo xong dữ liệu mẫu. Đang khởi động app...");
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", wifi ? "0.0.0.0" : "127.0.0.1", "-p", String(port)],
    { cwd: appDir, env, stdio: ["ignore", "ignore", "inherit"] },
  );
  server.on("exit", (code) => {
    fs.rmSync(running, { force: true });
    console.error("App đã dừng.");
    process.exit(code ?? 1);
  });
  for (const signal of ["SIGINT", "SIGHUP", "SIGTERM"]) process.on(signal, () => server.kill());

  const limit = Date.now() + 180_000;
  while (!(await answers(port))) {
    if (Date.now() > limit) {
      server.kill();
      throw new Error("App không phản hồi sau 3 phút.");
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  fs.writeFileSync(running, JSON.stringify({ pid: server.pid, port }));

  console.log(`\nApp đã chạy: http://localhost:${port}`);
  if (wifi) {
    const ips = Object.values(os.networkInterfaces()).flat().filter((i) => i.family === "IPv4" && !i.internal).map((i) => i.address);
    console.log("Trên điện thoại cùng Wi-Fi, thử lần lượt các địa chỉ:");
    for (const ip of ips) console.log(`  http://${ip}:${port}`);
  }
  console.log("\nGiữ cửa sổ này mở trong lúc dùng. Đóng cửa sổ là tắt app.");
  const passwords = path.join(data, "mat-khau-ban-dau.txt");
  if (fs.existsSync(passwords)) {
    console.log(`Tên đăng nhập và mật khẩu ban đầu: ${passwords}`);
    if (first) open(passwords);
  }
  open(`http://localhost:${port}`);
} catch (e) {
  fs.rmSync(running, { force: true });
  console.error(`\nKhông mở được app. Hãy chụp lại phần dưới đây và gửi cho người đưa bạn phần mềm:\n\n${e instanceof Error ? e.message : e}`);
  process.exit(1);
}

/**
 * Đóng gói bản dùng thử cho Windows 64-bit: npm run dong-goi (chạy npm run build trước).
 * Chỉ chép những gì liệt kê ở đây, nên data/, backups/ và .env không bao giờ nằm trong gói.
 */
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { zipSync } from "fflate";

const NAME = "StayFlow11-dung-thu";
const RUNTIME = [
  "next", "react", "react-dom", "better-sqlite3", "@prisma/adapter-better-sqlite3", "@prisma/client",
  "sharp", "dotenv", "zod", "fflate", "qrcode-generator", "server-only", "prisma", "tsx",
  "tesseract.js", "zxing-wasm", "nodemailer",
];
const read = (f) => fs.readFileSync(f, "utf8");
const here = import.meta.dirname;

if (process.platform !== "win32" || process.arch !== "x64") throw new Error("Chỉ đóng gói được trên Windows 64-bit.");
if (!fs.existsSync(".next/BUILD_ID")) throw new Error("Hãy chạy npm run build trước.");
const builtAt = fs.statSync(".next/BUILD_ID").mtimeMs;
const newer = fs.readdirSync("src", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && !e.parentPath.includes("generated"))
  .map((e) => path.join(e.parentPath, e.name))
  .concat("next.config.ts", "package-lock.json")
  .filter((f) => fs.statSync(f).mtimeMs > builtAt);
if (newer.length) throw new Error(`Mã nguồn đã đổi sau lần build cuối (${newer[0]}). Hãy chạy npm run build trước.`);

/** Đường dẫn trong gói → file nguồn hoặc nội dung. */
const files = new Map();
const put = (to, from) => files.set(to, from);
function putDir(from, to, keep = () => true) {
  for (const e of fs.readdirSync(from, { recursive: true, withFileTypes: true })) {
    const full = path.join(e.parentPath, e.name);
    const rel = path.relative(from, full).replaceAll("\\", "/");
    if (e.isFile() && keep(rel)) put(`${to}/${rel}`, full);
  }
}

// Thư viện: đi theo package-lock để lấy đúng phần cần lúc chạy.
const { packages } = JSON.parse(read("package-lock.json"));
const wanted = new Set();
function add(name, from, optional) {
  for (let base = from; ; base = base.includes("/node_modules/") ? base.slice(0, base.lastIndexOf("/node_modules/")) : "") {
    const key = `${base ? `${base}/` : ""}node_modules/${name}`;
    if (packages[key] && fs.existsSync(key)) {
      if (wanted.has(key)) return;
      wanted.add(key);
      const p = packages[key];
      for (const d of Object.keys(p.dependencies ?? {})) add(d, key, false);
      for (const d of Object.keys(p.optionalDependencies ?? {})) add(d, key, true);
      for (const d of Object.keys(p.peerDependencies ?? {})) add(d, key, true);
      return;
    }
    if (!base) break;
  }
  if (!optional) throw new Error(`Thiếu thư viện ${name} (cần cho ${from || "app"}).`);
}
const DEV_ONLY = new Set(["typescript", "@types/react", "@types/node", "@types/react-dom"]);
for (const p of Object.values(packages)) for (const d of DEV_ONLY) delete p.peerDependencies?.[d];
for (const name of RUNTIME) add(name, "", false);

// Bỏ file chỉ dùng khi viết mã, và phần của Prisma dành cho các loại database khác.
const UNUSED = /(^|\/)node_modules\/|\.(map|pdb)$|\.d\.[cm]?ts$|query_compiler_\w+\.(postgresql|mysql|sqlserver|cockroachdb)\./;
const PARTS = { next: /^dist\/(esm|docs)\//, "better-sqlite3": /^(deps|src)\// };
// Bộ đọc chữ chọn bản nhân theo từng máy, nên giữ đủ các bản chạy trong Node; chỉ bỏ bản dành cho trình duyệt.
const OCR_UNUSED = /(^|\/)tesseract-core[\w-]*\.wasm\.js$/;
const putPackage = (key, to) => {
  const part = PARTS[key.slice("node_modules/".length)];
  putDir(key, to, (rel) => !UNUSED.test(rel) && !OCR_UNUSED.test(rel) && !part?.test(rel));
};
// Bộ biên dịch của Next, và giao diện xem database của Prisma: không dùng khi chạy app.
const BUILD_ONLY = /^node_modules\/(@next\/swc-|caniuse-lite$|@electric-sql\/|elkjs$|@visx\/|lodash$)/;
for (const key of wanted) if (!BUILD_ONLY.test(key)) putPackage(key, `app/${key}`);

// Bản build. Turbopack để liên kết trỏ thẳng vào thư mục dự án, sang máy khác sẽ hỏng, nên thay bằng bản chép thật.
putDir(".next", "app/.next", (rel) => !/^(cache|dev|types|diagnostics|turbopack|node_modules)\/|^trace(-build)?$|\.map$/.test(rel));
const project = path.resolve(".");
for (const e of fs.readdirSync(".next/node_modules", { recursive: true, withFileTypes: true })) {
  if (!e.isSymbolicLink()) continue;
  const link = path.join(e.parentPath, e.name);
  putPackage(path.relative(project, fs.realpathSync(link)).replaceAll("\\", "/"), `app/${link.replaceAll("\\", "/")}`);
}

// Next ghi lại từng file mà app cần lúc chạy. Thiếu file nào thì dừng, không tạo gói hỏng.
const missing = new Set();
for (const e of fs.readdirSync(".next", { recursive: true, withFileTypes: true })) {
  if (!e.isFile() || !e.name.endsWith(".nft.json") || /[\\/]\.?(cache|dev)([\\/]|$)/.test(e.parentPath)) continue;
  for (const f of JSON.parse(read(path.join(e.parentPath, e.name))).files) {
    const rel = path.relative(project, path.resolve(e.parentPath, f)).replaceAll("\\", "/");
    if (rel.startsWith("node_modules/") && !UNUSED.test(rel.slice(13)) && !OCR_UNUSED.test(rel) && fs.statSync(rel, { throwIfNoEntry: false })?.isFile() && !files.has(`app/${rel}`)) missing.add(rel);
  }
}
if (missing.size) throw new Error(`Gói thiếu ${missing.size} file app cần:\n${[...missing].slice(0, 20).join("\n")}`);

for (const d of ["src/lib", "src/generated", "prisma", "public", "assets"]) if (fs.existsSync(d)) putDir(d, `app/${d}`);
for (const f of ["prisma.config.ts", "tsconfig.json"]) put(`app/${f}`, f);
put("app/khoi-dong.mjs", path.join(here, "khoi-dong.mjs"));
put("node/node.exe", process.execPath);
put("app/next.config.mjs", Buffer.from(stripTypeScriptTypes(read("next.config.ts"))));
const { name, version } = JSON.parse(read("package.json"));
put("app/package.json", Buffer.from(JSON.stringify({ name, version, private: true, type: "module" }, null, 2)));
put("HUONG-DAN.txt", Buffer.from(`\uFEFF${read(path.join(here, "HUONG-DAN.txt")).replace(/\r?\n/g, "\r\n")}`));

const bat = (args) => Buffer.from([
  "@echo off", "chcp 65001 >nul", "title StayFlow 11", 'cd /d "%~dp0"',
  'if not exist "node\\node.exe" goto zip', 'if not exist "app\\khoi-dong.mjs" goto zip',
  `"node\\node.exe" "app\\khoi-dong.mjs"${args}`, "if errorlevel 1 pause", "exit /b",
  ":zip", "echo Hay giai nen file zip truoc, roi mo lai file nay trong thu muc da giai nen.", "pause", "",
].join("\r\n"));
put("Chay-StayFlow.bat", bat(""));
put("Chay-cho-dien-thoai.bat", bat(" --wifi"));

const entries = [...files];
const content = {};
let next = 0;
await Promise.all(Array.from({ length: 16 }, async () => {
  while (next < entries.length) {
    const [to, from] = entries[next++];
    content[`${NAME}/${to}`] = typeof from === "string" ? await fs.promises.readFile(from) : from;
  }
}));
const target = path.resolve("dong-goi", `${NAME}.zip`);
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, zipSync(content, { level: 6 }));
const longest = Math.max(...entries.map(([to]) => to.length));
console.log(`File gửi đi: ${target}\n${entries.length} file, ${Math.round(fs.statSync(target).size / 1e6)} MB. Đường dẫn dài nhất: ${longest} ký tự.`);

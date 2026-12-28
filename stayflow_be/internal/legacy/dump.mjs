// Đọc toàn bộ bản cũ (SQLite) rồi in ra dạng JSON. Chỉ mở để đọc, không ghi gì xuống đĩa.
// Chạy bằng Node 24 trở lên, là bản mà app cũ cũng đang dùng, nên không phải cài thêm gì.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const file = resolve(process.argv[2]);
const url = pathToFileURL(file);
url.searchParams.set("mode", "ro");
// Không có file -wal, -journal nghĩa là không ai đang ghi dở: mở kiểu bất biến để SQLite không tạo file phụ nào cạnh dữ liệu cũ.
if (!existsSync(`${file}-wal`) && !existsSync(`${file}-journal`)) url.searchParams.set("immutable", "1");
const db = new DatabaseSync(url, { readOnly: true });
const check = Object.values(db.prepare("PRAGMA quick_check(1)").get())[0];
if (check !== "ok") throw new Error(`File dữ liệu cũ bị hỏng: ${check}`);

const skipTables = new Set(["Session", "_prisma_migrations"]);
const skipColumns = new Set(["Setting.mailPassword", "AuditLog.before", "AuditLog.after"]); // khóa bí mật và bản sao dữ liệu trước, sau khi sửa
const tables = {};
for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
  if (skipTables.has(name)) continue;
  const all = db.prepare(`PRAGMA table_info("${name}")`).all().map((c) => c.name);
  const columns = all.filter((c) => !skipColumns.has(`${name}.${c}`));
  tables[name] = db.prepare(`SELECT ${columns.map((c) => `"${c}"`).join(", ")} FROM "${name}"${all.includes("id") ? " ORDER BY id" : ""}`).all();
}
db.close();
process.stdout.write(JSON.stringify({ tables }));

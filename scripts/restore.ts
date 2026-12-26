/**
 * Khôi phục bằng dòng lệnh, dùng khi không mở được app. PHẢI TẮT APP TRƯỚC.
 *   npm run restore                                    xem danh sách
 *   npm run restore -- local|drive <tên file> [khóa]   khôi phục
 */
import { parseKey } from "../src/lib/backup/key";
import { listBackups, restoreBackup } from "../src/lib/backup/service";
import { formatDateTime } from "../src/lib/dates";
import { run } from "./_run";

run(async () => {
  const [place, name, key] = process.argv.slice(2);
  if (!place || !name) {
    const all = [...listBackups("local"), ...listBackups("drive")];
    if (all.length === 0) console.log("Chưa có bản sao lưu nào.");
    for (const b of all) console.log(`${b.place.padEnd(6)} ${b.name}  ${formatDateTime(b.createdAt)}`);
    return;
  }
  if (place !== "local" && place !== "drive") throw new Error('Nơi lưu phải là "local" hoặc "drive".');
  const { safetyBackup } = await restoreBackup(place, name, key ? parseKey(key) : undefined);
  console.log("Đã khôi phục. Mọi người cần đăng nhập lại.");
  if (safetyBackup) console.log(`Dữ liệu trước đó được giữ ở: ${safetyBackup}`);
});

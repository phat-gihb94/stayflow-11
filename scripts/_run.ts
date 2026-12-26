import "dotenv/config";
import { closeDatabase } from "../src/lib/db";

/** Chạy một lệnh và báo lỗi ngắn gọn thay vì in cả stack. */
export function run(main: () => Promise<void> | void) {
  Promise.resolve()
    .then(main)
    .catch((e) => {
      console.error(`Lỗi: ${e instanceof Error ? e.message : e}`);
      process.exitCode = 1;
    })
    .finally(closeDatabase);
}

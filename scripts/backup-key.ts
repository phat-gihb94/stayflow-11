import { ensureKey, formatKey } from "../src/lib/backup/key";
import { run } from "./_run";

run(() => {
  console.log("Khóa mã hóa sao lưu. In ra giấy, cất ở 2 nơi, không lưu trên Google Drive:\n");
  console.log(formatKey(ensureKey()));
});

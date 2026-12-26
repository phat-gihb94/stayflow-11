import { createBackup } from "../src/lib/backup/service";
import { run } from "./_run";

run(async () => {
  const { name, driveError } = await createBackup();
  console.log(`Đã sao lưu và kiểm tra: ${name}`);
  if (driveError) throw new Error(`Chưa chép được lên Google Drive: ${driveError}`);
});

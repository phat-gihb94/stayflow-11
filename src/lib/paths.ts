import path from "node:path";

/** Đọc biến môi trường mỗi lần gọi để kiểm thử có thể trỏ sang thư mục tạm. */
const fromEnv = (name: string, fallback: string) =>
  path.resolve(/* turbopackIgnore: true */ process.cwd(), process.env[name]?.trim() || fallback);

export const dataDir = () => fromEnv("DATA_DIR", "data");
export const backupDir = () => fromEnv("BACKUP_DIR", "backups");
export const dbFile = () => path.join(dataDir(), "stayflow.db");
export const uploadsDir = () => path.join(dataDir(), "uploads");
export const backupKeyFile = () => path.join(dataDir(), "backup.key");
export const backupStatusFile = () => path.join(dataDir(), "backup-status.json");
export const dbUrl = (file = dbFile()) => `file:${file.replaceAll("\\", "/")}`;

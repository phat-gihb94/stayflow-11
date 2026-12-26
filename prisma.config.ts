import "dotenv/config";
import { defineConfig } from "prisma/config";
import { dbUrl } from "./src/lib/paths";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // PRISMA_DB_URL chỉ dùng khi nâng cấp một bản sao lưu cũ trong lúc khôi phục.
  datasource: { url: process.env.PRISMA_DB_URL || dbUrl() },
});

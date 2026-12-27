-- Chỉ thêm bảng và cột mới có giá trị mặc định, dữ liệu đang có giữ nguyên.

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN "taxProfile" TEXT NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "TaxForm" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "year" INTEGER NOT NULL,
    "period" TEXT NOT NULL,
    "data" TEXT NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "TaxForm_year_period_key" ON "TaxForm"("year", "period");

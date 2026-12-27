-- Chỉ thêm cột và bảng mới, không dựng lại bảng cũ, nên dữ liệu đang có giữ nguyên.

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN "codePrefixes" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "Setting" ADD COLUMN "permitRemindDays" TEXT NOT NULL DEFAULT '14,7,3';

-- AlterTable
ALTER TABLE "BookingGuest" ADD COLUMN "permitRemindedAt" DATETIME;
ALTER TABLE "BookingGuest" ADD COLUMN "permitRemindedFor" TEXT;
ALTER TABLE "BookingGuest" ADD COLUMN "permitRemindedBy" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "UtilityReading" ADD COLUMN "waterPhotoPath" TEXT;

-- AlterTable
ALTER TABLE "Visitor" ADD COLUMN "idBackPath" TEXT;
ALTER TABLE "Visitor" ADD COLUMN "idFrontPath" TEXT;

-- CreateTable
CREATE TABLE "Note" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "content" TEXT NOT NULL,
    "doneAt" DATETIME,
    "doneById" INTEGER,
    "createdById" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Note_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Note_doneAt_idx" ON "Note"("doneAt");

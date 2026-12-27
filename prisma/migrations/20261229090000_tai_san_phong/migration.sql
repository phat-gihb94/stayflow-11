-- Chỉ thêm bảng và cột mới có giá trị mặc định, dữ liệu đang có giữ nguyên.

-- CreateTable
CREATE TABLE "RoomAsset" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "roomId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "price" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "RoomAsset_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BookingAsset" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "roomId" INTEGER NOT NULL,
    "assetId" INTEGER,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL,
    "condition" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BookingAsset_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BookingAsset_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "BookingAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "RoomAsset" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssetIssue" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingAssetId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "extraId" INTEGER,
    "maintenanceId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssetIssue_bookingAssetId_fkey" FOREIGN KEY ("bookingAssetId") REFERENCES "BookingAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssetIssue_extraId_fkey" FOREIGN KEY ("extraId") REFERENCES "BookingExtra" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AssetIssue_maintenanceId_fkey" FOREIGN KEY ("maintenanceId") REFERENCES "Maintenance" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "assetsCheckedAt" DATETIME;
ALTER TABLE "Booking" ADD COLUMN "assetsCheckedBy" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "RoomAsset_roomId_idx" ON "RoomAsset"("roomId");

-- CreateIndex
CREATE INDEX "BookingAsset_bookingId_idx" ON "BookingAsset"("bookingId");

-- CreateIndex
CREATE INDEX "BookingAsset_assetId_idx" ON "BookingAsset"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetIssue_extraId_key" ON "AssetIssue"("extraId");

-- CreateIndex
CREATE UNIQUE INDEX "AssetIssue_maintenanceId_key" ON "AssetIssue"("maintenanceId");

-- CreateIndex
CREATE INDEX "AssetIssue_bookingAssetId_idx" ON "AssetIssue"("bookingAssetId");


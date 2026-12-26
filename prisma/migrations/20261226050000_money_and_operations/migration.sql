-- AlterTable
ALTER TABLE "DepositEntry" ADD COLUMN "settlementId" TEXT;
ALTER TABLE "DepositEntry" ADD COLUMN "voidReason" TEXT;
ALTER TABLE "DepositEntry" ADD COLUMN "voidedAt" DATETIME;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "liveKey" TEXT;
ALTER TABLE "Invoice" ADD COLUMN "month" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "settlementId" TEXT;

-- CreateTable
CREATE TABLE "BookingExtra" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "invoiceId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BookingExtra_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BookingExtra_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Visitor" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "roomNumber" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "idType" TEXT NOT NULL DEFAULT 'CCCD',
    "idNumber" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "arrivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" DATETIME,
    "recordedById" INTEGER,
    CONSTRAINT "Visitor_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Visitor_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_InvoiceItem" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "invoiceId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "month" TEXT,
    "quantity" REAL NOT NULL DEFAULT 1,
    "unitPrice" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "oldReading" REAL,
    "newReading" REAL,
    "note" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "InvoiceItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_InvoiceItem" ("amount", "description", "id", "invoiceId", "newReading", "oldReading", "quantity", "type", "unitPrice") SELECT "amount", "description", "id", "invoiceId", "newReading", "oldReading", "quantity", "type", "unitPrice" FROM "InvoiceItem";
DROP TABLE "InvoiceItem";
ALTER TABLE "new_InvoiceItem" RENAME TO "InvoiceItem";
CREATE INDEX "InvoiceItem_invoiceId_idx" ON "InvoiceItem"("invoiceId");
CREATE TABLE "new_Maintenance" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "roomId" INTEGER,
    "equipment" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "reportedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performedDate" TEXT,
    "intervalDays" INTEGER,
    "nextDueDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Maintenance_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Maintenance" ("createdAt", "description", "equipment", "id", "intervalDays", "nextDueDate", "performedDate", "reportedAt", "roomId", "status", "updatedAt") SELECT "createdAt", "description", "equipment", "id", "intervalDays", "nextDueDate", "performedDate", "reportedAt", "roomId", "status", "updatedAt" FROM "Maintenance";
DROP TABLE "Maintenance";
ALTER TABLE "new_Maintenance" RENAME TO "Maintenance";
CREATE INDEX "Maintenance_status_nextDueDate_idx" ON "Maintenance"("status", "nextDueDate");
CREATE TABLE "new_Setting" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "propertyName" TEXT NOT NULL DEFAULT 'StayFlow 11',
    "propertyAddress" TEXT NOT NULL DEFAULT '',
    "checkInTime" TEXT NOT NULL DEFAULT '14:00',
    "checkOutTime" TEXT NOT NULL DEFAULT '12:00',
    "weekendDays" TEXT NOT NULL DEFAULT '5,6',
    "oddMonthTiers" TEXT NOT NULL DEFAULT '[{"maxNights":7,"percent":25},{"maxNights":14,"percent":50},{"maxNights":21,"percent":75}]',
    "bankBin" TEXT NOT NULL DEFAULT '',
    "bankName" TEXT NOT NULL DEFAULT '',
    "bankAccountNo" TEXT NOT NULL DEFAULT '',
    "bankAccountName" TEXT NOT NULL DEFAULT '',
    "electricUnitPrice" INTEGER,
    "waterUnitPrice" INTEGER,
    "idPhotoRetentionMonths" INTEGER NOT NULL DEFAULT 36,
    "taxThreshold" INTEGER NOT NULL DEFAULT 1000000000,
    "backupRemoteDir" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Setting" ("backupRemoteDir", "bankAccountName", "bankAccountNo", "bankBin", "bankName", "checkInTime", "checkOutTime", "electricUnitPrice", "id", "idPhotoRetentionMonths", "oddMonthTiers", "propertyAddress", "propertyName", "updatedAt", "version", "waterUnitPrice", "weekendDays") SELECT "backupRemoteDir", "bankAccountName", "bankAccountNo", "bankBin", "bankName", "checkInTime", "checkOutTime", "electricUnitPrice", "id", "idPhotoRetentionMonths", "oddMonthTiers", "propertyAddress", "propertyName", "updatedAt", "version", "waterUnitPrice", "weekendDays" FROM "Setting";
DROP TABLE "Setting";
ALTER TABLE "new_Setting" RENAME TO "Setting";
CREATE TABLE "new_UtilityReading" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "roomId" INTEGER NOT NULL,
    "bookingId" INTEGER,
    "readDate" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "electric" REAL,
    "water" REAL,
    "photoPath" TEXT,
    "invoiceId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UtilityReading_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "UtilityReading_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "UtilityReading_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_UtilityReading" ("bookingId", "createdAt", "electric", "id", "kind", "photoPath", "readDate", "roomId", "water") SELECT "bookingId", "createdAt", "electric", "id", "kind", "photoPath", "readDate", "roomId", "water" FROM "UtilityReading";
DROP TABLE "UtilityReading";
ALTER TABLE "new_UtilityReading" RENAME TO "UtilityReading";
CREATE INDEX "UtilityReading_roomId_readDate_idx" ON "UtilityReading"("roomId", "readDate");
CREATE INDEX "UtilityReading_bookingId_readDate_idx" ON "UtilityReading"("bookingId", "readDate");
CREATE INDEX "UtilityReading_invoiceId_idx" ON "UtilityReading"("invoiceId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "BookingExtra_bookingId_idx" ON "BookingExtra"("bookingId");

-- CreateIndex
CREATE INDEX "BookingExtra_invoiceId_idx" ON "BookingExtra"("invoiceId");

-- CreateIndex
CREATE INDEX "Visitor_bookingId_idx" ON "Visitor"("bookingId");

-- CreateIndex
CREATE INDEX "Visitor_arrivedAt_idx" ON "Visitor"("arrivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_liveKey_key" ON "Invoice"("liveKey");


-- Thông tin khách lưu trú phải giữ ít nhất 36 tháng; mức 12 tháng trước đây chỉ là giả định ban đầu.
UPDATE "Setting" SET "idPhotoRetentionMonths" = 36 WHERE "idPhotoRetentionMonths" < 36;

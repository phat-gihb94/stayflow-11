-- Chỉ thêm bảng và cột mới có giá trị mặc định, dữ liệu đang có giữ nguyên.

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN "privacyNoticeVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "privacyNoticeEn" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "DataRequest" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "guestId" INTEGER,
    "personName" TEXT NOT NULL,
    "contact" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "receivedDate" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "ackedAt" DATETIME,
    "extended" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" DATETIME,
    "doneBy" TEXT NOT NULL DEFAULT '',
    "result" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DataRequest_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "Guest" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LeaseRenewal" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "bookingId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "signDate" TEXT NOT NULL,
    "roomNumber" TEXT NOT NULL,
    "oldCheckOut" TEXT NOT NULL,
    "newCheckOut" TEXT NOT NULL,
    "oldPrice" INTEGER NOT NULL,
    "newPrice" INTEGER NOT NULL,
    "priceFrom" TEXT NOT NULL,
    "oldDeposit" INTEGER NOT NULL,
    "newDeposit" INTEGER NOT NULL,
    "signedPath" TEXT,
    "createdBy" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" DATETIME,
    CONSTRAINT "LeaseRenewal_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "DataRequest_doneAt_idx" ON "DataRequest"("doneAt");

-- CreateIndex
CREATE UNIQUE INDEX "LeaseRenewal_bookingId_number_key" ON "LeaseRenewal"("bookingId", "number");

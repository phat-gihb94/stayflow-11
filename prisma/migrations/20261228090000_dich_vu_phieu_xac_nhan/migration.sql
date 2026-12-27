-- Chỉ thêm bảng và cột mới có giá trị mặc định, dữ liệu đang có giữ nguyên.

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN "ownerIdIssueDate" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "ownerIdIssuePlace" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "confirmTitleVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "confirmTitleEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "confirmGreetingVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "confirmGreetingEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "confirmClosingVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "confirmClosingEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "cancelPolicyVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "cancelPolicyEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "houseRulesVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "houseRulesEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "coverPath" TEXT;
ALTER TABLE "Setting" ADD COLUMN "logoPath" TEXT;
ALTER TABLE "Setting" ADD COLUMN "mailUser" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "mailPassword" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Guest" ADD COLUMN "idIssueDate" TEXT;
ALTER TABLE "Guest" ADD COLUMN "idIssuePlace" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Guest" ADD COLUMN "idExpiry" TEXT;
ALTER TABLE "Guest" ADD COLUMN "permanentAddress" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN "confirmSentAt" DATETIME;
ALTER TABLE "Booking" ADD COLUMN "confirmSentTo" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Booking" ADD COLUMN "confirmSentBy" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "Service" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL DEFAULT '',
    "unit" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- AlterTable
ALTER TABLE "BookingExtra" ADD COLUMN "descriptionEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "BookingExtra" ADD COLUMN "serviceId" INTEGER REFERENCES "Service" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BookingExtra" ADD COLUMN "quantity" REAL NOT NULL DEFAULT 1;
ALTER TABLE "BookingExtra" ADD COLUMN "unitPrice" INTEGER;

-- AlterTable
ALTER TABLE "InvoiceItem" ADD COLUMN "descriptionEn" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "BookingExtra_serviceId_idx" ON "BookingExtra"("serviceId");

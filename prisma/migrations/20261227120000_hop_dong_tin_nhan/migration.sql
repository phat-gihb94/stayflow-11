-- Chỉ thêm cột mới có giá trị mặc định, dữ liệu đang có giữ nguyên.

-- AlterTable
ALTER TABLE "Setting" ADD COLUMN "ownerName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "ownerIdNumber" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "ownerAddress" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "contactPhone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "taxCode" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "arrivalGuideVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "arrivalGuideEn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "contractTermsVi" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Setting" ADD COLUMN "contractTermsEn" TEXT NOT NULL DEFAULT '';

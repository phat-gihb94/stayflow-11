/**
 * Xóa dữ liệu mẫu trước khi dùng thật. Giữ tài khoản, phòng và cấu hình.
 * Thêm --tat-ca để xóa cả booking, khách, chi phí, bảo trì, đồ thất lạc và hóa đơn điện nước bạn tự tạo lúc dùng thử.
 */
import { createBackup } from "../src/lib/backup/service";
import { db } from "../src/lib/db";
import { removeStored } from "../src/lib/files";
import { audit } from "../src/server/audit";
import { SAMPLE_PREFIX } from "../prisma/seed";
import { run } from "./_run";

run(async () => {
  const all = process.argv.includes("--tat-ca");
  const real = await db.booking.count({ where: { NOT: { code: { startsWith: SAMPLE_PREFIX } } } });
  if (real > 0 && !all)
    throw new Error(`Có ${real} booking do bạn tự tạo. Nếu đó chỉ là booking dùng thử, chạy: npm run db:clear-sample -- --tat-ca (xóa MỌI booking, khách, thu chi, bảo trì và đồ thất lạc).`);
  const { name } = await createBackup();
  const files = await db.$transaction(async (tx) => {
    const bookings = await tx.booking.findMany({ select: { id: true, contractPath: true, renewals: { select: { signedPath: true } } } });
    const bookingId = { in: bookings.map((b) => b.id) };
    const visitors = await tx.visitor.findMany({ where: { bookingId }, select: { idFrontPath: true, idBackPath: true } });
    const readings = await tx.utilityReading.findMany({ where: { bookingId }, select: { photoPath: true, waterPhotoPath: true } });
    await tx.payment.deleteMany({ where: { bookingId } });
    await tx.invoice.deleteMany({ where: { bookingId } });
    await tx.depositEntry.deleteMany({ where: { bookingId } });
    await tx.utilityReading.deleteMany({ where: { bookingId } });
    await tx.lostItem.deleteMany({ where: { bookingId } });
    // Người đến thăm, phụ thu và phụ lục gia hạn tự xóa theo booking.
    await tx.booking.deleteMany({ where: { id: bookingId } });
    if (all) {
      await tx.expense.deleteMany();
      await tx.maintenance.deleteMany();
      await tx.lostItem.deleteMany();
      await tx.utilityBill.deleteMany();
      await tx.dataRequest.deleteMany();
    }
    const guestWhere = all ? {} : { notes: "Dữ liệu mẫu" };
    const guests = await tx.guest.findMany({ where: guestWhere, select: { idFrontPath: true, idBackPath: true } });
    await tx.guest.deleteMany({ where: guestWhere });
    await tx.roomBlock.deleteMany({ where: { reason: { startsWith: "Dữ liệu mẫu" } } });
    await tx.room.updateMany({ data: { cleanStatus: "CLEAN" } });
    await audit(tx, null, { action: "CLEAR_SAMPLE", entity: "Booking", summary: `Xóa dữ liệu ${all ? "dùng thử" : "mẫu"} (${bookings.length} booking)` });
    return [...bookings.flatMap((b) => [b.contractPath, ...b.renewals.map((r) => r.signedPath)]), ...[...guests, ...visitors].flatMap((g) => [g.idFrontPath, g.idBackPath]), ...readings.flatMap((r) => [r.photoPath, r.waterPhotoPath])];
  });
  files.forEach(removeStored);
  console.log(`Đã xóa dữ liệu mẫu. Bản sao lưu trước khi xóa: ${name}`);
});

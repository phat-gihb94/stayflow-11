/** Xóa dữ liệu mẫu trước khi dùng thật. Giữ tài khoản, phòng và cấu hình. */
import { createBackup } from "../src/lib/backup/service";
import { db } from "../src/lib/db";
import { audit } from "../src/server/audit";
import { SAMPLE_PREFIX } from "../prisma/seed";
import { run } from "./_run";

run(async () => {
  const real = await db.booking.count({ where: { NOT: { code: { startsWith: SAMPLE_PREFIX } } } });
  if (real > 0) throw new Error(`Đã có ${real} booking thật. Lệnh này chỉ dùng trước khi vận hành.`);
  const { name } = await createBackup();
  await db.$transaction(async (tx) => {
    const bookings = await tx.booking.findMany({ select: { id: true } });
    const bookingId = { in: bookings.map((b) => b.id) };
    await tx.payment.deleteMany({ where: { bookingId } });
    await tx.invoice.deleteMany({ where: { bookingId } });
    await tx.depositEntry.deleteMany({ where: { bookingId } });
    await tx.utilityReading.deleteMany({ where: { bookingId } });
    await tx.lostItem.deleteMany({ where: { bookingId } });
    await tx.booking.deleteMany({ where: { id: bookingId } });
    await tx.guest.deleteMany({ where: { notes: "Dữ liệu mẫu" } });
    await tx.roomBlock.deleteMany({ where: { reason: { startsWith: "Dữ liệu mẫu" } } });
    await tx.room.updateMany({ data: { cleanStatus: "CLEAN" } });
    await audit(tx, null, { action: "CLEAR_SAMPLE", entity: "Booking", summary: `Xóa dữ liệu mẫu (${bookings.length} booking)` });
  });
  console.log(`Đã xóa dữ liệu mẫu. Bản sao lưu trước khi xóa: ${name}`);
});

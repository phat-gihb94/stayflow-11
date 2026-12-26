/** Khi cả hai quản lý đều quên mật khẩu: npm run user:reset-password -- <tên đăng nhập> */
import { db } from "../src/lib/db";
import { generatePassword, hashPassword } from "../src/lib/password";
import { audit } from "../src/server/audit";
import { run } from "./_run";

run(async () => {
  const username = process.argv[2]?.toLowerCase();
  const user = username && (await db.user.findUnique({ where: { username } }));
  if (!user) throw new Error("Hãy nhập đúng tên đăng nhập.");
  const password = generatePassword();
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: true, isActive: true, failedLogins: 0, lockedUntil: null },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await audit(tx, null, {
      action: "RESET_PASSWORD",
      entity: "User",
      entityId: user.id,
      summary: `Đặt lại mật khẩu cho ${user.username} bằng dòng lệnh trên máy chủ`,
    });
  });
  console.log(`Mật khẩu tạm của ${user.username}: ${password}`);
});

import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { addDays, today } from "../src/lib/dates";
import { closeDatabase, db } from "../src/lib/db";
import { generatePassword, hashPassword } from "../src/lib/password";
import { dataDir } from "../src/lib/paths";

export const SAMPLE_PREFIX = "MAU-";

const ROOMS = ["P101", "P201", "P202", "P301", "P302", "P401", "P402", "P501", "P502", "P601", "P602"];
const USERS = [
  { username: "quanly1", fullName: "Quản lý 1", role: "ADMIN" },
  { username: "quanly2", fullName: "Quản lý 2", role: "ADMIN" },
  { username: "xem1", fullName: "Người xem 1", role: "VIEWER" },
  { username: "xem2", fullName: "Người xem 2", role: "VIEWER" },
] as const;

async function seedUsers() {
  if ((await db.user.count()) > 0) return;
  const lines = ["Mật khẩu ban đầu. Mỗi người phải đổi khi đăng nhập lần đầu.", "Xóa file này sau khi đã đăng nhập xong.", ""];
  for (const u of USERS) {
    const password = generatePassword();
    await db.user.create({ data: { ...u, passwordHash: await hashPassword(password) } });
    lines.push(`${u.username.padEnd(10)} ${password}`);
  }
  const file = path.join(dataDir(), "mat-khau-ban-dau.txt");
  fs.writeFileSync(file, `${lines.join("\r\n")}\r\n`, { mode: 0o600 });
  console.log(`Đã tạo 4 tài khoản. Mật khẩu ban đầu nằm trong: ${file}`);
}

async function seedRooms() {
  if ((await db.room.count()) > 0) return;
  await db.room.createMany({
    data: ROOMS.map((roomNumber) => ({
      roomNumber,
      floor: Number(roomNumber[1]),
      dailyPrice: 500_000,
      weekendPrice: 600_000,
      monthlyPrice: 8_000_000,
    })),
  });
  console.log("Đã tạo 11 phòng với giá mẫu.");
}

async function seedBookings() {
  if ((await db.booking.count()) > 0) return;
  const t = today();
  const room = async (n: string) => (await db.room.findUniqueOrThrow({ where: { roomNumber: n } })).id;
  const guest = (fullName: string, nationality: string, idNumber: string) =>
    db.guest.create({
      data: {
        fullName,
        nationality,
        idNumber,
        idType: nationality === "VN" ? "CCCD" : "PASSPORT",
        notes: "Dữ liệu mẫu",
      },
    });

  // Dài hạn, đang ở, đã khai báo, đã cọc 1 tháng
  const g1 = await guest("Minh-jun Kim (mẫu)", "KR", "M00000001");
  await db.booking.create({
    data: {
      code: `${SAMPLE_PREFIX}001`,
      roomId: await room("P201"),
      primaryGuestId: g1.id,
      type: "LONG_TERM",
      checkInDate: addDays(t, -40),
      checkOutDate: addDays(t, 140),
      actualCheckInAt: new Date(Date.now() - 40 * 86_400_000),
      monthlyPrice: 8_000_000,
      depositRequired: 8_000_000,
      stays: { create: { roomId: await room("P201"), fromDate: addDays(t, -40), toDate: addDays(t, 140) } },
      status: "CHECKED_IN",
      guests: { create: { guestId: g1.id, arrivedAt: new Date(), declaredAt: new Date() } },
      readings: { create: { roomId: await room("P201"), readDate: addDays(t, -40), kind: "MOVE_IN", electric: 1200, water: 85 } },
      depositEntries: { create: { type: "RECEIVED", amount: 8_000_000, date: addDays(t, -40), method: "TRANSFER" } },
    },
  });

  const shortStay = async (
    n: number,
    roomNumber: string,
    g: { id: number },
    from: number,
    nights: number,
    status: "CHECKED_IN" | "CONFIRMED",
  ) => {
    const checkIn = addDays(t, from);
    await db.booking.create({
      data: {
        code: `${SAMPLE_PREFIX}00${n}`,
        roomId: await room(roomNumber),
        primaryGuestId: g.id,
        type: "SHORT_TERM",
        checkInDate: checkIn,
        checkOutDate: addDays(checkIn, nights),
        actualCheckInAt: status === "CHECKED_IN" ? new Date() : null,
        status,
        stays: { create: { roomId: await room(roomNumber), fromDate: checkIn, toDate: addDays(checkIn, nights) } },
        guests: { create: { guestId: g.id, arrivedAt: status === "CHECKED_IN" ? new Date() : null } },
        nights: { create: Array.from({ length: nights }, (_, i) => ({ date: addDays(checkIn, i), price: 500_000 })) },
      },
    });
  };
  await shortStay(2, "P302", await guest("Emma Wilson (mẫu)", "GB", "P00000002"), -1, 3, "CHECKED_IN"); // chưa khai báo
  await shortStay(3, "P401", await guest("Nguyễn Văn An (mẫu)", "VN", "001000000003"), 0, 2, "CHECKED_IN");
  await shortStay(4, "P101", await guest("Lucas Martin (mẫu)", "FR", "X00000004"), 3, 4, "CONFIRMED");
  await db.room.update({ where: { roomNumber: "P502" }, data: { cleanStatus: "DIRTY" } });
  await db.roomBlock.create({ data: { roomId: await room("P601"), startDate: t, endDate: addDays(t, 3), reason: "Dữ liệu mẫu: sửa máy lạnh" } });
  console.log("Đã tạo 4 booking mẫu (mã bắt đầu bằng MAU-).");
}

async function main() {
  await db.setting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  await seedUsers();
  await seedRooms();
  if (!process.argv.includes("--no-sample")) await seedBookings();
}

if (process.argv[1]?.replaceAll("\\", "/").endsWith("prisma/seed.ts")) {
  main()
    .finally(closeDatabase)
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    });
}

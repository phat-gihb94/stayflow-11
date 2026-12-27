import nodemailer, { type SendMailOptions } from "nodemailer";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { assertCan, type Actor } from "@/lib/permissions";
import { openSecret, sealSecret } from "@/lib/secret";
import { parse } from "@/lib/validate";
import { audit } from "./audit";
import { getSettingRow } from "./settings";

export const isEmail = (v: string) => z.email().safeParse(v).success;
type Account = { user: string; pass: string; name: string };

/** Thay được trong kiểm thử để không gửi thư thật. */
export const mailer = {
  open: ({ user, pass }: Account): { sendMail: (m: SendMailOptions) => Promise<unknown> } =>
    nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass }, connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 45_000 }),
};

async function account(): Promise<Account | null> {
  const s = await getSettingRow();
  const pass = openSecret(s.mailPassword);
  return s.mailUser && pass ? { user: s.mailUser, pass, name: s.propertyName } : null;
}

/** `locked`: đã nhập nhưng không mở được nữa, phải nhập lại. */
export async function mailState(actor: Actor) {
  assertCan(actor, "operate");
  const s = await getSettingRow();
  const ready = !!(await account());
  return { ready, user: s.mailUser, locked: !!s.mailPassword && !ready };
}

const schema = z.object({
  mailUser: z.string().trim().toLowerCase().refine(isEmail, "Địa chỉ email không đúng."),
  /** Google hiện 16 chữ thành 4 nhóm. Chặn mật khẩu Gmail thường để không ai lưu nhầm vào đây. */
  mailPassword: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .refine((v) => /^[a-z]{16}$/i.test(v), "Mật khẩu ứng dụng gồm đúng 16 chữ cái do Google tạo, không phải mật khẩu Gmail bạn hay dùng."),
});

export async function saveMail(actor: Actor, raw: unknown) {
  assertCan(actor, "settings");
  const input = parse(schema, raw);
  await db.$transaction(async (tx) => {
    await tx.setting.update({ where: { id: 1 }, data: { mailUser: input.mailUser, mailPassword: sealSecret(input.mailPassword) } });
    await audit(tx, actor, { action: "UPDATE", entity: "Setting", entityId: 1, summary: `Cài email gửi thư: ${input.mailUser}` });
  });
}

export async function removeMail(actor: Actor) {
  assertCan(actor, "settings");
  await db.$transaction(async (tx) => {
    await tx.setting.update({ where: { id: 1 }, data: { mailUser: "", mailPassword: "" } });
    await audit(tx, actor, { action: "UPDATE", entity: "Setting", entityId: 1, summary: "Gỡ email gửi thư" });
  });
}

/** Lỗi của máy chủ thư đổi thành câu nói rõ phải làm gì. */
function explain(e: unknown): AppError {
  const { code, responseCode } = (e ?? {}) as { code?: string; responseCode?: number };
  if (code === "EAUTH" || responseCode === 535) return new AppError("Gmail không nhận mật khẩu ứng dụng. Quản lý tạo lại mật khẩu ứng dụng rồi nhập vào Cài đặt, mục Phiếu và email.");
  if (code === "EENVELOPE" || responseCode === 550 || responseCode === 553) return new AppError("Gmail từ chối địa chỉ người nhận. Hãy kiểm tra lại email của khách.");
  if (responseCode === 552 || responseCode === 421 || responseCode === 454 || code === "EMESSAGE") return new AppError("Gmail tạm thời không gửi được thư này. Hãy thử lại sau ít phút.");
  if (["EDNS", "ENOTFOUND", "ECONNECTION", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "ESOCKET", "ETLS"].includes(code ?? "")) return new AppError("Không kết nối được tới Gmail. Kiểm tra mạng của máy đang chạy app rồi thử lại.");
  console.error(e);
  return new AppError("Chưa gửi được thư. Hãy thử lại, hoặc dùng cách tự gửi.");
}

export async function sendMail(message: { to: string; subject: string; text: string; html?: string; attachments?: SendMailOptions["attachments"] }) {
  const from = await account();
  if (!from) throw new AppError("Chưa cài email gửi thư. Quản lý cài ở Cài đặt, mục Phiếu và email.");
  if (!isEmail(message.to)) throw new AppError("Email của khách chưa đúng. Hãy sửa ở hồ sơ khách.");
  try {
    await mailer.open(from).sendMail({ from: { name: from.name, address: from.user }, ...message });
  } catch (e) {
    throw explain(e);
  }
}

/** Gửi một thư thử tới chính địa chỉ đã cài, không gửi cho khách. */
export async function testMail(actor: Actor) {
  assertCan(actor, "settings");
  const { mailUser, propertyName } = await getSettingRow();
  await sendMail({ to: mailUser, subject: `Thư thử từ ${propertyName}`, text: "App gửi thư được rồi. Thư xác nhận đặt phòng sẽ đi từ địa chỉ này." });
  await audit(db, actor, { action: "EMAIL", entity: "Setting", entityId: 1, summary: `Gửi thư thử tới ${mailUser}` });
}

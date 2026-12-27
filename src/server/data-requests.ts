import { z } from "zod";
import { DATA_REQUEST_KIND, nextStep, requestDue } from "@/lib/data-request";
import { today } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { can, assertCan, type Actor } from "@/lib/permissions";
import { privacyNotice } from "@/lib/slip";
import { parse, STALE, zDay, zId, zText, zVersion } from "@/lib/validate";
import { audit } from "./audit";
import { getSettingRow } from "./settings";

/** Sổ yêu cầu về dữ liệu cá nhân. App chỉ nhắc hạn và ghi kết quả; việc xóa hay sửa do quản lý tự làm trong hồ sơ khách. */

const kinds = Object.keys(DATA_REQUEST_KIND) as (keyof typeof DATA_REQUEST_KIND)[];
const addSchema = z.object({
  guestId: z.preprocess((v) => (v === "" || v == null ? undefined : v), zId.optional()),
  personName: zText(100),
  contact: zText(100),
  kind: z.enum(kinds, "Hãy chọn yêu cầu."),
  receivedDate: zDay.refine((v) => v <= today(), "Không chọn ngày trong tương lai."),
  note: zText(1000),
});

export async function addDataRequest(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const { guestId, ...input } = parse(addSchema, raw);
  await db.$transaction(async (tx) => {
    const guest = guestId ? await tx.guest.findUnique({ where: { id: guestId }, select: { fullName: true, phone: true, email: true } }) : null;
    if (guestId && !guest) throw new AppError("Không tìm thấy khách.");
    const personName = guest?.fullName ?? input.personName;
    if (!personName) throw new AppError("Hãy nhập tên người yêu cầu.", { personName: "Hãy nhập tên." });
    const row = await tx.dataRequest.create({ data: { ...input, guestId, personName, contact: input.contact || guest?.phone || guest?.email || "" } });
    await audit(tx, actor, { action: "CREATE", entity: "DataRequest", entityId: row.id, summary: `Ghi yêu cầu về dữ liệu của ${personName}: ${DATA_REQUEST_KIND[input.kind]}` });
  });
}

/** Yêu cầu còn mở, đúng phiên bản. Sai thì cả giao dịch bị hủy. */
async function claim(tx: Tx, { id, version }: { id: number; version: number }) {
  const { count } = await tx.dataRequest.updateMany({ where: { id, version, doneAt: null }, data: { version: { increment: 1 } } });
  if (count === 0) throw new AppError(STALE);
  return tx.dataRequest.findUniqueOrThrow({ where: { id } });
}
const ref = z.object({ id: zId, version: zVersion });

export async function acknowledgeRequest(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(ref, raw);
  await db.$transaction(async (tx) => {
    const r = await claim(tx, input);
    if (r.ackedAt) throw new AppError(STALE);
    await tx.dataRequest.update({ where: { id: r.id }, data: { ackedAt: new Date() } });
    await audit(tx, actor, { action: "UPDATE", entity: "DataRequest", entityId: r.id, summary: `Đã báo nhận yêu cầu về dữ liệu của ${r.personName}` });
  });
}

export async function extendRequest(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(ref, raw);
  await db.$transaction(async (tx) => {
    const r = await claim(tx, input);
    if (r.extended) throw new AppError("Yêu cầu này đã gia hạn một lần rồi.");
    if (requestDue(r) < today()) throw new AppError("Đã quá hạn nên không gia hạn được nữa. Hãy làm xong sớm nhất có thể.");
    await tx.dataRequest.update({ where: { id: r.id }, data: { extended: true } });
    await audit(tx, actor, { action: "UPDATE", entity: "DataRequest", entityId: r.id, summary: `Gia hạn trả lời yêu cầu về dữ liệu của ${r.personName}` });
  });
}

export async function finishRequest(actor: Actor, raw: unknown) {
  assertCan(actor, "operate");
  const input = parse(ref.extend({ result: zText(1000) }), raw);
  if (!input.result) throw new AppError("Hãy ghi đã làm gì cho khách.", { result: "Cần ghi kết quả." });
  await db.$transaction(async (tx) => {
    const r = await claim(tx, input);
    await tx.dataRequest.update({ where: { id: r.id }, data: { doneAt: new Date(), doneBy: actor.fullName, result: input.result } });
    await audit(tx, actor, { action: "UPDATE", entity: "DataRequest", entityId: r.id, summary: `Xong yêu cầu về dữ liệu của ${r.personName}: ${DATA_REQUEST_KIND[r.kind]}` });
  });
}

const DONE_SHOWN = 100;
export async function listDataRequests(actor: Actor, day = today()) {
  assertCan(actor, "sensitive");
  const include = { guest: { select: { id: true, idFrontPath: true, idBackPath: true } } } as const;
  const [open, done] = await Promise.all([
    db.dataRequest.findMany({ where: { doneAt: null }, include }),
    db.dataRequest.findMany({ where: { doneAt: { not: null } }, include, orderBy: { doneAt: "desc" }, take: DONE_SHOWN }),
  ]);
  const view = ({ guest, ...r }: (typeof open)[number]) => ({ ...r, hasPhoto: !!(guest?.idFrontPath || guest?.idBackPath), finalDue: requestDue(r), step: nextStep(r, day) });
  return { open: open.map(view).sort((a, b) => a.step.due.localeCompare(b.step.due)), done: done.map(view) };
}

/** Cho trang Tổng quan. Người chỉ xem không thấy ai yêu cầu gì. */
export async function openDataRequests(actor: Actor, day = today()) {
  if (!can(actor, "operate")) return [];
  const rows = await db.dataRequest.findMany({ where: { doneAt: null }, select: { id: true, personName: true, kind: true, receivedDate: true, extended: true, ackedAt: true } });
  return rows.map((r) => ({ ...r, step: nextStep(r, day) })).sort((a, b) => a.step.due.localeCompare(b.step.due));
}

/** Bản thông báo in để ở quầy, cùng nội dung với phiếu nhận phòng. */
export async function getPrivacyNotice(actor: Actor) {
  assertCan(actor, "operate");
  const s = await getSettingRow();
  return { property: { name: s.propertyName, address: s.propertyAddress, phone: s.contactPhone }, block: privacyNotice({ vi: s.privacyNoticeVi, en: s.privacyNoticeEn }, { property: s.propertyName, phone: s.contactPhone, keepMonths: s.idPhotoRetentionMonths }) };
}

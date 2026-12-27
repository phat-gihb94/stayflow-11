"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isForeign } from "@/lib/declaration";
import { AppError } from "@/lib/errors";
import type { Actor } from "@/lib/permissions";
import { upload, uploadPapers } from "@/lib/upload";
import * as bookings from "@/server/bookings";
import * as declarations from "@/server/declarations";
import * as guests from "@/server/guests";
import * as permits from "@/server/permits";
import * as renewals from "@/server/renewals";
import * as rooms from "@/server/rooms";
import { getActor, runAction, toFailure, type ActionState } from "@/server/session";

const refresh = () => revalidatePath("/", "layout");
const run = (message: string, job: (actor: Actor) => Promise<unknown>) =>
  runAction(async (actor) => {
    await job(actor);
    refresh();
    return { message };
  });

/** Gộp các ô "prices.2027-01-04" thành { prices: { "2027-01-04": ... } }. */
function fields(data: FormData) {
  const prices: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [k, v] of data) {
    if (k.startsWith("prices.")) prices[k.slice(7)] = v;
    else rest[k] = v;
  }
  return { ...rest, prices };
}

// ───────────── Tra cứu khi điền form ─────────────

export type Quote = { ok: true; data: Awaited<ReturnType<typeof bookings.quote>> } | { ok: false; message: string };

export async function quoteAction(roomId: number, from: string, to: string): Promise<Quote> {
  try {
    const actor = await getActor();
    if (!actor) throw new AppError("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
    return { ok: true, data: await bookings.quote(actor, { roomId, from, to }) };
  } catch (e) {
    const failure = toFailure(e);
    return { ok: false, message: Object.values(failure?.fieldErrors ?? {})[0] ?? failure?.message ?? "" };
  }
}

export async function searchGuestsAction(q: string) {
  const actor = await getActor();
  if (!actor || typeof q !== "string" || q.trim().length < 2) return [];
  return (await guests.searchGuests(actor, q, 8)).map(({ id, fullName, nationality, phone, idNumber, residencePermitExpiry }) => ({
    id,
    fullName,
    nationality,
    permitExpiry: isForeign(nationality) ? residencePermitExpiry : null,
    detail: [idNumber, phone].filter(Boolean).join(" · "),
  }));
}

// ───────────── Booking ─────────────

export async function createBookingAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    const { id } = await bookings.createBooking(actor, fields(data));
    refresh();
    redirect(`/dat-phong/${id}`);
  });
}

export async function updateBookingAction(_: ActionState, data: FormData) {
  return run("Đã lưu.", (a) => bookings.updateBooking(a, fields(data)));
}
export async function changePricesAction(_: ActionState, data: FormData) {
  return run("Đã đổi giá.", (a) => bookings.changePrices(a, fields(data)));
}
export async function changeDatesAction(_: ActionState, data: FormData) {
  return run("Đã đổi ngày.", (a) => bookings.changeDates(a, fields(data)));
}
export async function moveRoomAction(_: ActionState, data: FormData) {
  return run("Đã chuyển phòng.", (a) => bookings.moveRoom(a, fields(data)));
}
export async function cancelBookingAction(_: ActionState, data: FormData) {
  return run("Đã cập nhật booking.", (a) => bookings.cancelBooking(a, fields(data)));
}
export async function undoCheckInAction(_: ActionState, data: FormData) {
  return run("Đã hoàn tác nhận phòng.", (a) => bookings.undoCheckIn(a, fields(data)));
}
export async function checkOutAction(_: ActionState, data: FormData) {
  return run("Đã trả phòng.", (a) => bookings.checkOut(a, fields(data)));
}

/** Khách đến sớm: dời ngày rồi vào thẳng các bước nhận phòng. */
export async function arriveEarlyAction(_: ActionState, data: FormData) {
  return run("Đã đổi ngày nhận phòng thành hôm nay.", (a) => bookings.arriveEarly(a, fields(data)));
}

/** Nhận phòng xong thì sang thẳng màn hình khai báo lưu trú. */
export async function checkInAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    await bookings.checkIn(actor, fields(data), { electric: await upload(data, "electricPhoto"), water: await upload(data, "waterPhoto") });
    refresh();
    const booking = await bookings.getBooking(actor, Number(data.get("id")));
    const kind = booking?.guests.some((g) => isForeign(g.nationality)) ? "nuoc-ngoai" : "viet-nam";
    redirect(`/khai-bao?loai=${kind}`);
  });
}

export async function createRenewalAction(_: ActionState, data: FormData) {
  return runAction(async (actor) => {
    const { bookingId, number } = await renewals.createRenewal(actor, Object.fromEntries(data));
    refresh();
    redirect(`/dat-phong/${bookingId}/gia-han/${number}`);
  });
}
export async function cancelRenewalAction(_: ActionState, data: FormData) {
  return run("Đã hủy phụ lục.", (a) => renewals.cancelRenewal(a, Object.fromEntries(data)));
}
export async function saveSignedAddendumAction(_: ActionState, data: FormData) {
  return run("Đã lưu bản đã ký.", async (a) => {
    const file = await upload(data, "signed");
    if (!file) throw new AppError("Hãy chọn file.", { signed: "Chưa chọn file PDF." });
    await renewals.saveSignedAddendum(a, Number(data.get("renewalId")), file);
  });
}
export async function saveContractAction(_: ActionState, data: FormData) {
  return run("Đã lưu hợp đồng.", async (a) => {
    const file = await upload(data, "contract");
    if (!file) throw new AppError("Hãy chọn file.", { contract: "Chưa chọn file PDF." });
    await bookings.saveContract(a, Number(data.get("id")), file);
  });
}

// ───────────── Khách và khai báo ─────────────

export async function addBookingGuestAction(_: ActionState, data: FormData) {
  return run("Đã thêm người ở.", (a) => guests.addBookingGuest(a, fields(data)));
}
export async function removeBookingGuestAction(_: ActionState, data: FormData) {
  return run("Đã cập nhật.", (a) => guests.removeBookingGuest(a, Number(data.get("id"))));
}
export async function updateGuestAction(_: ActionState, data: FormData) {
  return run("Đã lưu thông tin khách.", (a) => guests.updateGuest(a, fields(data)));
}
export async function savePhotosAction(_: ActionState, data: FormData) {
  return run("Đã lưu ảnh.", async (a) => guests.savePhotos(a, Number(data.get("id")), await uploadPapers(data)));
}
export type Papers = { ok: true; data: Awaited<ReturnType<typeof guests.readGuestPapers>> } | { ok: false; message: string };

export async function readPapersAction(guestId: number): Promise<Papers> {
  try {
    const actor = await getActor();
    if (!actor) throw new AppError("Phiên đăng nhập đã hết. Hãy đăng nhập lại.");
    return { ok: true, data: await guests.readGuestPapers(actor, guestId) };
  } catch (e) {
    return { ok: false, message: toFailure(e)?.message ?? "" };
  }
}
export async function deletePhotosAction(_: ActionState, data: FormData) {
  return run("Đã xóa ảnh.", (a) => guests.deletePhotos(a, Number(data.get("id"))));
}
export async function markDeclaredAction(_: ActionState, data: FormData) {
  return run("Đã đánh dấu khai báo.", (a) => declarations.markDeclared(a, Number(data.get("id")), String(data.get("declarationRef") ?? "")));
}
export async function markManyDeclaredAction(_: ActionState, data: FormData) {
  return run("Đã đánh dấu khai báo.", (a) => declarations.markManyDeclared(a, data.getAll("id").map(Number)));
}
export async function unmarkDeclaredAction(_: ActionState, data: FormData) {
  return run("Đã bỏ đánh dấu.", (a) => declarations.unmarkDeclared(a, Number(data.get("id"))));
}

export async function markRemindedAction(_: ActionState, data: FormData) {
  return run("Đã ghi là đã nhắc.", (a) => permits.markReminded(a, Number(data.get("id"))));
}

// ───────────── Phòng, giá, dọn phòng ─────────────

export async function updateRoomAction(_: ActionState, data: FormData) {
  return run("Đã lưu phòng.", (a) => rooms.updateRoom(a, fields(data)));
}
export async function blockRoomAction(_: ActionState, data: FormData) {
  return run("Đã khóa phòng.", (a) => rooms.blockRoom(a, fields(data)));
}
export async function unblockRoomAction(_: ActionState, data: FormData) {
  return run("Đã mở lại phòng.", (a) => rooms.unblockRoom(a, Number(data.get("id"))));
}
export async function markCleanAction(_: ActionState, data: FormData) {
  return run("Đã dọn xong.", (a) => rooms.markClean(a, Number(data.get("id"))));
}
export async function markDirtyAction(_: ActionState, data: FormData) {
  return run("Đã chuyển sang chờ dọn.", (a) => rooms.markDirty(a, Number(data.get("id"))));
}
export async function setRatesAction(_: ActionState, data: FormData) {
  return run("Đã đặt giá.", (a) => rooms.setRates(a, { ...fields(data), roomIds: data.getAll("roomIds") }));
}
export async function deleteRatesAction(_: ActionState, data: FormData) {
  return run("Đã xóa giá.", (a) => rooms.deleteRates(a, String(data.get("ids")).split(",").map(Number).filter(Number.isInteger)));
}

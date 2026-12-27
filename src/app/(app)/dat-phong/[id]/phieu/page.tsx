import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Bill } from "@/components/bill";
import { formatDay } from "@/lib/dates";
import { ITEM_TYPE } from "@/lib/labels";
import { groupNights } from "@/lib/pricing";
import { formatPeriod } from "@/lib/rent";
import { getBooking } from "@/server/bookings";
import { signedExtra } from "@/server/invoices";
import { getMoney } from "@/server/money";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Phiếu báo tiền" };

export default async function ShortBillPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requirePage("operate");
  const id = Number((await params).id);
  const booking = await getBooking(actor, id);
  if (!booking) notFound();
  if (booking.type === "LONG_TERM") redirect(`/dat-phong/${id}`);
  const money = (await getMoney(actor, id))!;
  const groups = groupNights(booking.nights);
  return (
    <>
      <p className="mb-4 text-sm print:hidden">
        <Link href={`/dat-phong/${id}`} className="text-primary underline-offset-4 hover:underline">
          Về booking {booking.code}
        </Link>
      </p>
      <Bill
        title="Phiếu báo tiền phòng"
        titleEn="Room bill"
        number={booking.code}
        guestName={booking.primaryGuest.fullName}
        roomNumber={booking.room.roomNumber}
        period={`${formatDay(booking.checkInDate)} đến ${formatDay(booking.checkOutDate)}`}
        lines={[
          ...groups.map((g) => ({ key: g.from, type: "ROOM" as const, description: `Tiền phòng ${g.nights > 1 ? formatPeriod(g.from, g.to) : formatDay(g.from)}`, amount: g.price * g.nights, note: `${g.nights} x ${g.price.toLocaleString("vi-VN")}` })),
          ...money.extraList.map((e) => ({ key: `x${e.id}`, type: e.type, description: e.description || ITEM_TYPE[e.type], descriptionEn: e.descriptionEn, amount: signedExtra(e) })),
        ]}
        total={money.total}
        paid={money.paid}
        due={money.due}
        isVoid={booking.status === "CANCELLED" || booking.status === "NO_SHOW"}
      />
    </>
  );
}

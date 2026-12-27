import { bookingQuery } from "@/lib/booking-query";
import { today } from "@/lib/dates";
import { exportBookings } from "@/server/bookings";
import { serveFile } from "@/server/download";

export async function GET(request: Request) {
  const q = Object.fromEntries(new URL(request.url).searchParams);
  return serveFile(async (actor) => ({
    body: await exportBookings(actor, bookingQuery(q)),
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    name: `dat-phong-${today()}.xlsx`,
  }));
}

import type { Metadata } from "next";
import { BookingForm } from "@/components/booking-form";
import { CountryOptions } from "@/components/country-options";
import { PageHeader } from "@/components/page-header";
import { isDay, today } from "@/lib/dates";
import { roomOptions } from "@/server/bookings";
import { requirePage } from "@/server/session";

export const metadata: Metadata = { title: "Tạo booking" };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<{ phong?: string; ngay?: string }> }) {
  const actor = await requirePage("operate");
  const { phong, ngay } = await searchParams;
  const rooms = await roomOptions(actor);
  const from = ngay && isDay(ngay) ? ngay : today();
  return (
    <>
      <PageHeader title="Tạo booking" />
      <BookingForm
        key={`${phong}|${from}`}
        rooms={rooms}
        roomId={rooms.find((r) => r.id === Number(phong))?.id}
        from={from}
        countryOptions={<CountryOptions />}
      />
    </>
  );
}

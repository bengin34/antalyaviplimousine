import { useLoaderData } from "react-router";
import { hotelBySlug } from "../../../src/hotels.js";
import { hotelUnitPrice } from "../../../src/hotel-transfer-pricing.js";
import { CookieConsent } from "../components/CookieConsent";
import { HotelPage } from "../components/HotelPage";
import { LanguageProvider } from "../i18n";
import { LandOfLegendsBookingCopyProvider } from "../lib/land-of-legends-booking-copy";
import { landOfLegendsBookingCopy, pageMessages } from "../lib/page-data.server";
import { hotelMeta } from "../lib/seo";

export function loader({ params }: { params: Record<string, string | undefined> }) {
  const hotel = hotelBySlug(params.hotelSlug ?? "");
  if (!hotel) throw new Response("Not found", { status: 404 });
  return {
    language: "de" as const,
    hotel,
    // Worked out here so the page does not ship the distance table.
    fareFloor: { vito: hotelUnitPrice(hotel.name, "vito", 0), sprinter: hotelUnitPrice(hotel.name, "sprinter", 0) },
    meta: hotelMeta(hotel.slug),
    messages: pageMessages("de"),
    landOfLegendsBooking: landOfLegendsBookingCopy("de"),
  };
}

export const meta = ({ loaderData }: { loaderData?: ReturnType<typeof loader> }) => loaderData?.meta ?? [];

export default function HotelRoute() {
  const { hotel, fareFloor, messages, landOfLegendsBooking } = useLoaderData<typeof loader>();
  return (
    <LanguageProvider initialLanguage="de" messages={messages}>
      <LandOfLegendsBookingCopyProvider copy={landOfLegendsBooking}>
        <HotelPage hotel={hotel} fareFloor={fareFloor} />
      </LandOfLegendsBookingCopyProvider>
      <CookieConsent />
    </LanguageProvider>
  );
}

import { zodResolver } from "@hookform/resolvers/zod";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, type FieldError, type FieldErrors } from "react-hook-form";
import { LazyPhoneInput, preloadPhoneInput } from "./LazyPhoneInput";
import { bookableRouteSlugs, routeCatalog } from "../../../src/routes.js";
import { useLanguage } from "../i18n";
import { HotelCombobox } from "./HotelCombobox";
import { loadedHotelData, preloadHotelData, type IndexedHotel } from "../lib/hotel-data";
import { landOfLegendsLanguageFor, landOfLegendsPath } from "../lib/land-of-legends-languages";
import { useLandOfLegendsBookingCopy } from "../lib/land-of-legends-booking-copy";
import { Icon } from "./Icon";
import {
  buildPublicBookingPayload,
  confirmedPriceCopy,
  createPublicBookingSchema,
  inclusiveDayCount,
  isDepartureJourney,
  journeyTouchesAirport,
  needsDropoffHotel,
  needsPickupTime,
  pricedRouteSlug,
  quoteFor,
  vitoFits as vitoFitsCapacity,
  MAX_GOLF_BAGS,
  MAX_STROLLERS,
  dailyRateFor,
  ultraLuxOf,
  ultraLuxVehicles,
  vehicleMaxGuests,
  type PublicBookingValues,
} from "../lib/booking";
import { shouldApplyFlightArrival, verifyFlightNumber, type FlightResult } from "../lib/flight-verification";
import { domain } from "../lib/site";
import { UltraLuxPicker } from "./UltraLuxPicker";
import { ultraLuxCopy } from "../lib/ultra-lux-copy";
import { track } from "../lib/track";
import { useLivePrices } from "../lib/live-prices";

/**
 * The Land of Legends form (its schema, hotel distances and pricing) is only
 * needed once a visitor picks the day trip, so it is fetched then - or a
 * moment earlier, when the pointer or focus reaches that option.
 */
const loadLandOfLegendsForm = () => import("./LandOfLegendsForm");
const LandOfLegendsForm = lazy(() => loadLandOfLegendsForm().then((module) => ({ default: module.LandOfLegendsForm })));
const preloadLandOfLegendsForm = () => {
  void loadLandOfLegendsForm();
};

/** Holds the form's place while its chunk arrives, so the card does not jump. */
function LandOfLegendsFormPlaceholder() {
  return <div className="lol-form" aria-busy="true" style={{ minHeight: "40rem" }} />;
}

const faqUrlForLanguage = (language: string) =>
  `${domain}${language === "en" ? "" : `/${language}`}/#faq`;

type RouteSelection = { route: string; vehicle: "vito" | "sprinter"; nonce: number; hotel?: IndexedHotel };

const step1Fields = ["tripType", "pickup", "destination", "vehicle", "guests", "hotelName", "dropoffHotelName"] as const;
const contactFields = ["customerName", "customerPhone", "customerEmail"] as const;

const todayISO = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

/** One id per field, shared by the message node and its control's
 *  aria-describedby — that link is what makes the message reachable
 *  from the field instead of only being announced once on render. */
const fieldErrorId = (name: string) => `booking-error-${name.replace(/[^a-zA-Z0-9]+/g, "-")}`;

function FieldErrorMessage({ name, error }: { name: string; error?: FieldError }) {
  return error ? (
    <span className="field-error-message" id={fieldErrorId(name)} role="alert">
      {error.message}
    </span>
  ) : null;
}

/** SC 4.1.2 + SC 3.3.1: mark the control invalid and point it at the
 *  message that says how to fix it. Spread onto the control itself. */
const fieldStatus = (name: string, error?: FieldError) =>
  error
    ? { "aria-invalid": true as const, "aria-describedby": fieldErrorId(name) }
    : {};


function whatsappConfirmation(values: PublicBookingValues, bookingRef: string, price: number, language: string) {
  const isDailyChauffeur = values.tripType === "daily_chauffeur";
  const routeName = routeCatalog[values.destination as keyof typeof routeCatalog]?.names.en ?? values.destination;
  const lines = [
    "🚗 *Antalya VIP Tourism — New Booking*",
    `📋 Ref: ${bookingRef}`,
    `👤 Name: ${values.customerName}`,
    `📞 Phone: ${values.customerPhone}`,
    `✉️ Email: ${values.customerEmail}`,
    `↔️ Journey: ${isDailyChauffeur ? "Daily vehicle + chauffeur" : values.tripType === "round_trip" ? "Round trip" : "One way"}`,
    `📅 Date: ${values.travelDate}`,
    `📍 Pickup: ${values.pickup === "private_address" ? values.pickupAddress : values.pickup}`,
    `🚘 Vehicle: ${ultraLuxOf(values.vehicle)?.name ?? (values.vehicle === "sprinter" ? "Mercedes VIP Sprinter" : "Mercedes VIP Vito")}`,
    `👥 Guests: ${values.guests}`,
  ];
  if (!isDailyChauffeur) lines.splice(7, 0, `🏁 Dropoff: ${values.destination === "private_address" ? values.dropoffAddress : routeName}`);
  if (values.hotelName) lines.push(`🏨 Hotel: ${values.hotelName}`);
  if (values.dropoffHotelName && needsDropoffHotel(values)) lines.push(`🏨 Destination hotel: ${values.dropoffHotelName}`);
  const golfBagCount = Number(values.golfBags) || 0;
  const strollerCount = Number(values.strollers) || 0;
  if (golfBagCount > 0) lines.push(`🏌️ Golf bags: ${golfBagCount}`);
  if (strollerCount > 0) lines.push(`👶 Strollers: ${strollerCount}`);
  const childSeatCount = Number(values.childSeats) || 0;
  if (childSeatCount > 0) {
    const ages = (values.childAges || []).slice(0, childSeatCount).map(age => Number(age));
    const agesText = ages.length ? ` (${ages.map((age, i) => `Child ${i + 1}: ${age === 0 ? "under 1" : `${age} yr`}`).join(", ")})` : "";
    lines.push(`👶 Child seats: ${childSeatCount}${agesText}`);
  }
  if (needsPickupTime(values) && values.pickupTime) lines.push(`🕐 Pickup: ${values.pickupTime}`);
  if (values.flightNumber) lines.push(`✈️ Flight: ${values.flightNumber}`);
  // One field holds the hour of whichever flight the journey has, so the line
  // has to name which one: a driver reading "Arrival 09:00" for a guest who
  // takes off at 09:00 sets out hours too late.
  if (values.arrivalTime) lines.push(`🕐 ${isDepartureJourney(values) ? "Flight departure" : "Arrival"}: ${values.arrivalTime}`);
  if (values.tripType === "round_trip") {
    lines.push(`📅 Return: ${values.returnDate}`, `🕐 Return pickup: ${values.returnPickupTime}`);
    if (values.returnFlightNumber) lines.push(`✈️ Return flight: ${values.returnFlightNumber}`);
  }
  if (isDailyChauffeur) {
    lines.push(
      `📅 Last service day: ${values.serviceEndDate}`,
      `🕐 Daily start: ${values.pickupTime}`,
      "⛽ Fuel: Excluded — paid separately by the customer based on use",
    );
    if (values.departureFlightDate) lines.push(`✈️ Departure: ${values.departureFlightDate} ${values.departureFlightTime} ${values.departureFlightNumber}`.trim());
  }
  if (price) lines.push(`💶 Price: €${price}`);
  lines.push(`📖 Please read our FAQ before your trip: ${faqUrlForLanguage(language)}`);
  return `https://wa.me/905302655790?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function BookingForm({
  selection,
  scrollOnSelect = true,
}: {
  selection?: RouteSelection;
  scrollOnSelect?: boolean;
}) {
  const { language, t } = useLanguage();
  const schema = useMemo(() => createPublicBookingSchema(t), [t]);
  const destinationSlugs = useMemo(() => {
    const nameFor = (slug: typeof bookableRouteSlugs[number]) =>
      routeCatalog[slug].names[language as keyof typeof routeCatalog[typeof slug]["names"]] ?? routeCatalog[slug].names.en;
    return [...bookableRouteSlugs].sort((a, b) => nameFor(a).localeCompare(nameFor(b), language));
  }, [language]);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  // The Land of Legends day trip is its own product (one vehicle, waiting
  // included) with its own form, so it is a mode beside the airport journey
  // types rather than another `tripType` value of this form.
  const [excursion, setExcursion] = useState(false);
  const excursionLanguage = landOfLegendsLanguageFor(language);
  const excursionCopy = useLandOfLegendsBookingCopy(excursionLanguage);
  const [minimumDate, setMinimumDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card">("cash");
  const [confirmation, setConfirmation] = useState<{ ref: string; whatsapp: string; message: string } | null>(null);
  const [pendingDailyBooking, setPendingDailyBooking] = useState<PublicBookingValues | null>(null);
  const [fuelAcknowledged, setFuelAcknowledged] = useState(false);
  const liveOverrides = useLivePrices() ?? undefined;
  const [hotelMatch, setHotelMatch] = useState<IndexedHotel | null>(null);
  const [hotelNotListed, setHotelNotListed] = useState(false);
  const [dropoffHotelMatch, setDropoffHotelMatch] = useState<IndexedHotel | null>(null);
  const [dropoffHotelNotListed, setDropoffHotelNotListed] = useState(false);
  const [flightCheck, setFlightCheck] = useState<FlightResult | null>(null);
  const flightRequestRef = useRef(0);
  const lastFlightQueryRef = useRef("");
  // Card booking already created whose checkout failed: retry only the checkout, same form values.
  const pendingCardRef = useRef<{ key: string; id: string; ref: string } | null>(null);
  // Bu ozelligin alana en son kendi yazdigi saat. Korunmasi gereken sey
  // musterinin yazdigi saattir; kendi doldurdugumuz deger o degildir.
  const autoFilledArrivalRef = useRef("");
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    setError,
    trigger,
    control,
    getValues,
    formState: { errors, dirtyFields },
  } = useForm<PublicBookingValues>({
    resolver: zodResolver(schema),
    mode: "onTouched",
    defaultValues: {
      tripType: "one_way", pickup: "airport", destination: "", vehicle: "vito", guests: "2",
      luggage: "", golfBags: "0", strollers: "0", childSeats: "0", childAges: [], travelDate: "", arrivalTime: "", flightNumber: "",
      returnDate: "", returnPickupTime: "", returnFlightNumber: "", pickupAddress: "",
      serviceEndDate: "", pickupTime: "", departureFlightDate: "", departureFlightTime: "", departureFlightNumber: "",
      dropoffAddress: "", hotelName: "", hotelRegion: "", dropoffHotelName: "", customerName: "", customerPhone: "", customerEmail: "",
      flightVerificationStatus: "", flightScheduledArrival: "",
    },
  });

  const values = watch();
  // The hotel index is fetched when the guest reaches a hotel field. Holding it
  // in state is what re-renders the price once it lands, so a name typed in
  // full before the fetch finished still gets floored by the hotel's distance.
  const [hotelData, setHotelData] = useState(loadedHotelData);
  const loadHotelData = () => {
    if (!hotelData) void preloadHotelData().then(setHotelData);
  };
  const isDailyChauffeur = values.tripType === "daily_chauffeur";
  const hireDays = isDailyChauffeur ? inclusiveDayCount(values.travelDate, values.serviceEndDate) : 0;
  const quote = quoteFor(values, liveOverrides);
  const dailyRateEur = dailyRateFor(values.vehicle, liveOverrides);
  const regionLabel = (region: string) => {
    const route = routeCatalog[region as keyof typeof routeCatalog];
    return route ? route.names[language as keyof typeof route.names] ?? route.names.en : region;
  };
  const pricedRoute = pricedRouteSlug(values);
  const selectedRoute = routeCatalog[pricedRoute as keyof typeof routeCatalog];
  const selectedRouteName = selectedRoute ? regionLabel(pricedRoute) : undefined;
  const pickupName = values.pickup === "airport"
    ? t("airportOption", "Antalya Airport (AYT)")
    : values.pickup === "hotel"
      ? t("hotelOption", "Hotel")
      : t("privateAddressOption", "Private address");
  const destinationName = values.destination === "airport"
    ? t("airportOption", "Antalya Airport (AYT)")
    : values.destination === "private_address"
      ? t("privateAddressOption", "Private address")
      : selectedRouteName ?? values.destination;
  // Leaving a hotel, the guest reads their own region back rather than the bare
  // word "Hotel". It is the hotel's own region, not the priced route: those are
  // the same only when the journey ends at the airport, and on a hotel-to-hotel
  // run the priced route is the destination - which would read "Bodrum → Bodrum".
  const pickupRegionName = values.pickup === "hotel" && values.hotelRegion && routeCatalog[values.hotelRegion as keyof typeof routeCatalog]
    ? regionLabel(values.hotelRegion)
    : undefined;
  const pickupLabel = pickupRegionName ?? pickupName;
  const isPrivateAddressQuote = !isDailyChauffeur && values.pickup === "private_address" && values.destination === "private_address";
  const vitoFits = vitoFitsCapacity(Number(values.guests), Number(values.luggage) || 0, Number(values.golfBags) || 0, Number(values.strollers) || 0);
  const hasPrice = !isDailyChauffeur && selectedRoute && quote.price > 0;
  // Card needs a final price; the server refuses it for anything the operator quotes.
  // Off until the payment provider is live, so no guest is sent to a checkout that cannot open.
  const childSeatCount = Number(values.childSeats) || 0;
  // The hotel is the destination on an airport pickup, and that is the case
  // where knowing it also tells us the region. Leaving a hotel, or heading to
  // a private address, the name is only collected as an address detail.
  const hotelSetsDestination = !isDailyChauffeur && values.pickup !== "hotel"
    && values.destination !== "airport" && values.destination !== "private_address";
  const hotelNeeded = isDailyChauffeur || values.pickup === "hotel" || values.destination !== "private_address";
  // Hotel to hotel, the single "your hotel" field only answers for the end we
  // collect from, so the end we deliver to gets a field of its own.
  const dropoffHotelNeeded = needsDropoffHotel(values);
  // A destination hotel outside the index cannot be checked against the priced
  // region, and the server refuses card for it.
  const cardAvailable = import.meta.env.VITE_CARD_PAYMENTS === "1" && Boolean(hasPrice) && !isPrivateAddressQuote && !ultraLuxOf(values.vehicle)
    && !(hotelSetsDestination && !hotelMatch) && !(dropoffHotelNeeded && !dropoffHotelMatch);
  const payByCard = paymentMethod === "card" && cardAvailable;
  // Only an airport end has a flight. Asking a guest moving between two hotels
  // for an arrival flight number made them invent one to get past the step.
  const hasFlight = journeyTouchesAirport(values);
  // Flying out, not in: the date, the flight and its hour are all departures,
  // and the arrivals board has nothing to say about them.
  const departing = isDepartureJourney(values);
  // No landing to wait for, so the hour has to come from the guest.
  const pickupTimeNeeded = needsPickupTime(values);

  // Naming the belde alongside the region reassures a guest whose hotel is
  // priced under a neighbouring region's name — an Okurcalar hotel quoted at
  // the Manavgat/Kızılağaç tariff should still see "Okurcalar" confirmed back.
  const hotelMatchLabel = !hotelMatch ? "" : hotelMatch.district === regionLabel(hotelMatch.region)
    ? `${hotelMatch.name} — ${hotelMatch.district}`
    : `${hotelMatch.name} · ${hotelMatch.district} — ${regionLabel(hotelMatch.region)}`;

  const dropoffHotelMatchLabel = !dropoffHotelMatch ? "" : dropoffHotelMatch.district === regionLabel(dropoffHotelMatch.region)
    ? `${dropoffHotelMatch.name} — ${dropoffHotelMatch.district}`
    : `${dropoffHotelMatch.name} · ${dropoffHotelMatch.district} — ${regionLabel(dropoffHotelMatch.region)}`;

  const handleHotelInput = (name: string) => {
    setValue("hotelName", name, { shouldValidate: false });
    // Typing again means the guest is still naming a hotel, so the "not
    // listed" hint gives way to the normal search hint.
    setHotelNotListed(false);
    if (!hotelMatch || name === hotelMatch.name) return;
    // The typed name no longer names the matched hotel, so its region is no
    // longer ours to price on.
    setHotelMatch(null);
    setValue("hotelRegion", "", { shouldValidate: false });
  };

  const handleHotelSelect = (hotel: IndexedHotel) => {
    setValue("hotelName", hotel.name, { shouldValidate: true });
    setValue("hotelRegion", hotel.region, { shouldValidate: false });
    setHotelMatch(hotel);
    setHotelNotListed(false);
    if (!hotelSetsDestination) return;
    setValue("destination", hotel.region, { shouldValidate: true });
    window.gtag?.("event", "hotel_region_detected", { hotel: hotel.slug, region: hotel.region });
  };

  const handleDropoffHotelInput = (name: string) => {
    setValue("dropoffHotelName", name, { shouldValidate: false });
    setDropoffHotelNotListed(false);
    if (!dropoffHotelMatch || name === dropoffHotelMatch.name) return;
    setDropoffHotelMatch(null);
  };

  const handleDropoffHotelSelect = (hotel: IndexedHotel) => {
    setValue("dropoffHotelName", hotel.name, { shouldValidate: true });
    setDropoffHotelMatch(hotel);
    setDropoffHotelNotListed(false);
    // The hotel we deliver to is the one the journey is priced on, so picking
    // it from the index answers the destination question too.
    setValue("destination", hotel.region, { shouldValidate: true });
    window.gtag?.("event", "hotel_region_detected", { hotel: hotel.slug, region: hotel.region });
  };

  const handleDropoffHotelNotListed = () => {
    setDropoffHotelMatch(null);
    setDropoffHotelNotListed(true);
    document.querySelector<HTMLSelectElement>("#destination")?.focus();
  };

  const handleHotelNotListed = () => {
    // The guest already typed something, and it stays in the field — they
    // just told us it will not resolve to a region on its own, so make that
    // explicit instead of leaving them staring at unchanged search text.
    setHotelMatch(null);
    setValue("hotelRegion", "", { shouldValidate: false });
    setHotelNotListed(true);
    document.querySelector<HTMLSelectElement>("#destination")?.focus();
  };

  useEffect(() => {
    setValue("childAges", Array.from({ length: childSeatCount }, (_, i) => values.childAges?.[i] ?? ""), { shouldValidate: false });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [childSeatCount, setValue]);

  useEffect(() => {
    const today = todayISO();
    setMinimumDate(today);
    setValue("travelDate", today, { shouldValidate: false });
    setValue("serviceEndDate", today, { shouldValidate: false });
  }, [setValue]);

  useEffect(() => {
    if (!selection) return;
    let cancelled = false;
    setValue("destination", selection.route, { shouldValidate: true });
    setValue("vehicle", selection.vehicle, { shouldValidate: true });
    const { hotel } = selection;
    if (hotel) {
      setValue("hotelName", hotel.name);
      setValue("hotelRegion", hotel.region);
      // The quote floors by the hotel's own distance, which this data holds.
      void preloadHotelData().then(() => { if (!cancelled) setHotelMatch(hotel); });
    }
    // Step 1, not 2: the hotel name is asked there and the booking needs it.
    setStep(1);
    if (scrollOnSelect) {
      document.querySelector("#booking")?.scrollIntoView({ behavior: "smooth" });
    }
    return () => { cancelled = true; };
  }, [scrollOnSelect, selection, setValue]);

  useEffect(() => {
    if (isDailyChauffeur) setStep(1);
  }, [isDailyChauffeur]);

  useEffect(() => {
    if (values.vehicle === "vito" && !vitoFits) setValue("vehicle", "sprinter", { shouldValidate: true });
  }, [setValue, values.vehicle, vitoFits]);

  // Ultra Lux vehicles are hired by the day only; a transfer falls back to the Sprinter.
  useEffect(() => {
    if (!isDailyChauffeur && ultraLuxOf(values.vehicle)) setValue("vehicle", "sprinter", { shouldValidate: true });
  }, [setValue, values.vehicle, isDailyChauffeur]);

  useEffect(() => {
    if (!isDailyChauffeur || !values.travelDate) return;
    if (!values.serviceEndDate || values.serviceEndDate < values.travelDate) {
      setValue("serviceEndDate", values.travelDate, { shouldValidate: true });
    }
  }, [isDailyChauffeur, setValue, values.serviceEndDate, values.travelDate]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bookingRef = params.get("booking_ref");
    if (params.get("payment") === "success" && bookingRef) {
      const paidValue = Number(params.get("value"));
      if (paidValue > 0) window.gtag?.("event", "purchase", { transaction_id: bookingRef, currency: "EUR", value: paidValue, payment_type: "card" });
      setConfirmation({ ref: bookingRef, whatsapp: `https://wa.me/905302655790?text=${encodeURIComponent([`Booking reference: ${bookingRef}`, `📖 Please read our FAQ before your trip: ${faqUrlForLanguage(language)}`].join("\n"))}`, message: t("weWillContact", "Your payment was successful. We will contact you shortly.") });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("payment") === "failed") {
      setSubmitError(t("paymentError", "Payment failed. Please try again."));
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [t]);

  useEffect(() => {
    document.body.classList.toggle("modal-open", Boolean(confirmation || pendingDailyBooking));
    return () => document.body.classList.remove("modal-open");
  }, [confirmation, pendingDailyBooking]);

  // The phone field is on the contact step (or on the first one for the
  // daily chauffeur); fetch its library one step ahead so it is ready.
  useEffect(() => {
    if (step >= 2 || isDailyChauffeur) void preloadPhoneInput();
  }, [step, isDailyChauffeur]);

  // Which step people give up on is the single most useful number the funnel
  // produces. `pagehide` rather than `beforeunload`: it is the only leave
  // event mobile Safari reliably fires, and it does not block the unload.
  useEffect(() => {
    if (step === 1 || confirmation) return;
    const abandon = () => track("form_abandoned", { step, route: values.destination, vehicle: values.vehicle });
    window.addEventListener("pagehide", abandon);
    return () => window.removeEventListener("pagehide", abandon);
  }, [step, confirmation, values.destination, values.vehicle]);

  const createValidatedBooking = async (formValues: PublicBookingValues, acceptedFuelTerms = false) => {
    setSubmitting(true);
    setSubmitError("");
    const currentQuote = quoteFor(formValues, liveOverrides);
    window.gtag?.("event", "begin_checkout", { currency: "EUR", value: currentQuote.price, trip_type: formValues.tripType });
    track("begin_checkout", { price: currentQuote.price, trip_type: formValues.tripType, route: formValues.destination });
    try {
      const { createBooking, createCheckoutUrl } = await import("../../../src/lib/api.js");
      const useCard = payByCard && formValues.tripType !== "daily_chauffeur";
      const payload = buildPublicBookingPayload(formValues, language, acceptedFuelTerms, undefined, useCard ? "card" : "cash");
      const payloadKey = JSON.stringify(payload);
      const reused = useCard && pendingCardRef.current?.key === payloadKey ? pendingCardRef.current : null;
      const booking = reused ? { id: reused.id, booking_ref: reused.ref, price_eur: 0 } : await createBooking(payload);
      if (useCard) {
        pendingCardRef.current = { key: payloadKey, id: booking.id, ref: booking.booking_ref };
        // Not confirmed yet: iyzico-callback marks it paid and returns the guest with ?payment=success.
        try {
          window.location.assign(await createCheckoutUrl(booking.id));
        } catch (checkoutError) {
          console.error("Checkout error", checkoutError);
          setSubmitError(`${t("paymentError", "Payment failed. Please try again.")} (${booking.booking_ref})`);
          setSubmitting(false);
        }
        return;
      }
      const confirmedPrice = Number(booking.price_eur) || currentQuote.price;
      const messages = {
        dailyHire: t("dailyCashConfirmation", "Your daily chauffeur hire is confirmed. The service price excludes fuel, which is paid separately based on use."),
        pendingPickup: t("airportReturnPrice", "The price will be confirmed after we check the pick-up address."),
        pendingDropoff: t("customDestinationPrice", "The price will be confirmed after we check the drop-off address."),
        // Nothing placed the pick-up hotel, so the journey could not be
        // measured and no price was ever shown. The same promise as an
        // airport-bound leg: we confirm it once we know where we are going.
        pendingQuote: t("airportReturnPrice", "The price will be confirmed after we check the pick-up address."),
        fixedTotal: t("cashConfirmation", "Your booking is confirmed. You pay the fixed total to your driver in cash at the start of the journey."),
      };
      // An Ultra Lux hire is a request until the operator confirms the vehicle is free.
      const message = ultraLuxOf(formValues.vehicle) ? ultraLuxCopy(language).received : messages[confirmedPriceCopy(formValues, confirmedPrice)];
      setConfirmation({ ref: booking.booking_ref, whatsapp: whatsappConfirmation(formValues, booking.booking_ref, confirmedPrice, language), message });
      if (confirmedPrice > 0) {
        window.gtag?.("event", "purchase", { transaction_id: booking.booking_ref, currency: "EUR", value: confirmedPrice, payment_type: "cash" });
        window.gtag?.("event", "conversion", { send_to: "AW-18248114753/IW8CCL7H38AcEMHEsP1D", transaction_id: booking.booking_ref, value: confirmedPrice, currency: "EUR" });
      }
      reset({ ...formValues, destination: "", dropoffHotelName: "", tripType: "one_way", luggage: "", golfBags: "0", strollers: "0", travelDate: minimumDate || todayISO(), returnDate: "", returnPickupTime: "", returnFlightNumber: "", serviceEndDate: minimumDate || todayISO(), pickupTime: "", departureFlightDate: "", departureFlightTime: "", departureFlightNumber: "", arrivalTime: "", flightNumber: "", customerName: "", customerPhone: "", customerEmail: "", flightVerificationStatus: "", flightScheduledArrival: "" });
      setFlightCheck(null);
      lastFlightQueryRef.current = "";
      autoFilledArrivalRef.current = "";
      setStep(1);
    } catch (error) {
      console.error("Booking error", error);
      setSubmitError(t("bookingError", "Your booking could not be completed. Please try again."));
    } finally {
      setSubmitting(false);
    }
  };

  const submit = (formValues: PublicBookingValues) => {
    if (formValues.tripType === "daily_chauffeur") {
      setFuelAcknowledged(false);
      setPendingDailyBooking(formValues);
      return;
    }
    window.gtag?.("event", "booking_submitted", { route: formValues.destination, price: quote.price });
    track("booking_submitted", { route: formValues.destination, price: quote.price, vehicle: formValues.vehicle });
    void createValidatedBooking(formValues);
  };

  // A field that fails on submit may sit on a step that is not on screen;
  // go to it, or the button appears to do nothing.
  const showFirstInvalidStep = (invalid: FieldErrors<PublicBookingValues>) => {
    if (isDailyChauffeur) return;
    if (step1Fields.some((field) => invalid[field])) setStep(1);
    else if (!contactFields.some((field) => invalid[field])) setStep(2);
  };

  const confirmDailyBooking = () => {
    if (!pendingDailyBooking || !fuelAcknowledged) return;
    const booking = pendingDailyBooking;
    setPendingDailyBooking(null);
    void createValidatedBooking(booking, true);
  };

  /** Ucus numarasi alanindan cikinca arka planda sorar. Form beklemez,
   *  gonderim engellenmez. Ayni ucus+tarih icin ikinci kez aga cikmaz -
   *  ucretsiz kota ayda 400 cagri. */
  /** Onceki ucusa ait cevabi dusurur. Otomatik yeni bir sorgu YAPMAZ - kota
   *  ayda 400 cagri. Amac yalnizca eskimis bir "verified"in gonderime
   *  sizmamasi. */
  const forgetFlightCheck = () => {
    lastFlightQueryRef.current = "";
    // Yolda olan bir cevap da artik baska bir soruya ait; gelince yok sayilsin.
    flightRequestRef.current += 1;
    setFlightCheck(null);
    setValue("flightVerificationStatus", "");
    setValue("flightScheduledArrival", "");
  };

  const runFlightCheck = async () => {
    // The lookup only knows landings at AYT. On a journey to the airport the
    // number in the field is the guest's outbound flight, so there is nothing
    // to confirm and any verdict would be about a different aircraft.
    if (isDepartureJourney(getValues())) return forgetFlightCheck();
    const flightNumber = getValues("flightNumber")?.trim() ?? "";
    const date = getValues("travelDate") ?? "";
    // Ucus numarasi silindiyse ona ait durum da gitmeli: yoksa rezervasyon
    // ucussuz gider ama icinde onceki ucusun "verified" kaydini tasir.
    if (!flightNumber) return forgetFlightCheck();
    if (!date) return;

    const query = `${flightNumber.toUpperCase()}:${date}`;
    if (query === lastFlightQueryRef.current) return;
    lastFlightQueryRef.current = query;

    const requestId = ++flightRequestRef.current;
    setFlightCheck(null);
    const result = await verifyFlightNumber(flightNumber, date);
    // Musteri bu arada ucus numarasini degistirdiyse gec gelen cevabi yok say.
    if (requestId !== flightRequestRef.current) return;

    setFlightCheck(result);
    const current = getValues("arrivalTime") ?? "";
    // Alandaki deger bizim en son yazdigimizsa (otomatik dolduruldugu ya da
    // musteri ipucundaki dugmeye bastigi icin) o deger musterinin yazdigi sey
    // degildir. Oyleyse ne "dolu" ne de "dokunulmus" sayilir: ikisini de
    // gecmezsek ucus numarasi duzeltildiginde alanda ESKI ucusun saati kalir,
    // ustundeki ipucu yeni saati soyler ve sofor yanlis saatte gider.
    const ours = current === autoFilledArrivalRef.current;
    const arrival = shouldApplyFlightArrival(result, {
      current: ours ? "" : current,
      // Musteri elle yazdiginda dirtyFields.arrivalTime doluyor - ve dugmeyle
      // uzerine yazmamiz onu temizlemiyor; ours bu yuzden burayi da kapsar.
      touched: ours ? false : Boolean(dirtyFields.arrivalTime),
    });
    if (arrival) {
      autoFilledArrivalRef.current = arrival;
      setValue("arrivalTime", arrival);
    }
    setValue("flightVerificationStatus", result.status);
    setValue("flightScheduledArrival", result.arrivalTime ?? "");
    // How often the check fails to confirm decides whether the monthly API
    // quota is buying anything. 'unavailable' means we never asked.
    if (result.status !== "verified" && result.status !== "unavailable") {
      track("flight_verification_failed", { status: result.status });
    }
  };

  // Tarih degisince onceki dogrulama baska bir gune aittir. Yeni bir sorgu
  // kendiliginden yapilmaz - tarih alaninda her oynama kotadan hak yerdi -
  // ama eskisi de durmaz: yanlis gun icin "verified" gonderilmemeli.
  // Yeni cevap, ucus numarasi alanindan cikilinca gelir.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(forgetFlightCheck, [values.travelDate]);

  const advanceToStep2 = async () => {
    if (!isDailyChauffeur && !values.destination) {
      setError("destination", { message: t("destinationRequired", "Please select a destination.") });
      return;
    }
    if (hotelNeeded && !(await trigger("hotelName"))) return;
    if (dropoffHotelNeeded && !(await trigger("dropoffHotelName"))) return;
    const destinationHotel = hotelSetsDestination ? hotelMatch : dropoffHotelNeeded ? dropoffHotelMatch : null;
    if (destinationHotel && destinationHotel.region !== values.destination) {
      setError("destination", { message: t("hotelRegionMismatch", "This hotel is in a different region. Pick the region your hotel is in.") });
      return;
    }
    window.gtag?.("event", "price_shown", { route: values.destination, price: quote.price, vehicle: values.vehicle });
    track("price_shown", { route: values.destination, price: quote.price, vehicle: values.vehicle });
    // A selected destination that prices at zero is lost demand, not a bug:
    // it means the route or the hotel band has no price yet.
    if (!isDailyChauffeur && values.destination && quote.price <= 0) {
      track("quote_unavailable", { route: values.destination, vehicle: values.vehicle });
    }
    setStep(2);
    window.setTimeout(() => document.querySelector<HTMLElement>("#travel-date")?.focus(), 100);
  };

  const advanceToStep3 = async () => {
    const step2Fields: (keyof PublicBookingValues)[] = ["travelDate", "luggage", "golfBags", "strollers", "childSeats", "childAges"];
    if (values.tripType === "round_trip") step2Fields.push("returnDate", "returnPickupTime");
    if (values.pickup === "private_address") step2Fields.push("pickupAddress");
    if (values.destination === "private_address") step2Fields.push("dropoffAddress");
    if (hasFlight) step2Fields.push("flightNumber");
    if (pickupTimeNeeded) step2Fields.push("pickupTime");
    const valid = await trigger(step2Fields);
    if (!valid) return;
    window.gtag?.("event", "booking_started", { route: values.destination, price: quote.price });
    track("booking_started", { route: values.destination, price: quote.price, vehicle: values.vehicle });
    setStep(3);
    window.setTimeout(() => document.querySelector<HTMLInputElement>("#customer-name")?.focus(), 100);
  };

  const fieldClass = (error?: FieldError) => `booking-field${error ? " has-error" : ""}`;
  // Golf bags and strollers take more boot space than a suitcase and can move
  // the booking to a Sprinter, so they are asked for next to the luggage count.
  const renderBulkyLuggageFields = () => (
    <>
      <div className="booking-row booking-options-row">
        <label className={fieldClass(errors.golfBags)}>
          <span>{t("golfBagsLabel", "Golf bags")}</span>
          <div className="field-control"><Icon name="luggage" className="icon" /><select id="golf-bags" aria-describedby="bulky-luggage-hint" {...register("golfBags")} {...fieldStatus("golfBags", errors.golfBags)}>{Array.from({ length: MAX_GOLF_BAGS + 1 }, (_, index) => <option value={index} key={index}>{index}</option>)}</select></div>
          <FieldErrorMessage name="golfBags" error={errors.golfBags} />
        </label>
        <label className={fieldClass(errors.strollers)}>
          <span>{t("strollersLabel", "Baby strollers")}</span>
          <div className="field-control"><Icon name="baby" className="icon" /><select id="strollers" aria-describedby="bulky-luggage-hint" {...register("strollers")} {...fieldStatus("strollers", errors.strollers)}>{Array.from({ length: MAX_STROLLERS + 1 }, (_, index) => <option value={index} key={index}>{index}</option>)}</select></div>
          <FieldErrorMessage name="strollers" error={errors.strollers} />
        </label>
      </div>
      <p id="bulky-luggage-hint" className="bulky-luggage-hint">{t("bulkyLuggageHint", "Golf bags and strollers take extra boot space and can change the vehicle we send.")}</p>
    </>
  );

  /** Both ends of a hotel-to-hotel journey are named by the same control, so
   *  it is rendered from the field it writes to rather than written twice. */
  const renderHotelField = (
    field: "hotelName" | "dropoffHotelName",
    { id, label, placeholder, hintId, onChange, onSelect, onNotListed }: {
      id: string;
      label: string;
      placeholder: string;
      hintId?: string;
      onChange: (value: string) => void;
      onSelect: (hotel: IndexedHotel) => void;
      onNotListed: () => void;
    },
  ) => (
    <label className={fieldClass(errors[field])} htmlFor={id}>
      <span>{label}</span>
      <HotelCombobox
        id={id}
        value={values[field] ?? ""}
        onChange={onChange}
        onSelect={onSelect}
        onNotListed={onNotListed}
        search={hotelData?.searchHotels ?? null}
        onEngage={loadHotelData}
        placeholder={placeholder}
        regionLabel={regionLabel}
        notListedLabel={t("hotelNotListed", "My hotel is not in the list")}
        noResultsLabel={t("hotelNoMatch", "No match yet. Type the name and pick the region yourself.")}
        describedBy={[
          hintId ?? "",
          errors[field] ? fieldErrorId(field) : "",
        ].filter(Boolean).join(" ") || undefined}
        invalid={Boolean(errors[field])}
      />
      <FieldErrorMessage name={field} error={errors[field]} />
    </label>
  );

  const renderGuestHotelField = () => renderHotelField("hotelName", {
    id: "hotel-name",
    label: values.pickup === "hotel" ? t("pickupHotelNameLabel", "Pick-up hotel name") : t("hotelNameLabel", "Hotel name"),
    placeholder: t("hotelNamePlaceholder", "Hotel or accommodation name"),
    hintId: "hotel-region-hint",
    onChange: handleHotelInput,
    onSelect: handleHotelSelect,
    onNotListed: handleHotelNotListed,
  });
  /** Ipucundaki dugme. Sessizce hicbir sey yazilmaz; yazan musteridir.
   *  Ref de guncellenir: bu deger bizimdir, sonraki bir ucus numarasi onu
   *  musterinin elle yazdigi bir saat sanip korumasin. */
  const applyFlightArrival = (time: string) => {
    autoFilledArrivalRef.current = time;
    setValue("arrivalTime", time);
  };

  const renderFlightHints = () => (
    <>
      {flightCheck?.status === "verified" && flightCheck.arrivalTime && (
        <span className="flight-hint flight-hint-ok" role="status">
          <span aria-hidden="true" className="flight-hint-marker">✓</span>{" "}
          {t("flightConfirmed", "Arrives in Antalya at {time}").replace("{time}", flightCheck.arrivalTime)}
          {/* Alan bos ya da zaten dogrulanan saatteyse onerilecek bir sey yok.
              Yalnizca celiski varsa - ipucu 11:00 derken alanda 21:22 -
              musteriye onu cozecek bir dugme cikar. */}
          {Boolean(values.arrivalTime) && values.arrivalTime !== flightCheck.arrivalTime && (
            <>
              {" "}
              {/* preventDefault, dugmenin icinde durdugu <label>'in varsayilan
                  davranisina karsi: label tiklaninca odagi kendi alanina
                  (#flight-number) yollar, yani saati uygulayan musteri kendini
                  ucus numarasi alaninda - mobilde klavye acik - bulurdu.
                  HTML'e gore etkilesimli bir torundan gelen tiklamada label
                  zaten hicbir sey yapmaz (jsdom da boyle davraniyor: asagidaki
                  test odagin kacmadigini dogruluyor ama preventDefault'i
                  kanitlamiyor), type="button" icin de iptal edilecek bir
                  varsayilan yok. Yine de duruyor: bedeli yok, bir gun bu
                  yapinin degismesi ihtimaline karsi. */}
              <button
                type="button"
                className="flight-hint-apply"
                onClick={(event) => { event.preventDefault(); applyFlightArrival(flightCheck.arrivalTime!); }}
              >
                {t("flightApplyTime", "Set it to {time}").replace("{time}", flightCheck.arrivalTime)}
              </button>
            </>
          )}
        </span>
      )}
      {flightCheck?.status === "wrong_airport" && (
        <span className="flight-hint flight-hint-warn" role="status">
          <span aria-hidden="true" className="flight-hint-marker">⚠</span>{" "}
          {t("flightWrongAirport", "This flight lands at {airport}").replace("{airport}", flightCheck.arrivalAirport ?? "")}
        </span>
      )}
    </>
  );

  const openTimePicker = (id: string) => {
    const input = document.querySelector<HTMLInputElement>(`#${id}`);
    input?.focus();
    try { input?.showPicker?.(); } catch { /* Native picker availability varies by browser. */ }
  };

  return (
    <section className="booking-shell" id="booking" aria-labelledby="booking-title">
      <div className="booking-shell-inner">
        <div className="booking-shell-header">
          <div>
            <span className="mini-label">{t("privateJourney", "Your private journey")}</span>
            <h2 id="booking-title">{t("bookTransfer", "Book your transfer")}</h2>
          </div>
          <div
            id="booking-price-display"
            className={`booking-price-display${!excursion && (isDailyChauffeur || values.destination) ? " visible" : ""}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {isDailyChauffeur
              ? <><span className="price-display-route">{t("dailyChauffeur", "Daily vehicle + chauffeur")} · {hireDays || 0} {t("days", "days")}</span><span className="price-display-prices"><strong className="price-display-amount">€{quote.price}</strong></span><span className="price-display-note">€{dailyRateEur} × {hireDays || 0} · {t("fuelExcludedShort", "fuel excluded")}</span></>
              : selectedRoute && quote.price > 0
                ? <><span className="price-display-route">{pickupLabel} {values.tripType === "round_trip" ? "⇄" : "→"} {destinationName}</span><span className="price-display-prices"><strong className="price-display-amount">€{quote.price}</strong></span><span className="price-display-note">{values.vehicle === "sprinter" ? "Mercedes VIP Sprinter" : "Mercedes VIP Vito"} · {values.tripType === "round_trip" ? `${t("roundTripPriceNote", "round trip · 2 journeys")} · ` : ""}{t("perVehicle", "fixed · per vehicle")}</span></>
                : values.destination
                  ? <><span className="price-display-route">{pickupName} {values.tripType === "round_trip" ? "⇄" : "→"} {destinationName}</span><span className="price-display-note">{values.destination === "airport" ? t("airportReturnPrice", "Price confirmed after address review.") : t("customDestinationPrice", "Price confirmed after address review.")}</span></>
                  : null}
          </div>
        </div>

        {!isDailyChauffeur && !excursion && (
          <div className="booking-steps" aria-label="Booking steps">
            <span className={`booking-step${step === 1 ? " active" : step > 1 ? " done" : ""}`}>
              <span className="booking-step-num">{step > 1 ? "✓" : "1"}</span>
              <span className="booking-step-label">{t("stepRoute", "Route")}</span>
            </span>
            <span className="booking-step-divider" />
            <span className={`booking-step${step === 2 ? " active" : step > 2 ? " done" : ""}`}>
              <span className="booking-step-num">{step > 2 ? "✓" : "2"}</span>
              <span className="booking-step-label">{t("stepDetails", "Details")}</span>
            </span>
            <span className="booking-step-divider" />
            <span className={`booking-step${step === 3 ? " active" : ""}`}>
              <span className="booking-step-num">3</span>
              <span className="booking-step-label">{t("stepContact", "Contact")}</span>
            </span>
          </div>
        )}

        <form className={`booking-card${excursion ? " is-excursion" : ""}`} id="quote-form" noValidate onSubmit={handleSubmit(submit, showFirstInvalidStep)}>

          {/* ── Step 1: Route + instant price ─────────────────────── */}
          {(isDailyChauffeur || step === 1) && (
            <>
              <fieldset className="trip-type-selector">
                <legend>{t("tripType", "Journey type")}</legend>
                <div className="trip-type-options" onChange={(event) => setExcursion((event.target as HTMLInputElement).value === "land_of_legends")}>
                  <label className="trip-type-option"><input type="radio" value="one_way" {...register("tripType")} {...fieldStatus("tripType", errors.tripType)} /><span>{t("oneWay", "One way")}</span></label>
                  <label className="trip-type-option"><input type="radio" value="round_trip" {...register("tripType")} {...fieldStatus("tripType", errors.tripType)} /><span>{t("roundTrip", "Round trip")}</span></label>
                  <label className="trip-type-option"><input type="radio" value="daily_chauffeur" {...register("tripType")} {...fieldStatus("tripType", errors.tripType)} /><span>{t("dailyChauffeur", "Daily vehicle + chauffeur")}</span></label>
                  {/* Same radio group, not registered: picking it swaps in the excursion form below. */}
                  <label className="trip-type-option" onPointerEnter={preloadLandOfLegendsForm} onFocus={preloadLandOfLegendsForm} onTouchStart={preloadLandOfLegendsForm}><input type="radio" name="tripType" value="land_of_legends" checked={excursion} onChange={() => setExcursion(true)} /><span>{excursionCopy?.tripOption}</span></label>
                </div>
                <p className="trip-type-hint">{excursion ? <>{excursionCopy?.tripHint} <a href={landOfLegendsPath(excursionLanguage)}>{excursionCopy?.detailsLink}</a></> : isDailyChauffeur ? t("dailyChauffeurHint", "Hire a private vehicle and chauffeur by the day with no kilometre or hour limit. Fuel is paid separately.") : t("roundTripHint", "For a round trip, the return follows the same route in reverse.")}</p>
              </fieldset>

              {!isDailyChauffeur && (
                <div className="booking-row booking-hotel-row">
                  {renderGuestHotelField()}
                  {/* Recognising the hotel is worth saying whichever end of
                      the journey it is: it is how the guest knows we placed
                      them, and leaving a matched pick-up hotel under "type it
                      and pick it from the list" reads as though nothing took. */}
                  <p className={`hotel-region-hint${hotelMatch ? " is-matched" : ""}`} id="hotel-region-hint">
                    {hotelMatch
                      ? hotelMatchLabel
                      : hotelNotListed
                        ? t("hotelNotListedHint", "No problem — just tell us your hotel name and pick your region below.")
                        : values.pickup === "hotel"
                          ? t("pickupHotelSearchHint", "Type the hotel we collect you from and pick it from the list.")
                          : t("hotelSearchHint", "Type your hotel name and pick it from the list; we fill in the destination region and price for you.")}
                  </p>
                </div>
              )}

              {dropoffHotelNeeded && (
                <div className="booking-row booking-hotel-row" id="dropoff-hotel-row">
                  {renderHotelField("dropoffHotelName", {
                    id: "dropoff-hotel-name",
                    label: t("dropoffHotelNameLabel", "Destination hotel name"),
                    placeholder: t("dropoffHotelNamePlaceholder", "Hotel or accommodation at the destination"),
                    hintId: "dropoff-hotel-region-hint",
                    onChange: handleDropoffHotelInput,
                    onSelect: handleDropoffHotelSelect,
                    onNotListed: handleDropoffHotelNotListed,
                  })}
                  <p className={`hotel-region-hint${dropoffHotelMatch ? " is-matched" : ""}`} id="dropoff-hotel-region-hint">
                    {dropoffHotelMatch
                      ? dropoffHotelMatchLabel
                      : dropoffHotelNotListed
                        ? t("dropoffHotelNotListedHint", "No problem — just tell us the hotel name and pick its region below.")
                        : t("dropoffHotelSearchHint", "Type the hotel you are travelling to and pick it from the list; we fill in the region and price for you.")}
                  </p>
                </div>
              )}

              <div className={`booking-row booking-row-journey${isDailyChauffeur ? " daily" : ""}`}>
                <label className={fieldClass(errors.pickup)}>
                  <span>{t("pickup", "Pick-up")}</span>
                  <div className="field-control"><Icon name="plane" className="icon" /><select id="pickup" {...register("pickup")} {...fieldStatus("pickup", errors.pickup)}><option value="airport">{t("airportOption", "Antalya Airport (AYT)")}</option><option value="hotel">{t("hotelOption", "Hotel")}</option><option value="private_address">{t("privateAddressOption", "Private address")}</option></select></div>
                  <FieldErrorMessage name="pickup" error={errors.pickup} />
                </label>
                {!isDailyChauffeur && (
                  <label className={fieldClass(errors.destination)}>
                    <span>{t("destination", "Destination")}</span>
                    <div className="field-control"><Icon name="pin" className="icon" /><select id="destination" {...register("destination")} {...fieldStatus("destination", errors.destination)}><option value="">{t("selectDestination", "Select destination")}</option>{values.pickup !== "airport" && <option value="airport">{t("airportOption", "Antalya Airport (AYT)")}</option>}{destinationSlugs.map((slug) => <option value={slug} key={slug}>{routeCatalog[slug].names[language as keyof typeof routeCatalog[typeof slug]["names"]] ?? routeCatalog[slug].names.en}</option>)}<option value="private_address">{t("privateAddressOption", "Private address")}</option></select></div>
                    <FieldErrorMessage name="destination" error={errors.destination} />
                  </label>
                )}
                <label className={fieldClass(errors.vehicle)}>
                  <span>{t("vehicle", "Vehicle")}</span>
                  <div className="field-control"><Icon name="car" className="icon" /><select id="vehicle-type" {...register("vehicle")} {...fieldStatus("vehicle", errors.vehicle)}><option value="vito" disabled={!vitoFits}>Mercedes VIP Vito</option><option value="sprinter">Mercedes VIP Sprinter</option>{isDailyChauffeur && <optgroup label="Ultra Lux Edition">{ultraLuxVehicles.map((vehicle) => <option value={vehicle} key={vehicle}>{ultraLuxOf(vehicle)?.name}</option>)}</optgroup>}</select></div>
                  <FieldErrorMessage name="vehicle" error={errors.vehicle} />
                </label>
                <label className={fieldClass(errors.guests)}>
                  <span>{t("guests", "Guests")}</span>
                  <div className="field-control"><Icon name="users" className="icon" /><select id="guests" {...register("guests")} {...fieldStatus("guests", errors.guests)}>{Array.from({ length: Math.max(12, vehicleMaxGuests(values.vehicle)) }, (_, index) => <option value={index + 1} key={index + 1}>{index + 1}</option>)}</select></div>
                  <FieldErrorMessage name="guests" error={errors.guests} />
                </label>
              </div>
              {isDailyChauffeur && ultraLuxOf(values.vehicle) && <UltraLuxPicker language={language} selected={values.vehicle} onSelect={(vehicle) => setValue("vehicle", vehicle, { shouldValidate: true })} />}
              {!vitoFits && !ultraLuxOf(values.vehicle) && <p id="capacity-note" className="capacity-note">{t("capacitySwitchedSprinter", "We selected the Sprinter for this passenger and luggage count.")}</p>}
            </>
          )}

          {/* ── Step 1 price summary + CTA (non-daily) ────────────── */}
          {!isDailyChauffeur && step === 1 && (
            <>
              {hasPrice && (
                <p className="step1-per-vehicle">
                  <Icon name="users" className="icon" />
                  <span className="step1-per-vehicle-text">{t("perVehicleLabel", "Per vehicle — not per person")}</span>
                  <span className="step1-per-vehicle-cap">{values.vehicle === "sprinter" ? t("upTo12Pax", "Up to 12 passengers") : t("upTo6Pax", "Up to 6 passengers")}</span>
                </p>
              )}
              <div className="booking-footer">
                <button
                  className="quote-submit"
                  type="button"
                  id="main-book-step1"
                  onClick={advanceToStep2}
                >
                  <span>{hasPrice ? t("reserveForPrice", `Reserve for €${quote.price}`) : t("continue", "Continue")}</span>
                  <Icon name="arrow-right" className="icon" />
                </button>
              </div>
            </>
          )}

          {/* ── Step 2: Travel details (non-daily) ────────────────── */}
          {!isDailyChauffeur && step === 2 && (
            <>
              <div className="booking-row booking-outbound-row">
                <label className={fieldClass(errors.travelDate)}>
                  {/* The one date this journey has is named after its own
                      direction: a guest flying out is not arriving, and two
                      hotels have no flight to arrive on at all. */}
                  <span>{departing ? t("departureDate", "Departure date") : pickupTimeNeeded ? t("pickupDateLabel", "Pick-up date") : t("arrivalDate", "Arrival date")}</span>
                  <div className="field-control"><Icon name="calendar" className="icon" /><input id="travel-date" type="date" min={minimumDate || undefined} {...register("travelDate")} {...fieldStatus("travelDate", errors.travelDate)} /></div>
                  <FieldErrorMessage name="travelDate" error={errors.travelDate} />
                </label>
                {pickupTimeNeeded && (
                <label className={`${fieldClass(errors.pickupTime)} time-booking-field`}>
                  <span>{t("pickupTimeLabel", "Pick-up time")}</span>
                  <div className="field-control time-field-control" onClick={() => openTimePicker("transfer-pickup-time")}><Icon name="clock" className="icon" /><span className="time-picker-value">{values.pickupTime || t("chooseTime", "Choose time")}</span><input id="transfer-pickup-time" type="time" {...register("pickupTime")} {...fieldStatus("pickupTime", errors.pickupTime)} /></div>
                  <FieldErrorMessage name="pickupTime" error={errors.pickupTime} />
                </label>
                )}
                {/* Ucus numarasi saatten ONCE sorulur. iOS'ta saat alanina
                    dokunmak tekerlek secicisini acar ve seciciden cikinca o
                    anki saat alana yazilir; alan artik dolu ve kirli olur,
                    dogrulanan saat de bir daha yazilamaz. Sira bu: numarayi
                    yaz, saat kendiliginden dolsun, saate hic dokunma. */}
                {hasFlight && (<>
                <label className={fieldClass(errors.flightNumber)}>
                  <span>{departing ? t("departureFlightNumber", "Departure flight number") : t("arrivalFlightNumber", "Arrival flight number")}</span>
                  {/* Only an arrival is looked up: the schedule we query is
                      the one for landings at AYT, and asking it about the
                      guest's outbound flight answered about another
                      aircraft - or called their own flight wrong-airport. */}
                  <div className="field-control"><Icon name="plane" className="icon" /><input id="flight-number" maxLength={12} placeholder="TK1234" {...(() => { const f = register("flightNumber"); return { ...f, onBlur: (e: React.FocusEvent<HTMLInputElement>) => { void f.onBlur(e); if (!departing) void runFlightCheck(); } }; })()} {...fieldStatus("flightNumber", errors.flightNumber)} /></div>
                  <FieldErrorMessage name="flightNumber" error={errors.flightNumber} />
                  {!departing && renderFlightHints()}
                </label>
                <label className={`${fieldClass(errors.arrivalTime)} time-booking-field`}>
                  <span>{departing ? t("departureFlightTime", "Departure flight time") : t("arrivalFlightTime", "Flight arrival time")}</span>
                  <div className="field-control time-field-control" onClick={() => openTimePicker("flight-arrival-time")}><Icon name="clock" className="icon" /><span className="time-picker-value">{values.arrivalTime || t("chooseTime", "Choose time")}</span><input id="flight-arrival-time" type="time" {...register("arrivalTime")} {...fieldStatus("arrivalTime", errors.arrivalTime)} /></div>
                  <FieldErrorMessage name="arrivalTime" error={errors.arrivalTime} />
                </label>
                </>)}
              </div>

              {values.tripType === "round_trip" && (
                <div className="booking-row booking-return-row" id="return-journey-row">
                  <label className={fieldClass(errors.returnDate)}>
                    <span>{t("returnDate", "Return date")}</span>
                    <div className="field-control"><Icon name="calendar" className="icon" /><input id="return-date" type="date" min={values.travelDate || minimumDate || undefined} {...register("returnDate")} {...fieldStatus("returnDate", errors.returnDate)} /></div>
                    <FieldErrorMessage name="returnDate" error={errors.returnDate} />
                  </label>
                  <label className={`${fieldClass(errors.returnPickupTime)} time-booking-field`}>
                    <span>{t("returnPickupTime", "Return pick-up time")}</span>
                    <div className="field-control time-field-control" onClick={() => openTimePicker("return-pickup-time")}><Icon name="clock" className="icon" /><span className="time-picker-value">{values.returnPickupTime || t("chooseTime", "Choose time")}</span><input id="return-pickup-time" type="time" {...register("returnPickupTime")} {...fieldStatus("returnPickupTime", errors.returnPickupTime)} /></div>
                    <FieldErrorMessage name="returnPickupTime" error={errors.returnPickupTime} />
                  </label>
                  <label className={fieldClass(errors.returnFlightNumber)}>
                    <span>{t("returnFlightNumber", "Return flight number")}</span>
                    <div className="field-control"><Icon name="plane" className="icon" /><input id="return-flight-number" maxLength={12} placeholder="TK1235" {...register("returnFlightNumber")} {...fieldStatus("returnFlightNumber", errors.returnFlightNumber)} /></div>
                    <FieldErrorMessage name="returnFlightNumber" error={errors.returnFlightNumber} />
                  </label>
                </div>
              )}

              {values.pickup === "private_address" && (
                <div className="booking-row booking-address-row" id="pickup-address-row">
                  <label className={fieldClass(errors.pickupAddress)}>
                    <span>{t("pickupAddress", "Full pick-up address")}</span>
                    <div className="field-control"><Icon name="pin" className="icon" /><input id="pickup-address" maxLength={160} placeholder={t("pickupAddressPlaceholder", "Hotel name, street, building number and district")} {...register("pickupAddress")} {...fieldStatus("pickupAddress", errors.pickupAddress)} /></div>
                    <FieldErrorMessage name="pickupAddress" error={errors.pickupAddress} />
                  </label>
                </div>
              )}

              {values.destination === "private_address" && (
                <div className="booking-row booking-address-row" id="dropoff-address-row">
                  <label className={fieldClass(errors.dropoffAddress)}>
                    <span>{t("dropoffAddress", "Full drop-off address")}</span>
                    <div className="field-control"><Icon name="pin" className="icon" /><input id="dropoff-address" maxLength={160} placeholder={t("dropoffAddressPlaceholder", "Hotel name, street, building number and district")} {...register("dropoffAddress")} {...fieldStatus("dropoffAddress", errors.dropoffAddress)} /></div>
                    <FieldErrorMessage name="dropoffAddress" error={errors.dropoffAddress} />
                  </label>
                </div>
              )}

              <div className="booking-row booking-options-row">
                <label className={fieldClass(errors.luggage)}>
                  <span>{t("luggageLabel", "Large luggage")}</span>
                  <div className="field-control"><Icon name="luggage" className="icon" /><select id="luggage" {...register("luggage")} {...fieldStatus("luggage", errors.luggage)}><option value="">{t("selectLuggage", "Select")}</option>{Array.from({ length: 13 }, (_, index) => <option value={index} key={index}>{index}</option>)}</select></div>
                  <FieldErrorMessage name="luggage" error={errors.luggage} />
                </label>
                <label className={fieldClass(errors.childSeats)}>
                  <span>{t("childSeatLabel", "Child seats")}</span>
                  <div className="field-control"><Icon name="baby" className="icon" /><select id="child-seats" {...register("childSeats")} {...fieldStatus("childSeats", errors.childSeats)}>{Array.from({ length: 5 }, (_, index) => <option value={index} key={index}>{index === 0 ? t("childSeatNone", "No child seat") : t(["", "oneChildSeat", "twoChildSeats", "threeChildSeats", "fourChildSeats"][index], `${index} child seat${index > 1 ? "s" : ""}`)}</option>)}</select></div>
                  <FieldErrorMessage name="childSeats" error={errors.childSeats} />
                </label>
              </div>
              {renderBulkyLuggageFields()}
              {childSeatCount > 0 && (
                <div className="booking-row booking-options-row">
                  {Array.from({ length: childSeatCount }, (_, i) => (
                    <label key={i} className={fieldClass((errors.childAges as unknown as FieldError[] | undefined)?.[i])}>
                      <span>{`${t("childAgeLabel", "Child")} ${i + 1} ${t("childAgeLabelAge", "age")}`}</span>
                      <div className="field-control"><Icon name="baby" className="icon" /><select id={`child-age-${i}`} {...register(`childAges.${i}`)} {...fieldStatus(`childAges-${i}`, (errors.childAges as unknown as FieldError[] | undefined)?.[i])}><option value="">{t("childAgeSelect", "Select age")}</option>{Array.from({ length: 12 }, (_, age) => <option value={age} key={age}>{age === 0 ? t("childAgeBaby", "Under 1") : `${age}`}</option>)}</select></div>
                      <FieldErrorMessage name={`childAges-${i}`} error={(errors.childAges as unknown as FieldError[] | undefined)?.[i]} />
                    </label>
                  ))}
                </div>
              )}
              {!vitoFits && !ultraLuxOf(values.vehicle) && <p className="capacity-note">{t("capacitySwitchedSprinter", "We selected the Sprinter for this passenger and luggage count.")}</p>}

              <div className="booking-footer booking-footer-step">
                <button className="booking-back-btn" type="button" onClick={() => setStep(1)}>
                  <Icon name="arrow-left" className="icon" />
                  <span>{t("back", "Back")}</span>
                </button>
                <button className="quote-submit" type="button" id="main-book-step2" onClick={advanceToStep3}>
                  <span>{t("continue", "Continue")}</span>
                  <Icon name="arrow-right" className="icon" />
                </button>
              </div>
            </>
          )}

          {/* ── Daily chauffeur travel details ─────────────────────── */}
          {isDailyChauffeur && (
            <>
              <div className="booking-row booking-outbound-row daily-period-row">
                <label className={fieldClass(errors.travelDate)}><span>{t("serviceStartDate", "First service day")}</span><div className="field-control"><Icon name="calendar" className="icon" /><input id="travel-date" type="date" min={minimumDate || undefined} {...register("travelDate")} {...fieldStatus("travelDate", errors.travelDate)} /></div><FieldErrorMessage name="travelDate" error={errors.travelDate} /></label>
                <label className={fieldClass(errors.serviceEndDate)}><span>{t("serviceEndDate", "Last service day")}</span><div className="field-control"><Icon name="calendar" className="icon" /><input id="service-end-date" type="date" min={values.travelDate || minimumDate || undefined} {...register("serviceEndDate")} {...fieldStatus("serviceEndDate", errors.serviceEndDate)} /></div><FieldErrorMessage name="serviceEndDate" error={errors.serviceEndDate} /></label>
                <label className={`${fieldClass(errors.pickupTime)} time-booking-field`}><span>{t("dailyPickupTime", "Service start time")}</span><div className="field-control time-field-control" onClick={() => openTimePicker("daily-pickup-time")}><Icon name="clock" className="icon" /><span className="time-picker-value">{values.pickupTime || t("chooseTime", "Choose time")}</span><input id="daily-pickup-time" type="time" {...register("pickupTime")} {...fieldStatus("pickupTime", errors.pickupTime)} /></div><FieldErrorMessage name="pickupTime" error={errors.pickupTime} /></label>
              </div>
              <div className="booking-row booking-outbound-row">
                {/* Step 2'deki ile ayni sira: once ucus numarasi, sonra saat. */}
                <label className={fieldClass(errors.flightNumber)}><span>{t("arrivalFlightNumberOptional", "Arrival flight number (optional)")}</span><div className="field-control"><Icon name="plane" className="icon" /><input id="flight-number" maxLength={12} placeholder="TK1234" {...(() => { const f = register("flightNumber"); return { ...f, onBlur: (e: React.FocusEvent<HTMLInputElement>) => { void f.onBlur(e); void runFlightCheck(); } }; })()} {...fieldStatus("flightNumber", errors.flightNumber)} /></div><FieldErrorMessage name="flightNumber" error={errors.flightNumber} />{renderFlightHints()}</label>
                <label className={`${fieldClass(errors.arrivalTime)} time-booking-field`}><span>{t("arrivalFlightTimeOptional", "Arrival flight time (optional)")}</span><div className="field-control time-field-control" onClick={() => openTimePicker("flight-arrival-time")}><Icon name="clock" className="icon" /><span className="time-picker-value">{values.arrivalTime || t("chooseTime", "Choose time")}</span><input id="flight-arrival-time" type="time" {...register("arrivalTime")} {...fieldStatus("arrivalTime", errors.arrivalTime)} /></div><FieldErrorMessage name="arrivalTime" error={errors.arrivalTime} /></label>
                <div className="daily-price-summary"><small>{t("servicePrice", "Service price")}</small><strong>€{dailyRateEur} × {hireDays || 0} = €{quote.price}</strong><span>{t("fuelExcludedDetail", "Fuel is not included and is paid separately according to use.")}</span></div>
              </div>
              <div className="booking-row booking-return-row daily-departure-row">
                <label className={fieldClass(errors.departureFlightDate)}><span>{t("departureFlightDate", "Departure flight date (optional)")}</span><div className="field-control"><Icon name="calendar" className="icon" /><input id="departure-flight-date" type="date" min={values.travelDate || minimumDate || undefined} {...register("departureFlightDate")} {...fieldStatus("departureFlightDate", errors.departureFlightDate)} /></div><FieldErrorMessage name="departureFlightDate" error={errors.departureFlightDate} /></label>
                <label className={`${fieldClass(errors.departureFlightTime)} time-booking-field`}><span>{t("departureFlightTime", "Departure flight time")}</span><div className="field-control time-field-control" onClick={() => openTimePicker("departure-flight-time")}><Icon name="clock" className="icon" /><span className="time-picker-value">{values.departureFlightTime || t("chooseTime", "Choose time")}</span><input id="departure-flight-time" type="time" {...register("departureFlightTime")} {...fieldStatus("departureFlightTime", errors.departureFlightTime)} /></div><FieldErrorMessage name="departureFlightTime" error={errors.departureFlightTime} /></label>
                <label className={fieldClass(errors.departureFlightNumber)}><span>{t("departureFlightNumber", "Departure flight number")}</span><div className="field-control"><Icon name="plane" className="icon" /><input id="departure-flight-number" maxLength={12} placeholder="TK1235" {...register("departureFlightNumber")} {...fieldStatus("departureFlightNumber", errors.departureFlightNumber)} /></div><FieldErrorMessage name="departureFlightNumber" error={errors.departureFlightNumber} /></label>
              </div>
              <div className="booking-row booking-options-row">
                <label className={fieldClass(errors.luggage)}><span>{t("luggageLabel", "Large luggage")}</span><div className="field-control"><Icon name="luggage" className="icon" /><select id="luggage" {...register("luggage")} {...fieldStatus("luggage", errors.luggage)}><option value="">{t("selectLuggage", "Select")}</option>{Array.from({ length: 13 }, (_, index) => <option value={index} key={index}>{index}</option>)}</select></div><FieldErrorMessage name="luggage" error={errors.luggage} /></label>
                {renderGuestHotelField()}
                <label className={fieldClass(errors.childSeats)}><span>{t("childSeatLabel", "Child seats")}</span><div className="field-control"><Icon name="baby" className="icon" /><select id="child-seats" {...register("childSeats")} {...fieldStatus("childSeats", errors.childSeats)}>{Array.from({ length: 5 }, (_, index) => <option value={index} key={index}>{index === 0 ? t("childSeatNone", "No child seat") : t(["", "oneChildSeat", "twoChildSeats", "threeChildSeats", "fourChildSeats"][index], `${index} child seat${index > 1 ? "s" : ""}`)}</option>)}</select></div><FieldErrorMessage name="childSeats" error={errors.childSeats} /></label>
              </div>
              {renderBulkyLuggageFields()}
              {childSeatCount > 0 && (
                <div className="booking-row booking-options-row">
                  {Array.from({ length: childSeatCount }, (_, i) => (
                    <label key={i} className={fieldClass((errors.childAges as unknown as FieldError[] | undefined)?.[i])}>
                      <span>{`${t("childAgeLabel", "Child")} ${i + 1} ${t("childAgeLabelAge", "age")}`}</span>
                      <div className="field-control"><Icon name="baby" className="icon" /><select id={`child-age-${i}`} {...register(`childAges.${i}`)} {...fieldStatus(`childAges-${i}`, (errors.childAges as unknown as FieldError[] | undefined)?.[i])}><option value="">{t("childAgeSelect", "Select age")}</option>{Array.from({ length: 12 }, (_, age) => <option value={age} key={age}>{age === 0 ? t("childAgeBaby", "Under 1") : `${age}`}</option>)}</select></div>
                      <FieldErrorMessage name={`childAges-${i}`} error={(errors.childAges as unknown as FieldError[] | undefined)?.[i]} />
                    </label>
                  ))}
                </div>
              )}
            </>
          )}

          {/* ── Step 3: Contact + payment (non-daily) ─────────────── */}
          {(isDailyChauffeur || step === 3) && (
            <>
              <div className="booking-row booking-row-personal">
                <label className={fieldClass(errors.customerName)}><span>{t("fullName", "Full name")}</span><div className="field-control"><input id="customer-name" autoComplete="name" maxLength={80} placeholder="John Smith" {...register("customerName")} {...fieldStatus("customerName", errors.customerName)} /></div><FieldErrorMessage name="customerName" error={errors.customerName} /></label>
                {/* The phone field carries no default country, so it opens
                    empty rather than pre-filled with a dial code taken from
                    the site language. A guest typing their own +90… then
                    gets that number; with "+44 " already sitting in the box
                    it became "+44 905…" and the form rejected a number they
                    had typed correctly. The country select follows whatever
                    code they type. */}
                <label className={fieldClass(errors.customerPhone)}><span>{t("phoneLabel", "Phone / WhatsApp")}</span><div className="field-control phone-field-control"><Controller control={control} name="customerPhone" render={({ field }) => <LazyPhoneInput id="customer-phone" {...fieldStatus("customerPhone", errors.customerPhone)} international autoComplete="tel" placeholder="+44 7400 123456" value={field.value || undefined} onChange={value => field.onChange(value ?? "")} onBlur={field.onBlur} />} /></div><FieldErrorMessage name="customerPhone" error={errors.customerPhone} /></label>
                <label className={fieldClass(errors.customerEmail)}><span>{t("emailLabel", "Email")}</span><div className="field-control"><input id="customer-email" type="email" autoComplete="email" maxLength={120} placeholder="john@example.com" {...register("customerEmail")} {...fieldStatus("customerEmail", errors.customerEmail)} /></div><FieldErrorMessage name="customerEmail" error={errors.customerEmail} /></label>
              </div>

              <fieldset className="payment-method-panel">
                <legend>{t("paymentMethod", "Choose payment method")}</legend>
                <div className="payment-method-options">
                  <label className="payment-method-option payment-method-option-recommended">
                    <input type="radio" name="paymentMethod" value="cash" checked={!payByCard} onChange={() => setPaymentMethod("cash")} />
                    <span className="payment-method-radio" aria-hidden="true" />
                    <span className="payment-method-copy">
                      <span className="payment-method-heading"><strong>{t("cashPayment", "Pay in the vehicle")}</strong><small>{t("recommended", "Recommended")}</small></span>
                      <span>{t("cashPaymentDescription", "No online prepayment. You pay the fixed total to your driver in cash at the start of the journey.")}</span>
                    </span>
                    <Icon name="cash" className="icon" />
                  </label>
                  {cardAvailable && (
                    <label className="payment-method-option">
                      <input type="radio" name="paymentMethod" value="card" checked={payByCard} onChange={() => setPaymentMethod("card")} />
                      <span className="payment-method-radio" aria-hidden="true" />
                      <span className="payment-method-copy">
                        <span className="payment-method-heading"><strong>{t("cardPayment", "Pay online by card")}</strong></span>
                        <span>{t("cardPaymentDescription", "Pay the fixed total now on a secure page. Your booking is confirmed once the payment succeeds.")}</span>
                      </span>
                      <Icon name="card" className="icon" />
                    </label>
                  )}
                </div>
              </fieldset>


              <div className="booking-footer booking-footer-step">
                {!isDailyChauffeur && (
                  <button className="booking-back-btn" type="button" onClick={() => setStep(2)}>
                    <Icon name="arrow-right" className="icon icon-flip" />
                    <span>{t("back", "Back")}</span>
                  </button>
                )}
                <p className="booking-includes">{isDailyChauffeur ? t("dailyQuoteIncludes", "Includes the selected vehicle and chauffeur with no kilometre or hour limit. Fuel is excluded.") : t("quoteIncludes", "Includes meet & greet, flight tracking, parking, 90 minutes of waiting and bottled water.")}</p>
                <button className="quote-submit" type="submit" id="main-book-submit" disabled={submitting}>
                  <span>{submitting ? "…" : isDailyChauffeur ? t("reviewAndConfirm", "Review and confirm") : isPrivateAddressQuote ? t("requestQuote", "Request a price quote") : payByCard ? t("confirmCardBooking", "Continue to secure payment") : t("confirmCashBooking", "Confirm booking — pay in vehicle")}</span>
                  <Icon name="arrow-right" className="icon" />
                </button>
              </div>
              {submitError && <p className="payment-error" id="payment-error-message" role="alert">{submitError}</p>}
            </>
          )}

        </form>
        {excursion && (
          <div className="booking-card lol-inline-card">
            <Suspense fallback={<LandOfLegendsFormPlaceholder />}>
              <LandOfLegendsForm language={excursionLanguage} />
            </Suspense>
          </div>
        )}
      </div>

      {pendingDailyBooking && <div className="quote-modal open fuel-terms-modal" id="fuel-terms-modal" role="dialog" aria-modal="true" aria-labelledby="fuel-terms-title"><button className="modal-backdrop" aria-label={t("close", "Close")} onClick={() => setPendingDailyBooking(null)} /><div className="modal-card"><button className="modal-close" type="button" aria-label={t("close", "Close")} onClick={() => setPendingDailyBooking(null)}><Icon name="close" /></button><div className="fuel-terms-content"><span className="fuel-terms-icon" aria-hidden="true">⛽</span><h2 id="fuel-terms-title">{t("fuelTermsTitle", "Important information about fuel")}</h2><p>{t("fuelTermsBody", "The daily €150 service fee includes the vehicle and chauffeur. Fuel is not included. You will pay the actual fuel cost separately according to use.").replace("150", String(dailyRateEur))}</p><label className="fuel-terms-check"><input type="checkbox" autoFocus checked={fuelAcknowledged} onChange={event => setFuelAcknowledged(event.target.checked)} /><span>{t("fuelTermsCheckbox", "I understand that fuel is excluded and will be paid separately based on use.")}</span></label><div className="fuel-terms-actions"><button className="fuel-terms-cancel" type="button" onClick={() => setPendingDailyBooking(null)}>{t("cancel", "Cancel")}</button><button className="button button-gold" type="button" disabled={!fuelAcknowledged || submitting} onClick={confirmDailyBooking}>{submitting ? "…" : t("understandAndConfirm", "I understand and confirm")}</button></div></div></div></div>}
      {confirmation && <div className="quote-modal open" id="quote-modal" role="dialog" aria-modal="true" aria-labelledby="quote-modal-title"><button className="modal-backdrop" aria-label="Close" onClick={() => setConfirmation(null)} /><div className="modal-card"><button className="modal-close" type="button" aria-label="Close" onClick={() => setConfirmation(null)}><Icon name="close" /></button><div className="booking-confirmed"><div className="confirmed-check confirmed-pending" aria-hidden="true"><Icon name="clock" /></div><h2 id="quote-modal-title">{t("requestReceived", "Request Received")}</h2><p className="confirmed-ref"><span>{t("referenceLabel", "Reference")}</span>&nbsp;<strong id="confirmed-ref">{confirmation.ref}</strong></p><p className="confirmed-msg">{t("approvalPending", "We received your request and will review your details. You'll receive an approval message via WhatsApp shortly.")}</p><a className="button button-gold" href={confirmation.whatsapp} target="_blank" rel="noreferrer" id="confirmed-whatsapp"><span>{t("whatsappUs", "WhatsApp us")}</span><Icon name="arrow-up-right" className="icon" /></a><p className="confirmed-faq">{t("faqReminder", "Before your trip, please review the FAQ section on our website.")}&nbsp;<a href={faqUrlForLanguage(language)} target="_blank" rel="noreferrer">{t("viewFaq", "View FAQ")}</a></p></div></div></div>}
    </section>
  );
}

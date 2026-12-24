import { useMemo } from "react";
import { hotelSlug, indexedHotelBySlug } from "../../../src/hotel-index.js";
import { localizedRoute, type routeCatalog } from "../../../src/routes.js";
import type { hotelCatalog } from "../../../src/hotels.js";
import { routeFare } from "../lib/booking";
import { useLivePrices } from "../lib/live-prices";
import { BookingForm } from "./BookingForm";
import { Fare } from "./Fare";
import { StaticPageHeader } from "./StaticPageHeader";

type Hotel = (typeof hotelCatalog)[keyof typeof hotelCatalog];

export function HotelPage({ hotel, fareFloor }: { hotel: Hotel; fareFloor?: { vito: number; sprinter: number } }) {
  const indexed = indexedHotelBySlug(hotelSlug(hotel.name));
  const pricedSlug = (indexed?.region ?? hotel.regionSlug) as keyof typeof routeCatalog;
  const vitoFare = Math.max(fareFloor?.vito ?? 0, routeFare(pricedSlug, "vito", useLivePrices()));
  const selection = useMemo(
    () => ({ route: pricedSlug, vehicle: "vito" as const, nonce: 1, hotel: indexed ?? undefined }),
    [pricedSlug, indexed],
  );
  const route = localizedRoute(hotel.regionSlug, "de");
  if (!route) return null;
  // Alanya is marketed as one page but priced in five sub-regions, so the
  // hotel is presented under Alanya and quoted at the price its own belde
  // carries — the same number the booking form shows.
  const priced = localizedRoute(pricedSlug, "de") ?? route;

  const transferHref = `/de/transfers/${hotel.regionSlug}/`;
  const bookingHref = "#booking";

  return <>
    <StaticPageHeader homeHref="/de/" homeLabel="Startseite" secondaryHref={transferHref} secondaryLabel="Transferroute" tertiaryHref="#kontakt" tertiaryLabel="WhatsApp" ctaHref={bookingHref} ctaLabel="Transfer buchen" />
    <main id="main-content" tabIndex={-1}>
      <section className="localized-route">
        <div className="eyebrow light"><span /><p>Antalya VIP Tourism</p></div>
        <h1>Flughafen Antalya → {hotel.name} Privattransfer</h1>
        <p>Privater Festpreis-Transfer vom Flughafen Antalya direkt zum {hotel.name}. Nachdem Sie Ihr Gepäck abgeholt haben, gehen Sie bitte zum Meet & Greet Bereich J / 777. Unser Flughafen-Team findet Ihre Buchung und bringt Sie mit Ihrem Fahrer zusammen; anschließend fährt Ihre Gruppe ohne Zwischenstopps zum Hotel.</p>
        <a className="button button-gold" href={bookingHref}>Jetzt Transfer buchen</a>
        <ul className="localized-trust"><li>Bis zu 6 Personen</li><li>Keine Vorauszahlung erforderlich</li><li>Zahlung direkt beim Fahrer</li><li>Kostenloser Kindersitz auf Anfrage</li></ul>
        <div className="localized-stats"><div><strong>{priced.durationLabel}</strong><span>Geschätzte Fahrzeit</span></div><div><strong>{priced.distance}</strong><span>Entfernung</span></div><div><Fare slug={pricedSlug} vehicle="vito" floor={fareFloor?.vito} /><span>Preis ab</span></div></div>
      </section>
      <BookingForm selection={selection} scrollOnSelect={false} />
      <section className="localized-content" id="details"><div className="localized-grid"><div>
        <h2>Ihr privater Transfer zum {hotel.name}</h2>
        <p>Die Fahrt vom Flughafen Antalya nach {route.name} dauert bei normalem Verkehr ungefähr {priced.durationLabel}. Der angegebene Festpreis gilt für das gesamte Fahrzeug, nicht pro Person.</p>
        <h3>Lage des Hotels</h3><p>{hotel.locationCopy}</p><h3>Ankunft, Zahlung und Kindersitz</h3>
        <p>Nach der Gepäckausgabe gehen Sie bitte zum Meet &amp; Greet Bereich J / 777. Unser Team bringt Sie mit Ihrem Fahrer zusammen. Wir verfolgen Ihren Flug; bei Verspätung passen wir die Abholung ohne Aufpreis an. Sie zahlen direkt beim Fahrer. Kindersitze stellen wir auf Wunsch kostenlos bereit.</p>
        <p><a className="button button-gold" href={transferHref}>Transfer nach {route.name}</a></p>
      </div><div className="localized-aside"><h2>Feste Transferpreise</h2><div className="localized-price"><p>Mercedes Vito · bis 6 Personen</p><Fare slug={pricedSlug} vehicle="vito" floor={fareFloor?.vito} /><span>Preis für das gesamte Fahrzeug</span></div><div className="localized-price"><p>Mercedes Sprinter · bis 12 Personen</p><Fare slug={pricedSlug} vehicle="sprinter" floor={fareFloor?.sprinter} /><span>Preis für das gesamte Fahrzeug</span></div></div></div></section>
      <section className="localized-faq"><h2>Häufig gestellte Fragen</h2><article><h3>Wie lange dauert die Fahrt zum {hotel.name}?</h3><p>Bei normalem Verkehr ungefähr {priced.durationLabel}.</p></article><article><h3>Was kostet der Transfer?</h3><p>Der Mercedes Vito kostet ab €{vitoFare} pro Fahrzeug.</p></article><article><h3>Was passiert bei einer Flugverspätung?</h3><p>Wir verfolgen Ihren Flug in Echtzeit und passen die Abholzeit ohne Aufpreis an.</p></article><article><h3>Wie lange wartet mein Chauffeur am Flughafen?</h3><p>Die ersten 90 Minuten nach der Landung sind kostenfrei enthalten, und bei Flugverspätungen verschiebt sich dieses Zeitfenster automatisch.</p></article><article><h3>Wie bezahle ich den Transfer?</h3><p>Bar an Ihren Chauffeur zu Beginn der Fahrt - zum Festpreis aus Ihrer Buchung, pro Fahrzeug.</p></article></section>
      <section className="localized-contact" id="kontakt"><h2>Transfer buchen</h2><p>Für Buchungen und Fragen erreichen Sie uns über WhatsApp.</p><a className="button button-gold" href="https://wa.me/905302655790">WhatsApp</a></section>
    </main>
  </>;
}

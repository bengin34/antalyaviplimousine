import { useState } from "react";
import { bookableRouteSlugs, localizedRoute, routeCatalog } from "../../../src/routes.js";
import { useLanguage } from "../i18n";
import { Fare } from "./Fare";
import { Icon } from "./Icon";

type Vehicle = "vito" | "sprinter";
type Slug = keyof typeof routeCatalog;

const vehicles = [
  { id: "vito", name: "Vito", seats: 6 },
  { id: "sprinter", name: "Sprinter", seats: 12 },
] as const;

/** Answers "what does it cost to my resort?" before the guest has scrolled. */
export function FareFinder({ onBook }: { onBook: (route: string, vehicle: Vehicle) => void }) {
  const { language, t } = useLanguage();
  const [slug, setSlug] = useState<Slug>("belek");
  const [vehicle, setVehicle] = useState<Vehicle>("vito");
  const route = localizedRoute(slug, language)!;
  const options = bookableRouteSlugs
    .map((option) => ({ slug: option, name: localizedRoute(option, language)!.name }))
    .sort((a, b) => a.name.localeCompare(b.name, language));

  return (
    <form
      className="fare-finder reveal"
      aria-label={t("instantQuote", "Get instant quote")}
      onSubmit={(event) => {
        event.preventDefault();
        onBook(slug, vehicle);
      }}
    >
      <label className="fare-finder-destination">
        <span>{t("fromAirport", "From Antalya Airport")}</span>
        <select value={slug} onChange={(event) => setSlug(event.target.value as Slug)}>
          {options.map((option) => (
            <option value={option.slug} key={option.slug}>{option.name}</option>
          ))}
        </select>
      </label>
      <fieldset className="fare-finder-vehicles">
        <legend className="sr-only">{t("vehicle", "Vehicle")}</legend>
        {vehicles.map(({ id, name, seats }) => (
          <label key={id}>
            <input type="radio" name="fare-finder-vehicle" value={id} checked={vehicle === id} onChange={() => setVehicle(id)} />
            <span>{name} <small><Icon name="users" className="icon" />{seats}</small></span>
          </label>
        ))}
      </fieldset>
      <p className="fare-finder-result" role="status">
        <Fare slug={slug} vehicle={vehicle} />
        <span><bdi>{route.durationLabel}</bdi> · <bdi>{route.distance}</bdi></span>
      </p>
      <button className="button button-gold" type="submit">
        <span>{t("bookTransfer", "Book your transfer")}</span>
        <Icon name="arrow-right" className="icon" />
      </button>
    </form>
  );
}

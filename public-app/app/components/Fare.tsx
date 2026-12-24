import type { routeCatalog } from "../../../src/routes.js";
import { routeFare } from "../lib/booking";
import { useLivePrices } from "../lib/live-prices";

/**
 * One route's fare as the booking form will charge it. The catalogue figure
 * stays in the prerendered HTML but is not painted until the live one is in,
 * so a guest never watches a price go up; the CSS reveals it anyway if the
 * live prices never arrive.
 * `floor` is the least a particular hotel can cost, from its own distance.
 */
export function Fare({ slug, vehicle, floor = 0 }: { slug: keyof typeof routeCatalog; vehicle: "vito" | "sprinter"; floor?: number }) {
  const live = useLivePrices();
  return <strong className={live ? "fare" : "fare fare-pending"}>€{Math.max(floor, routeFare(slug, vehicle, live))}</strong>;
}

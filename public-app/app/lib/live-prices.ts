import { useEffect, useState } from "react";
import { fetchLivePriceOverrides, type LivePriceOverrides } from "./booking";

let pending: Promise<LivePriceOverrides> | null = null;

/**
 * The admin's live prices, or null while they are on their way. Every fare on
 * a page reads the same request, so a card can never disagree with the form.
 */
export function useLivePrices() {
  const [live, setLive] = useState<LivePriceOverrides | null>(null);
  useEffect(() => {
    let cancelled = false;
    pending ??= fetchLivePriceOverrides();
    void pending.then((overrides) => {
      if (!cancelled) setLive(overrides);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return live;
}

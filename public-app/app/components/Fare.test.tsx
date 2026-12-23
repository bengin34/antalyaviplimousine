// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { LanguageProvider } from "../i18n";
import { LandOfLegendsBookingCopyProvider } from "../lib/land-of-legends-booking-copy";
import { landOfLegendsBookingCopy, pageMessages } from "../lib/page-data.server";
import { BookingForm } from "./BookingForm";
import { FareFinder } from "./FareFinder";

vi.mock("../lib/booking", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/booking")>()),
  fetchLivePriceOverrides: async () => ({ routePrices: { "belek:vito": 77, "side:sprinter": 199 } }),
}));

afterEach(cleanup);

const wrap = (node: React.ReactNode) => (
  <LanguageProvider initialLanguage="en" messages={pageMessages("en")}>
    <LandOfLegendsBookingCopyProvider copy={landOfLegendsBookingCopy("en")}>{node}</LandOfLegendsBookingCopyProvider>
  </LanguageProvider>
);

test("the fare finder quotes the admin's live price and books that route and vehicle", async () => {
  const onBook = vi.fn();
  render(wrap(<FareFinder onBook={onBook} />));
  expect(await screen.findByText("€77")).toBeInTheDocument();

  fireEvent.change(screen.getByRole("combobox"), { target: { value: "side" } });
  fireEvent.click(screen.getByRole("radio", { name: /Sprinter/ }));
  expect(screen.getByText("€199")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button"));
  expect(onBook).toHaveBeenCalledWith("side", "sprinter");
});

test("a preselected route opens on the step that asks for the hotel, at the live price", async () => {
  const { container } = render(wrap(<BookingForm selection={{ route: "belek", vehicle: "vito", nonce: 1 }} scrollOnSelect={false} />));
  await waitFor(() => expect(container.querySelector(".price-display-amount")).toHaveTextContent("€77"));
  expect(container.querySelector("#hotel-name")).toBeInTheDocument();

  fireEvent.click(container.querySelector("#main-book-step1")!);
  await waitFor(() => expect(container.querySelector("#hotel-name")).toHaveAttribute("aria-invalid", "true"));
});

test("a return flight typed wrong on step 2 is shown there when the last step is submitted", async () => {
  const { container } = render(wrap(<BookingForm selection={{ route: "belek", vehicle: "vito", nonce: 1 }} scrollOnSelect={false} />));
  const type = (selector: string, value: string) => fireEvent.change(container.querySelector(selector)!, { target: { value } });
  const future = `${new Date().getFullYear() + 1}-08-10`;

  fireEvent.click(container.querySelector('input[value="round_trip"]')!);
  type("#hotel-name", "Test Hotel");
  fireEvent.click(container.querySelector("#main-book-step1")!);
  await waitFor(() => expect(container.querySelector("#travel-date")).toBeInTheDocument());

  type("#travel-date", future);
  type("#flight-number", "TK1234");
  type("#return-date", future);
  type("#return-pickup-time", "09:00");
  type("#return-flight-number", "??");
  type("#luggage", "2");
  fireEvent.click(container.querySelector("#main-book-step2")!);
  await waitFor(() => expect(container.querySelector("#customer-phone")).toBeInTheDocument());

  type("#customer-name", "Test Guest");
  type("#customer-phone", "+491701234567");
  type("#customer-email", "guest@example.com");
  fireEvent.submit(container.querySelector("#quote-form")!);

  await waitFor(() => expect(container.querySelector("#return-flight-number")).toHaveAttribute("aria-invalid", "true"));
});

// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { REQUIRED_ROUTE_SLUGS } from "../../../supabase/functions/_shared/driver-application";
import { DriverApplicationPage } from "./DriverApplicationPage";

// jsdom decodes no images; the real resize is checked in a browser.
vi.mock("../lib/shrink-photo", () => ({
  shrinkPhoto: vi.fn(async (file: File) => {
    if (file.name === "broken.heic") throw new Error("cannot decode");
    return new Blob([file.name], { type: "image/jpeg" });
  }),
}));

// The admin's live fare for Belek differs from the catalogue's 45.
vi.mock("../lib/live-prices", () => ({ useLivePrices: () => ({ routePrices: { "belek:vito": 50, "belek:sprinter": 80 } }) }));

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => undefined;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const pick = (label: RegExp, name = "photo.jpg") =>
  fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(["x"], name)] } });

const typePrice = (slug: string, value: string) =>
  fireEvent.change(document.querySelector(`[name="price-${slug}"]`)!, { target: { value } });

async function fillForm() {
  type("Ad soyad", "Mehmet Yılmaz");
  type("Telefon (WhatsApp)", "0532 123 45 67");
  type("Marka ve model", "Mercedes Vito");
  type("Model yılı", "2022");
  type("Plaka", "07 ABC 123");
  for (const slug of REQUIRED_ROUTE_SLUGS) typePrice(slug, "20");
  fireEvent.click(screen.getByLabelText("Temel"));
  fireEvent.click(screen.getByLabelText("Var"));
  fireEvent.click(screen.getByRole("checkbox"));
  for (const label of [/Aracın önü/, /Aracın yanı/, /Koltuklar/, /Ruhsat/, /Ek belge \(varsa\)/]) pick(label);
  await waitFor(() => expect(screen.getAllByText("Değiştir")).toHaveLength(5));
}
const send = () => fireEvent.click(screen.getByRole("button", { name: "Başvuruyu gönder" }));

describe("DriverApplicationPage", () => {
  test("sends the answers and every photo in one request, then confirms", async () => {
    fetchMock.mockResolvedValue(new Response('{"ok":true}', { headers: { "Content-Type": "application/json" } }));
    render(<DriverApplicationPage />);
    await fillForm();
    send();

    expect(await screen.findByRole("heading", { name: "Başvurun bize ulaştı" })).toHaveFocus();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/functions\/v1\/submit-driver-application$/);
    const body = init.body as FormData;
    expect(JSON.parse(String(body.get("application")))).toMatchObject({
      full_name: "Mehmet Yılmaz", has_child_seat: true, english_level: "basic", route_prices: Object.fromEntries(REQUIRED_ROUTE_SLUGS.map((slug) => [slug, "20"])), consent: true,
    });
    expect(body.getAll("vehicle_photo")).toHaveLength(3);
    expect(body.getAll("registration_photo")).toHaveLength(1);
    expect(body.getAll("extra_document")).toHaveLength(1);
  });

  test("an empty form sends nothing and moves to the first problem", async () => {
    render(<DriverApplicationPage />);
    send();

    await waitFor(() => expect(screen.getByLabelText("Ad soyad")).toHaveFocus());
    expect(screen.getByText("Aracın 3 fotoğrafını da ekle.")).toBeInTheDocument();
    expect(screen.getByText("Ruhsatın fotoğrafını ekle.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    for (const slug of REQUIRED_ROUTE_SLUGS.slice(1)) typePrice(slug, "20");
    expect(screen.getByText("Antalya ve çevresindeki bütün rotalara fiyat yaz.")).toBeInTheDocument();
    expect(document.querySelectorAll('[name^="price-"][aria-invalid]')).toHaveLength(1);
    typePrice(REQUIRED_ROUTE_SLUGS[0], "20");
    expect(screen.queryByText("Antalya ve çevresindeki bütün rotalara fiyat yaz.")).toBeNull();
    expect(screen.getByText("Adını ve soyadını yaz.")).toBeInTheDocument();
  });

  test("warns when our profit drops below 15 euro, and still lets the driver send", async () => {
    fetchMock.mockResolvedValue(new Response('{"ok":true}', { headers: { "Content-Type": "application/json" } }));
    render(<DriverApplicationPage />);
    await fillForm();
    const warning = () => screen.queryByText(/transfer alma şansın azalır/);

    typePrice("belek", "35");
    expect(warning()).toBeNull();
    typePrice("belek", "36");
    expect(warning()).toBeInTheDocument();
    type("Marka ve model", "Mercedes Sprinter");
    expect(warning()).toBeNull();
    type("Marka ve model", "Ford Transit Custom");
    expect(warning()).toBeInTheDocument();
    type("Marka ve model", "Ford Transit");
    expect(warning()).toBeNull();
    typePrice("belek", "66");
    expect(warning()).toBeInTheDocument();

    send();
    expect(await screen.findByRole("heading", { name: "Başvurun bize ulaştı" })).toBeInTheDocument();
  });

  test("a photo the browser cannot open is named, not silently dropped", async () => {
    render(<DriverApplicationPage />);
    pick(/Aracın önü/, "broken.heic");
    expect(await screen.findByText(/Bu fotoğraf açılamadı/)).toBeInTheDocument();
  });

  test("a failed upload keeps the form filled and says what happened", async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"error":"Biraz sonra tekrar dene."}', { status: 500 }));
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    render(<DriverApplicationPage />);
    await fillForm();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Biraz sonra tekrar dene.");
    expect(screen.getByLabelText("Ad soyad")).toHaveValue("Mehmet Yılmaz");

    send();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("İnternet bağlantını kontrol edip"));
  });
});

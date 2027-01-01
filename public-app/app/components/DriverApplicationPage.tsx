import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { getFunctionErrorMessage } from "../../../src/lib/api.js";
import { invokeFunction } from "../../../src/lib/supabase-rest";
import { bookableRouteSlugs, routeCatalog } from "../../../src/routes.js";
import {
  isRoutePriceInvalid,
  isRoutePriceMissing,
  MAX_EXTRA_DOCUMENTS,
  REQUIRED_ROUTE_SLUGS,
  routePricesError,
  validateDriverApplication,
  type DriverApplicationErrors,
} from "../../../supabase/functions/_shared/driver-application";
import { routeFare, type LivePriceOverrides } from "../lib/booking";
import { useLivePrices } from "../lib/live-prices";
import { shrinkPhoto } from "../lib/shrink-photo";
import { Icon } from "./Icon";
import { StaticPageHeader } from "./StaticPageHeader";

const whatsApp = `https://wa.me/905302655790?text=${encodeURIComponent("Merhaba, şoför başvurusu hakkında yazıyorum.")}`;

const vehiclePhotoLabels = ["Aracın önü", "Aracın yanı", "Koltuklar"];

type RouteSlug = keyof typeof routeCatalog;

// "Alanya" is left out: its three parts sell at different fares and are asked one by one.
const routes = (bookableRouteSlugs as RouteSlug[])
  .filter((slug) => slug !== "alanya")
  .map((slug) => ({ slug, name: routeCatalog[slug].names.tr, distanceKm: routeCatalog[slug].distanceKm }))
  .sort((a, b) => a.distanceKm - b.distanceKm);
const routeGroups = [
  { title: "Antalya ve çevresi", hint: "Hepsine fiyat yaz.", routes: routes.filter(({ slug }) => REQUIRED_ROUTE_SLUGS.includes(slug)) },
  { title: "Uzun rotalar", hint: "Gitmediğin rotayı boş bırak.", routes: routes.filter(({ slug }) => !REQUIRED_ROUTE_SLUGS.includes(slug)) },
];

const MIN_PROFIT_EUR = 15;

/** True when the customer's fare leaves us less than MIN_PROFIT_EUR. */
function isPriceHigh(slug: RouteSlug, price: string | undefined, vehicleModel: string, live: LivePriceOverrides | null) {
  if (!price || isRoutePriceInvalid(price)) return false;
  // shortcut: big vans are recognised by name; ask for the vehicle class if a model is missed.
  const vehicle = /sprinter|crafter|transit(?!\s*custom)|ducato|master|boxer|jumper|movano|daily/i.test(vehicleModel) ? "sprinter" : "vito";
  return routeFare(slug, vehicle, live) - Number(price) < MIN_PROFIT_EUR;
}

type FormErrors = DriverApplicationErrors & Partial<Record<"vehicle_photos" | "registration_photo", string>>;

const errorId = (name: string) => `driver-error-${name}`;
const invalid = (name: string, error?: string) =>
  error ? { "aria-invalid": true as const, "aria-describedby": errorId(name) } : {};

function ErrorText({ name, error }: { name: string; error?: string }) {
  return error ? <p className="driver-error" id={errorId(name)}>{error}</p> : null;
}

function TextField({ name, label, hint, error, ...input }: {
  name: string; label: string; hint?: string; error?: string;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="driver-field">
      <label htmlFor={`driver-${name}`}>{label}</label>
      <input id={`driver-${name}`} name={name} {...input} {...invalid(name, error)} />
      {hint && !error && <p className="driver-hint">{hint}</p>}
      <ErrorText name={name} error={error} />
    </div>
  );
}

function ChoiceField({ name, legend, options, error }: {
  name: string; legend: string; options: ReadonlyArray<[value: string, label: string]>; error?: string;
}) {
  return (
    <fieldset className="driver-field driver-choice">
      <legend>{legend}</legend>
      <div>
        {options.map(([value, label]) => (
          <label key={value}>
            <input type="radio" name={name} value={value} {...invalid(name, error)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <ErrorText name={name} error={error} />
    </fieldset>
  );
}

function PhotoField({ label, photo, onPhoto, invalidProps }: {
  label: string; photo: Blob | null; onPhoto: (photo: Blob) => void; invalidProps?: object;
}) {
  const [preview, setPreview] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const pick = async (file?: File) => {
    if (!file) return;
    setStatus("busy");
    try {
      onPhoto(await shrinkPhoto(file));
      setStatus("idle");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <div>
      <label className={`driver-photo${preview ? " has-photo" : ""}`}>
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            // Picking the same file again must fire change again.
            event.target.value = "";
          }}
          {...invalidProps}
        />
        {preview && <img src={preview} alt="" />}
        <span>
          {preview && <Icon name="check-circle" className="icon" />}
          {label}
          <small>{status === "busy" ? "Hazırlanıyor…" : preview ? "Değiştir" : "Fotoğraf seç"}</small>
        </span>
      </label>
      {status === "failed" && <p className="driver-error" role="alert">Bu fotoğraf açılamadı. Başka bir fotoğraf seç.</p>}
    </div>
  );
}

function Section({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section className="driver-section">
      <div>
        <h2>{title}</h2>
        {intro && <p>{intro}</p>}
      </div>
      <div className="driver-section-fields">{children}</div>
    </section>
  );
}

const filled = (prices: Record<string, string>) =>
  Object.fromEntries(Object.entries(prices).filter(([, price]) => price));

const readApplication = (form: HTMLFormElement) => {
  const data = new FormData(form);
  const seat = data.get("has_child_seat");
  return {
    ...Object.fromEntries(
      ["full_name", "phone", "greeter_phone", "vehicle_model", "vehicle_year", "plate", "english_level", "note"]
        .map((name) => [name, data.get(name)]),
    ),
    has_child_seat: seat === null ? undefined : seat === "yes",
    route_prices: filled(Object.fromEntries(
      routes.map(({ slug }) => [slug, String(data.get(`price-${slug}`) ?? "").trim()]),
    )),
    consent: data.get("consent") === "on",
  };
};

export function DriverApplicationPage() {
  const [vehiclePhotos, setVehiclePhotos] = useState<Array<Blob | null>>(() => vehiclePhotoLabels.map(() => null));
  const [registration, setRegistration] = useState<Blob | null>(null);
  const [extras, setExtras] = useState<Blob[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [vehicleModel, setVehicleModel] = useState("");
  const live = useLivePrices();
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const routeError = errors.route_prices && routePricesError(filled(prices));
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sent) headingRef.current?.focus();
  }, [sent]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const application = readApplication(event.currentTarget);
    const nextErrors: FormErrors = { ...validateDriverApplication(application).errors };
    if (vehiclePhotos.some((photo) => !photo)) nextErrors.vehicle_photos = "Aracın 3 fotoğrafını da ekle.";
    if (!registration) nextErrors.registration_photo = "Ruhsatın fotoğrafını ekle.";
    setErrors(nextErrors);
    setSubmitError("");
    if (Object.keys(nextErrors).length > 0) {
      requestAnimationFrame(() => {
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }

    const body = new FormData();
    body.append("application", JSON.stringify(application));
    for (const photo of vehiclePhotos) body.append("vehicle_photo", photo!, "arac.jpg");
    body.append("registration_photo", registration!, "ruhsat.jpg");
    for (const document of extras) body.append("extra_document", document, "belge.jpg");

    setSubmitting(true);
    const { error } = await invokeFunction("submit-driver-application", { body });
    setSubmitting(false);
    if (!error) setSent(true);
    else {
      // Only our function answers with a Turkish sentence; anything else is a network or platform error.
      const answered = "context" in error && error.context instanceof Response;
      setSubmitError(answered
        ? await getFunctionErrorMessage(error)
        : "Başvuru gönderilemedi. İnternet bağlantını kontrol edip tekrar dene.");
    }
  };

  return (
    <>
      <StaticPageHeader
        homeHref="/tr/"
        homeLabel="Ana sayfa"
        secondaryHref="/tr/#contact"
        secondaryLabel="İletişim"
        ctaHref={whatsApp}
        ctaLabel="WhatsApp"
        legal
      />

      <main id="main-content" tabIndex={-1}>
        <div className="driver-hero">
          <h1 ref={headingRef} tabIndex={-1}>{sent ? "Başvurun bize ulaştı" : "Şoförümüz ol"}</h1>
          <p>
            {sent
              ? "Bilgilerini ve belgelerini inceleyip sana WhatsApp’tan yazacağız."
              : "Kendi aracınla Antalya Havalimanı transferlerinde bizimle çalış. Aracını tanıt, rota fiyatlarını kendin yaz."}
          </p>
        </div>

        {sent ? (
          <div className="driver-sent">
            <p>Başvurunda bir bilgi değişirse bize yazabilirsin.</p>
            <a className="button button-gold" href={whatsApp} target="_blank" rel="noopener">WhatsApp’tan yaz</a>
          </div>
        ) : (
          <form
            ref={formRef} className="driver-form" noValidate
            onSubmit={(event) => void submit(event)}
            onChange={(event) => {
              const { name, value } = event.target as unknown as HTMLInputElement;
              if (name.startsWith("price-")) setPrices((current) => ({ ...current, [name.slice(6)]: value.trim() }));
              if (name === "vehicle_model") setVehicleModel(value);
              setErrors((current) => (name in current ? { ...current, [name]: undefined } : current));
            }}
          >
            <p className="driver-prepare">
              Başlamadan hazırla: aracın 3 fotoğrafı ve ruhsatın fotoğrafı.
            </p>

            <Section title="Sen">
              <TextField name="full_name" label="Ad soyad" autoComplete="name" maxLength={80} error={errors.full_name} />
              <TextField name="phone" label="Telefon (WhatsApp)" type="tel" autoComplete="tel" placeholder="0532 123 45 67" maxLength={25} error={errors.phone} />
              <TextField
                name="greeter_phone" label="Havalimanı karşılamacısının telefonu (varsa)" type="tel" maxLength={25}
                hint="Yolcuyu terminalde karşılayan kişi senden ayrıysa yaz."
                error={errors.greeter_phone}
              />
              <ChoiceField
                name="english_level" legend="İngilizcen"
                options={[["none", "Bilmiyorum"], ["basic", "Temel"], ["good", "İyi"]]}
                error={errors.english_level}
              />
            </Section>

            <Section title="Aracın">
              <TextField name="vehicle_model" label="Marka ve model" placeholder="Mercedes Vito" maxLength={60} error={errors.vehicle_model} />
              <div className="driver-pair">
                <TextField name="vehicle_year" label="Model yılı" inputMode="numeric" maxLength={4} error={errors.vehicle_year} />
                <TextField name="plate" label="Plaka" placeholder="07 ABC 123" autoCapitalize="characters" autoComplete="off" maxLength={14} error={errors.plate} />
              </div>
              <ChoiceField
                name="has_child_seat" legend="Çocuk koltuğun var mı?"
                options={[["yes", "Var"], ["no", "Yok"]]}
                error={errors.has_child_seat}
              />
            </Section>

            <Section title="Fotoğraflar ve belgeler" intro="Plaka ve yazılar okunacak kadar net olsun.">
              <div>
                <div className="driver-photos">
                  {vehiclePhotoLabels.map((label, index) => (
                    <PhotoField
                      key={label}
                      label={label}
                      photo={vehiclePhotos[index]}
                      onPhoto={(photo) => setVehiclePhotos((current) => current.map((old, i) => (i === index ? photo : old)))}
                      invalidProps={vehiclePhotos[index] ? undefined : invalid("vehicle_photos", errors.vehicle_photos)}
                    />
                  ))}
                </div>
                {vehiclePhotos.some((photo) => !photo) && <ErrorText name="vehicle_photos" error={errors.vehicle_photos} />}
              </div>
              <div>
                <div className="driver-photos">
                  <PhotoField
                    label="Ruhsat"
                    photo={registration}
                    onPhoto={setRegistration}
                    invalidProps={registration ? undefined : invalid("registration_photo", errors.registration_photo)}
                  />
                  {extras.map((document, index) => (
                    <PhotoField
                      key={index}
                      label={`Ek belge ${index + 1}`}
                      photo={document}
                      onPhoto={(photo) => setExtras((current) => current.map((old, i) => (i === index ? photo : old)))}
                    />
                  ))}
                  {extras.length < MAX_EXTRA_DOCUMENTS && (
                    <PhotoField
                      key={`extra-${extras.length}`}
                      label="Ek belge (varsa)"
                      photo={null}
                      onPhoto={(photo) => setExtras((current) => [...current, photo])}
                    />
                  )}
                </div>
                {!registration && <ErrorText name="registration_photo" error={errors.registration_photo} />}
                <p className="driver-hint">
                  Ek belge: D2, SRC, sigorta gibi. Ruhsattaki T.C. kimlik numarasını kapatabilirsin.
                </p>
              </div>
            </Section>

            <Section
              title="Rota fiyatların"
              intro="Antalya Havalimanı’ndan tek yön, araç başına, euro."
            >
              <div>
                <ErrorText name="route_prices" error={routeError} />
                {routeGroups.map((group) => (
                  <div key={group.title} className="driver-route-group">
                    <h3>{group.title}</h3>
                    <p className="driver-hint">{group.hint}</p>
                    <ul className="driver-routes">
                      {group.routes.map(({ slug, name, distanceKm }) => {
                        const price = prices[slug];
                        const wrong = routeError && (isRoutePriceMissing(slug, price) || isRoutePriceInvalid(price));
                        const high = isPriceHigh(slug, price, vehicleModel, live);
                        return (
                          <li key={slug}>
                            <label htmlFor={`driver-price-${slug}`}>{name} <small>{distanceKm} km</small></label>
                            <span>
                              <input
                                id={`driver-price-${slug}`} name={`price-${slug}`}
                                inputMode="numeric" maxLength={4} autoComplete="off"
                                aria-describedby={high ? `driver-high-${slug}` : undefined}
                                {...(wrong ? invalid("route_prices", routeError) : {})}
                              />
                              <span aria-hidden="true">€</span>
                            </span>
                            <p className="driver-high" id={`driver-high-${slug}`} role="status">
                              {high && "Bu rota için yüksek bir fiyat. Böyle gönderirsen transfer alma şansın azalır."}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </Section>

            <Section title="Son adım">
              <div className="driver-field">
                <label htmlFor="driver-note">Eklemek istediğin (isteğe bağlı)</label>
                <textarea id="driver-note" name="note" rows={3} maxLength={500} {...invalid("note", errors.note)} />
                <ErrorText name="note" error={errors.note} />
              </div>
              <div className="driver-privacy" id="driver-privacy">
                <h3>Bilgilerini nasıl kullanıyoruz?</h3>
                <p>
                  Veri sorumlusu Antalya VIP Tourism, Ahmet Karadag. Bilgilerini ve belgelerini yalnızca
                  başvurunu değerlendirmek ve transfer işi için seninle iletişim kurmak amacıyla kullanırız.
                  Herkese açık yayınlamayız. Yurt dışında olabilen barındırma sağlayıcımızın sunucularında
                  saklarız. İstediğin an silinmesini isteyebilirsin:{" "}
                  <a href="mailto:support@antalyaviptourism.com">support@antalyaviptourism.com</a>.
                  Haklarının tamamı <a href="/tr/gizlilik/">gizlilik politikasında</a>.
                </p>
              </div>
              <div>
                <label className="driver-consent">
                  <input type="checkbox" name="consent" {...invalid("consent", errors.consent)} />
                  <span>Yukarıdaki metni okudum. Verdiğim bilgiler doğru ve bu belgeleri paylaşma hakkım var.</span>
                </label>
                <ErrorText name="consent" error={errors.consent} />
              </div>
              <div>
                {submitError && <p className="driver-error driver-submit-error" role="alert">{submitError}</p>}
                <button className="button button-gold driver-submit" type="submit" disabled={submitting}>
                  {submitting ? "Gönderiliyor…" : "Başvuruyu gönder"}
                </button>
              </div>
            </Section>
          </form>
        )}
      </main>

      <footer>
        <div className="footer-bottom">
          <span>© Antalya VIP Tourism</span>
          <span>
            <a href="/tr/">Ana sayfa</a> &nbsp;·&nbsp;
            <a href="/tr/gizlilik/">Gizlilik</a> &nbsp;·&nbsp;
            <a href="/tr/kunye/">Künye</a>
          </span>
        </div>
      </footer>
    </>
  );
}

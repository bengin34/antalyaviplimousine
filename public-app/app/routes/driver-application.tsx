import type { LinksFunction } from "react-router";
import { useLoaderData } from "react-router";
import { CookieConsent } from "../components/CookieConsent";
import { DriverApplicationPage } from "../components/DriverApplicationPage";
import driverApplicationStyles from "../driver-application.css?url";
import { LanguageProvider } from "../i18n";
import { pageMessages } from "../lib/page-data.server";
import { driverApplicationMeta } from "../lib/seo";

export const links: LinksFunction = () => [
  { rel: "stylesheet", href: driverApplicationStyles },
];

export function loader() {
  return { language: "tr" as const, meta: driverApplicationMeta(), messages: pageMessages("tr") };
}

export const meta = ({ loaderData }: { loaderData?: ReturnType<typeof loader> }) => loaderData?.meta ?? [];

export default function DriverApplicationRoute() {
  const { messages } = useLoaderData<typeof loader>();
  return (
    <LanguageProvider initialLanguage="tr" messages={messages}>
      <DriverApplicationPage />
      <CookieConsent />
    </LanguageProvider>
  );
}

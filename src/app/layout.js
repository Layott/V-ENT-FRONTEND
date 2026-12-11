import { Fraunces } from "next/font/google";
import "./globals.css";
import SessionWrapper from "@/components/SessionWrapper";
import JsonLd from "@/components/seo/JsonLd";
import WalkthroughProvider from "@/components/walkthrough/WalkthroughProvider";
import PageHelp from "@/components/page-help/PageHelp";
import PaystackReturn from "@/components/pay/PaystackReturn";
import ClientTimezone from "@/components/timing/ClientTimezone";
import PressState from "@/components/press-state/PressState";
import EdgeFade from "@/components/edge-fade/EdgeFade";
import DialogManager from "@/components/dialog-manager/DialogManager";
import { PlatformModulesProvider } from "@/lib/platformModules";
import { CurrencyProvider } from "@/lib/money";
import { SITE, buildMetadata, currentLocale, organizationLd, websiteLd } from "@/lib/seo";
import { sectionCopy } from "@/lib/seoCopy";
import { serverLocale } from "@/i18n/server";
import { DICT_SCRIPTS } from "@/i18n/generated/scripts";
import Script from "next/script";
import { preconnect } from "react-dom";

// Metadata is declared, not hand-written into <head>.
//
// This file used to do both: export a `metadata` object AND render <title> and
// <meta name="description"> by hand inside <head>. Next emits the exported
// object as well, so every page shipped two titles and two descriptions, and
// which one a crawler honoured was up to the crawler. Everything below is
// declared once and Next renders it.
//
// `metadataBase` is what makes every relative image and canonical resolve to an
// absolute URL. Without it Next warns and Open Graph images silently break in
// every preview, because a link preview cannot resolve `/images/og.png`.

// Loaded through next/font rather than a <link> in a hand-written <head>.
//
// The root layout used to render its own <head>. App Router builds that element
// itself from the metadata below, and the two fighting over it threw
// HierarchyRequestError - "Only one element on document allowed" - during
// hydration, which dropped every page to the client-side error screen. next/font
// also self-hosts the file, so there is no render-blocking round trip to
// fonts.googleapis.com and no third party watching who reads the site.
const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  weight: ["300", "400", "600", "700", "900"],
  variable: "--font-fraunces",
});

// A function rather than a const, for the same reason every section layout
// uses one: a const is evaluated once at build time, where there is no request
// and therefore no language, so /fr and /pt both shipped the English title and
// the English description. That is the one line of a search result anybody
// reads, and the only reason locale URLs exist at all.
export async function generateMetadata() {
  const locale = await currentLocale();
  const copy = sectionCopy('root', locale);

  return {
  metadataBase: new URL(SITE.url),
  ...(await buildMetadata({ ...copy, path: '/', locale })),
  // A per-page title becomes "Naija Free Fire Weekly | V-ENT" without every
  // page having to remember to append the brand.
  title: {
    default: copy.title,
    template: `%s | ${SITE.name}`,
  },
  applicationName: SITE.name,
  authors: [{ name: SITE.legalName, url: SITE.url }],
  creator: SITE.legalName,
  publisher: SITE.legalName,
  category: 'Esports',
  formatDetection: { telephone: false, address: false, email: false },
  icons: {
    icon: '/favicon.ico',
    apple: '/images/apple-touch-icon.png',
  },
  };
}

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#131316",
};

export default async function RootLayout({ children }) {
  // The page's own language, sent with the page so a French or Portuguese
  // reader never downloads the other two (inbox 309). English is bundled.
  const locale = await serverLocale();
  // Only the language's NAME goes to the client. The table itself was sent
  // inline and was 715 KB of every 783 KB French page (inbox 454); the page
  // now names a cached script that carries it, loaded before hydration.
  const initialTable = locale !== 'en' ? { code: locale } : null;
  const dictScript = initialTable ? DICT_SCRIPTS[locale] : null;
  // Open the connection to the API while the page's scripts are still
  // downloading (inbox 664). The box is in New Jersey, a trip from Lagos is
  // about 180 ms and a fresh secure connection three of them, so every page
  // waited ~0.5 s more for its first data than it had to. Two hints because the
  // browser keeps separate connections for script fetches (anonymous CORS)
  // and for pictures (credentialed).
  if (process.env.NEXT_PUBLIC_API_URL) {
    preconnect(process.env.NEXT_PUBLIC_API_URL, { crossOrigin: 'anonymous' });
    preconnect(process.env.NEXT_PUBLIC_API_URL);
  }
  return (
    <SessionWrapper initialTable={initialTable}>
      {/* `lang` is corrected on the client by LanguageProvider once the
          person's choice is known. It starts as `en` because that is what the
          server actually renders. */}
      <html lang="en" className={fraunces.variable}>
        <body>
          {/* Site-wide structured data, inside body rather than head.
              A fragment of <script> elements rendered into <head> made React
              throw HierarchyRequestError ("Only one element on document
              allowed") during hydration and the whole app fell over to the
              client-side error page. JSON-LD is valid anywhere in the document
              and Google reads it in body, so this is where it lives. */}
          <JsonLd data={[organizationLd(), websiteLd()]} />
          {/* The page's language table, before anything hydrates. Its name
              carries a hash of its content, so the browser keeps it for a
              year and fetches it again only when a word changes. */}
          {dictScript && <Script id="vent-i18n" src={dictScript} strategy="beforeInteractive" />}
          {/* Inside <body>, because the overlay it renders has to be a sibling
              of the page and not of <html>. Inside the session and language
              providers from SessionWrapper, so it knows who is signed in and
              which language to speak. */}
          <CurrencyProvider>
            <PlatformModulesProvider>
            <WalkthroughProvider>{children}</WalkthroughProvider>
            {/* "What is this page?", on every page and every sub-page.
                Mounted once here so nobody has to remember to add it when they
                build a new page, and so it cannot be missing from exactly the
                page a new person got stuck on. It renders nothing on a route
                with no guide written for it. */}
            <PageHelp />
            {/* Coming back from a card payment, on whatever page they land
                on. Mounted once here because the verify used to live inside
                the buy modal, and a modal is shut on a fresh page load: the
                reference sat in the address doing nothing and the money was
                at Paystack with nothing to show for it. */}
            <PaystackReturn />
            {/* The browser's zone on every API request, so a time typed with
                no zone lands where the person meant it. */}
            <ClientTimezone />
            {/* The pressed look on every control, set on pointerdown (Apple
                review S1). One listener here instead of a rule per component. */}
            <PressState />
            {/* Sideways rows fade at the edge that has more (Apple review S22). */}
            <EdgeFade />
            {/* Every pop-up: focus, Escape, Back, scroll lock, motion, phone sheet (Apple review S2, S3). */}
            <DialogManager />
            </PlatformModulesProvider>
          </CurrencyProvider>
        </body>
      </html>
    </SessionWrapper>
  );
}

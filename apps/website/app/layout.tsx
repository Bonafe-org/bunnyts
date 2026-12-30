import { Analytics } from "@vercel/analytics/next"
import type { Metadata } from "next"
import { Geist, Inter, JetBrains_Mono } from "next/font/google"
import { BrandAssetsMenu } from "@/components/brand-assets"
import { HighlightFont } from "@/components/highlight-font"
import { GetStartedBanner } from "@/components/get-started-banner"
import { PREFIXED_LOCALES } from "@/lib/locales"
import { DESCRIPTION, HOME_TITLE, SITE_NAME, SITE_URL } from "@/lib/site"
import "./globals.css"

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
})

const mono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
})

const display = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: HOME_TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  openGraph: {
    title: HOME_TITLE,
    description: DESCRIPTION,
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: DESCRIPTION,
  },
}

/** `lang` of each translated landing page, by path segment: the page is static, so the script sets it. */
const LANDING_LANGUAGES = JSON.stringify(
  Object.fromEntries(PREFIXED_LOCALES.map(({ code, tag }) => [code, tag])),
)

const THEME_INIT_SCRIPT = `(() => {
  try {
    const r = document.documentElement;
    const segment = location.pathname.replace(/^\\/|\\/$/g, "");
    const language = ${LANDING_LANGUAGES}[segment];
    if (language) r.lang = language;
    // The landing page is dark by design, in every language, whatever theme the docs are read in.
    const landing = segment === "" || Boolean(language);
    const t = !landing && localStorage.getItem("bunny:theme") === "light" ? "light" : "dark";
    r.dataset.theme = t;
    r.classList.toggle("dark", t === "dark");
    r.classList.toggle("light", t === "light");
    // The landing page's scroll choreography always runs; "bunny:motion" = "reduce" opts out of it.
    r.dataset.motion = localStorage.getItem("bunny:motion") === "reduce" ? "reduce" : "full";
  } catch {}
})();`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`dark ${sans.variable} ${mono.variable} ${display.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-black text-white antialiased">
        {children}
        <BrandAssetsMenu />
        <GetStartedBanner />
        <HighlightFont />
        <Analytics />
      </body>
    </html>
  )
}

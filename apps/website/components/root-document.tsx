/** The `<html>` document every root layout renders: fonts, theme script and the site-wide widgets. */
import { Analytics } from "@vercel/analytics/next"
import type { Metadata } from "next"
import { Geist, Inter, JetBrains_Mono } from "next/font/google"
import { BrandAssetsMenu } from "@/components/brand-assets"
import { GetStartedBanner } from "@/components/get-started-banner"
import { DESCRIPTION, HOME_TITLE, SITE_NAME, SITE_URL } from "@/lib/site"
import "@/app/globals.css"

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

export const rootMetadata: Metadata = {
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

const THEME_INIT_SCRIPT = `(() => {
  try {
    const t = localStorage.getItem("bunny:theme") === "light" ? "light" : "dark";
    const r = document.documentElement;
    r.dataset.theme = t;
    r.classList.toggle("dark", t === "dark");
    r.classList.toggle("light", t === "light");
  } catch {}
})();`

export function RootDocument({
  lang,
  children,
}: {
  /** The BCP 47 tag of the page's language. */
  readonly lang: string
  readonly children: React.ReactNode
}) {
  return (
    <html
      lang={lang}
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
        <Analytics />
      </body>
    </html>
  )
}

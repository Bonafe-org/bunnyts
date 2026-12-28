import type { Metadata } from "next"
import type { ReactNode } from "react"
import "./globals.css"

export const metadata: Metadata = {
  title: "Notes",
  description: "A BunnyTS and Next.js app, with HeroUI",
}

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-background text-foreground">
        <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16">{children}</main>
      </body>
    </html>
  )
}

"use client"

import { Button } from "@heroui/react"

/** Shown when a page fails, for example while the API is down. */
export default function ErrorPage({ reset }: { readonly reset: () => void }) {
  return (
    <>
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <Button className="self-start" variant="secondary" onPress={reset}>
        Try again
      </Button>
    </>
  )
}

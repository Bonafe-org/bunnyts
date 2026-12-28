"use client"

import { Button } from "@heroui/react"
import { useRouter } from "next/navigation"
import { api } from "../../lib/api/browser.ts"

export function SignOut() {
  const navigation = useRouter()
  return (
    <Button
      variant="secondary"
      onPress={async () => {
        await api.auth.logout()
        navigation.push("/")
      }}
    >
      Sign out
    </Button>
  )
}

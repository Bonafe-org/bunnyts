"use client"

import { useRouter } from "next/navigation"
import { api } from "../../lib/api/browser.ts"

export function SignOut() {
  const navigation = useRouter()
  return (
    <button
      type="button"
      onClick={async () => {
        await api.auth.logout()
        navigation.push("/")
      }}
    >
      Sign out
    </button>
  )
}

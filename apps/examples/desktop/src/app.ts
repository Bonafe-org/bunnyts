/** The API as a server of its own, for `build:remote`. The desktop app doesn't include it. */

import { createApi } from "./api.ts"
import { openStore } from "./store.ts"

let token = process.env.API_TOKEN
if (!token) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Set API_TOKEN to 32 random characters or more")
  }
  token = crypto.randomUUID()
  console.log(`API_TOKEN is not set. The access key for this run is ${token}`)
}

export default createApi({ token, store: openStore(process.env.DATABASE ?? "notes.sqlite") })

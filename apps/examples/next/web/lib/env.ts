/** Where the API is, as seen from the Next.js server. Checked when the app builds and starts. */

const value = process.env.API_URL ?? "http://localhost:3001"
if (!URL.canParse(value)) throw new Error(`API_URL is not a URL: ${value}`)

export const apiUrl: string = value.replace(/\/+$/, "")

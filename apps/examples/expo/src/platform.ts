/** What is specific to Expo: where tokens are kept, and which `fetch` streams. */

import * as SecureStore from "expo-secure-store"
import { fetch as expoFetch } from "expo/fetch"
import type { TokenStorage } from "./session"

/**
 * The Keychain on iOS and the Keystore on Android. Not AsyncStorage, which is a plain file
 * that a backup or a rooted device can read.
 */
export const secureStorage: TokenStorage = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  remove: (key) => SecureStore.deleteItemAsync(key),
}

/** Expo's `fetch` gives the response body as a stream, which server-sent events need. */
export const streamingFetch = expoFetch as unknown as typeof fetch

/** The API's address. `EXPO_PUBLIC_` values are compiled into the app: never put a secret in one. */
export const API_URL: string = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000"

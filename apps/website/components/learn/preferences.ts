"use client"

/** The reader's answers to the setup questions, kept in this browser's `localStorage`. */
import { useSyncExternalStore } from "react"
import { DEFAULT_PREFERENCES, type Preferences, parsePreferences } from "@/lib/learn/personalize"

const STORAGE_KEY = "bunny:learn:setup:v1"

let current: Preferences | undefined
const listeners = new Set<() => void>()

function load(): Preferences {
  try {
    return parsePreferences(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    // Storage can be blocked; the answers then last for this page only.
    return DEFAULT_PREFERENCES
  }
}

function read(): Preferences {
  current ??= load()
  return current
}

export function savePreferences(next: Preferences): void {
  current = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Kept in memory only.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return
    current = load()
    listener()
  }
  listeners.add(listener)
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

/** The defaults on the server and during hydration, then what this browser has stored. */
export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_PREFERENCES)
}

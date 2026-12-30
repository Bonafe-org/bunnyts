"use client"

/**
 * Which lessons a reader has finished, kept in this browser's `localStorage`. There are no
 * accounts: progress is a convenience, not a record.
 */
import { useSyncExternalStore } from "react"

export interface Progress {
  /** Ids of finished lessons. */
  readonly completed: readonly string[]
  /** Guided lessons: the positions of the checkpoints ticked so far. */
  readonly checkpoints: Readonly<Record<string, readonly number[]>>
}

const STORAGE_KEY = "bunny:learn:v1"
const EMPTY: Progress = { completed: [], checkpoints: {} }
const MAX_ENTRIES = 200

let current: Progress | undefined
const listeners = new Set<() => void>()

/** Anything can be in storage; keep only what has the expected shape. */
export function parseProgress(raw: string | null): Progress {
  if (!raw) return EMPTY
  try {
    const value: unknown = JSON.parse(raw)
    if (typeof value !== "object" || value === null) return EMPTY
    const { completed, checkpoints } = value as Record<string, unknown>
    const ids = Array.isArray(completed)
      ? completed.filter((id): id is string => typeof id === "string").slice(0, MAX_ENTRIES)
      : []
    const ticked: Record<string, readonly number[]> = {}
    if (typeof checkpoints === "object" && checkpoints !== null) {
      for (const [id, positions] of Object.entries(checkpoints).slice(0, MAX_ENTRIES)) {
        if (!Array.isArray(positions)) continue
        ticked[id] = positions
          .filter((position): position is number => Number.isInteger(position) && position >= 0)
          .slice(0, MAX_ENTRIES)
      }
    }
    return { completed: ids, checkpoints: ticked }
  } catch {
    return EMPTY
  }
}

function load(): Progress {
  try {
    return parseProgress(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    // Storage can be blocked; progress then lasts for this page only.
    return EMPTY
  }
}

function read(): Progress {
  current ??= load()
  return current
}

function write(next: Progress): void {
  current = next
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Kept in memory only.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  // Another tab changed it.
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

/** Empty on the server and during hydration, then what this browser has stored. */
export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, read, () => EMPTY)
}

export function markComplete(lessonId: string): void {
  const progress = read()
  if (progress.completed.includes(lessonId)) return
  write({ ...progress, completed: [...progress.completed, lessonId] })
}

/** Ticks or clears one checkpoint; the lesson is complete while all `total` are ticked. */
export function setCheckpoint(
  lessonId: string,
  position: number,
  on: boolean,
  total: number,
): void {
  const progress = read()
  const before = progress.checkpoints[lessonId] ?? []
  const ticked = on
    ? [...new Set([...before, position])]
    : before.filter((existing) => existing !== position)
  const done = Array.from({ length: total }, (_, index) => index).every((index) =>
    ticked.includes(index),
  )
  const others = progress.completed.filter((id) => id !== lessonId)
  write({
    completed: done ? [...others, lessonId] : others,
    checkpoints: { ...progress.checkpoints, [lessonId]: ticked },
  })
}

export function resetProgress(): void {
  write(EMPTY)
}

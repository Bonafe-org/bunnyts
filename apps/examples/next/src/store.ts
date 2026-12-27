/** Users and notes, in memory. Replace it with a database; the routes only use these functions. */

import type { Note, User } from "./contracts.ts"

interface StoredUser extends User {
  readonly passwordHash: string
}

const users = new Map<string, StoredUser>()
const notes = new Map<string, Note[]>()

// Checked when the email is unknown, so a wrong email takes as long as a wrong password.
const UNKNOWN_USER_HASH = await Bun.password.hash(crypto.randomUUID())

export async function addUser(email: string, password: string): Promise<User> {
  const user = { id: crypto.randomUUID(), email, passwordHash: await Bun.password.hash(password) }
  users.set(email, user)
  return { id: user.id, email }
}

export async function checkPassword(email: string, password: string): Promise<User | null> {
  const user = users.get(email)
  const matches = await Bun.password.verify(password, user?.passwordHash ?? UNKNOWN_USER_HASH)
  return user && matches ? { id: user.id, email: user.email } : null
}

export function listNotes(userId: string): readonly Note[] {
  return notes.get(userId) ?? []
}

export function addNote(userId: string, title: string): Note {
  const note = { id: crypto.randomUUID(), title, createdAt: new Date().toISOString() }
  notes.set(userId, [note, ...listNotes(userId)])
  return note
}

if (process.env.NODE_ENV !== "production") await addUser("demo@example.com", "demo-password")

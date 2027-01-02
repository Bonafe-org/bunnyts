import { RATE } from "./rates.ts"

export interface User {
  readonly id: string
  readonly name: string
  readonly age: number
}

// Two arrays are built here, and one of them is thrown away.
export function adultNames(users: User[]): string[] {
  return users.filter((user) => user.age >= 18).map((user) => user.name)
}

export const priced = (amounts: number[]): number[] =>
  amounts.map((amount) => amount * RATE).filter((amount) => amount > 10)

export function countAdults(users: User[]): number {
  return users.filter((u) => u.age >= 18).length
}

export function shareOfAdults(users: User[]): number {
  return users.length === 0 ? 0 : users.filter((u) => u.age >= 18).length / users.length
}

export function firstAdult(users: User[]): User | undefined {
  return users.filter((u) => u.age >= 18)[0]
}

export function byId(users: User[]): Record<string, string> {
  return users.reduce(
    (all, user) => ({ ...all, [user.id]: user.name }),
    {} as Record<string, string>,
  )
}

export function common(left: string[], right: string[]): string[] {
  return left.filter((value) => right.includes(value))
}

export function slug(text: string): string {
  return text.split(" ").join("-")
}

export function week(days: number): number {
  return days * (24 * 60 * 60 * 1000)
}

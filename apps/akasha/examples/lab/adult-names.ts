/** Two passes and an array that is thrown away: the most common case. */
interface User {
  name: string;
  age: number;
}

export function adultNames(users: User[]): string[] {
  return users.filter((user) => user.age >= 18).map((user) => user.name);
}

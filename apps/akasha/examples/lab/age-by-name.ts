/** Copies the whole result for every element, so the time grows with the square of the length. */
interface User {
  name: string;
  age: number;
}

export function ageByName(users: User[]): Record<string, number> {
  return users.reduce(
    (ages, user) => ({...ages, [user.name]: user.age}),
    {} as Record<string, number>
  );
}

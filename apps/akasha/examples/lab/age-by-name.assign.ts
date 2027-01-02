/** The usual advice for `ageByName`, and wrong for a user called `__proto__`. */
interface User {
  name: string;
  age: number;
}

export function ageByName(users: User[]): Record<string, number> {
  const ages: Record<string, number> = {};
  for (const user of users) ages[user.name] = user.age;
  return ages;
}

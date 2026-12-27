/** The renames every engine applies. */

export const isOurs = (specifier: unknown): specifier is string =>
  typeof specifier === "string" && specifier.startsWith("@hyper/")

export const newSpecifier = (specifier: string): string => specifier.replace("@hyper/", "@bunnyts/")

export const newName = (name: string): string =>
  name
    .replaceAll("HYPER", "BUNNY")
    .replaceAll("Hyper", "Bunny")
    .replace(/^hyper/, "bunny")

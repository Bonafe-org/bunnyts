#!/usr/bin/env bun
/**
 * Writes the public API to `docs/api/*.txt`, one line per export, member, command, or flag,
 * so a change to it shows up in review.
 *
 *   bun run api:update    # rewrite the files and list what broke
 *
 * `tools/__tests__/api-surface.test.ts` fails while the files are out of date.
 */

import { resolve } from "node:path"
import ts from "typescript"
import { COMMAND_HELP } from "../packages/cli/src/commands/help.ts"
import { defaultConfig, emptyLock } from "../packages/cli/src/config/index.ts"

const ROOT = resolve(import.meta.dir, "..")
const OUT = resolve(ROOT, "docs/api")

/** File name in `docs/api` → entry points whose exports are covered by the support policy. */
const ENTRIES: Readonly<Record<string, readonly string[]>> = {
  core: ["packages/core/src/index.ts", "packages/core/src/adapters/bun.ts"],
  client: ["packages/client/src/index.ts"],
}

const FORMAT =
  ts.TypeFormatFlags.NoTruncation |
  ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope |
  ts.TypeFormatFlags.WriteArrowStyleSignature

function isInternal(symbol: ts.Symbol, checker: ts.TypeChecker): boolean {
  if (symbol.name.startsWith("__")) return true
  if (symbol.getJsDocTags(checker).some((tag) => tag.name === "internal")) return true
  return (symbol.declarations ?? []).some(
    (node) =>
      ts.isPrivateIdentifier(ts.getNameOfDeclaration(node as ts.Declaration) ?? node) ||
      (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Private) !== 0,
  )
}

/** Paths differ per machine, and formatting is not part of the API. */
function clean(text: string): string {
  return text.replace(/import\("[^"]*"\)\./g, "").replace(/\s+/g, " ")
}

function describe(symbol: ts.Symbol, checker: ts.TypeChecker, at: ts.Node, prefix = ""): string[] {
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
  const name = `${prefix}${symbol.name}`
  const lines: string[] = []
  const members = (label: string, properties: readonly ts.Symbol[]) => {
    for (const member of properties) {
      // Members a class inherits from Error and the like belong to the platform.
      const own = member.declarations?.some((node) => !node.getSourceFile().isDeclarationFile)
      if (!own || isInternal(member, checker)) continue
      const optional = member.flags & ts.SymbolFlags.Optional ? "?" : ""
      const type = checker.typeToString(checker.getTypeOfSymbolAtLocation(member, at), at, FORMAT)
      lines.push(`${label}.${member.name}${optional}: ${clean(type)}`)
    }
  }

  if (target.flags & ts.SymbolFlags.ValueModule) {
    // `export * as route`: the namespace is its members.
    for (const member of checker.getExportsOfModule(target)) {
      if (!isInternal(member, checker)) lines.push(...describe(member, checker, at, `${name}.`))
    }
  } else if (target.flags & ts.SymbolFlags.Class) {
    const type = checker.getDeclaredTypeOfSymbol(target)
    const constructors = checker.getTypeOfSymbolAtLocation(target, at).getConstructSignatures()
    for (const signature of constructors) {
      lines.push(`class ${name} new ${clean(checker.signatureToString(signature, at, FORMAT))}`)
    }
    members(`class ${name}`, type.getProperties())
  } else if (target.flags & ts.SymbolFlags.Interface) {
    lines.push(`interface ${name}`)
    members(`interface ${name}`, checker.getDeclaredTypeOfSymbol(target).getProperties())
  } else if (target.flags & ts.SymbolFlags.TypeAlias) {
    const node = target.declarations?.find(ts.isTypeAliasDeclaration)
    const parameters = node?.typeParameters?.map((p) => p.getText()).join(", ")
    const heading = parameters ? `${name}<${parameters}>` : name
    lines.push(`type ${clean(heading)} = ${clean(node?.type.getText() ?? "unknown")}`)
  } else {
    const type = checker.getTypeOfSymbolAtLocation(target, at)
    const signatures = type.getCallSignatures()
    const kind = signatures.length > 0 ? "function" : "const"
    const shapes =
      signatures.length > 0
        ? signatures.map((signature) => checker.signatureToString(signature, at, FORMAT))
        : [checker.typeToString(type, at, FORMAT)]
    for (const shape of shapes) lines.push(`${kind} ${name}: ${clean(shape)}`)
  }
  return lines
}

function moduleSurface(entries: readonly string[]): string[] {
  const config = ts.readConfigFile(resolve(ROOT, "tsconfig.base.json"), ts.sys.readFile)
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, ROOT)
  const program = ts.createProgram(
    entries.map((entry) => resolve(ROOT, entry)),
    { ...options, noEmit: true },
  )
  const checker = program.getTypeChecker()
  return entries.flatMap((entry) => {
    const source = program.getSourceFile(resolve(ROOT, entry))
    const module = source && checker.getSymbolAtLocation(source)
    if (!source || !module) throw new Error(`${entry} has no exports`)
    const lines = checker
      .getExportsOfModule(module)
      .filter((symbol) => !isInternal(symbol, checker))
      .flatMap((symbol) => describe(symbol, checker, source))
    return [`# ${entry}`, ...lines.sort(), ""]
  })
}

function keys(value: unknown, path: string): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [path]
  const entries = Object.entries(value)
  if (entries.length === 0) return [path]
  return entries.flatMap(([key, inner]) => keys(inner, path ? `${path}.${key}` : key))
}

function cliSurface(): string[] {
  const commands = Object.entries(COMMAND_HELP).flatMap(([name, help]) => [
    `${name}: ${help.usage}`,
    ...help.options.map(([flag]) => `${name} ${flag}`),
  ])
  return [
    "# commands and flags",
    ...commands.sort(),
    "",
    "# bunny.config.json",
    ...keys(defaultConfig(), "").sort(),
    "",
    "# bunny.lock.json",
    ...keys(emptyLock(), "").sort(),
    "",
  ]
}

export function apiSurface(): ReadonlyMap<string, string> {
  const files = new Map<string, string>()
  for (const [name, entries] of Object.entries(ENTRIES)) {
    files.set(name, moduleSurface(entries).join("\n"))
  }
  files.set("cli", cliSurface().join("\n"))
  return files
}

export async function committedSurface(name: string): Promise<string> {
  const file = Bun.file(resolve(OUT, `${name}.txt`))
  return (await file.exists()) ? await file.text() : ""
}

/** Lines that were there before and are gone: a removed or changed piece of the API. */
export function brokenLines(before: string, after: string): string[] {
  const kept = new Set(after.split("\n"))
  return before.split("\n").filter((line) => line !== "" && !kept.has(line))
}

if (import.meta.main) {
  let broken = 0
  for (const [name, surface] of apiSurface()) {
    for (const line of brokenLines(await committedSurface(name), surface)) {
      broken++
      console.log(`changed or removed in ${name}: ${line}`)
    }
    await Bun.write(resolve(OUT, `${name}.txt`), surface)
  }
  console.log(
    broken > 0
      ? `${broken} line(s) changed or removed. Say so in CHANGELOG.md, with (BREAKING) if callers must change.`
      : "docs/api is up to date; nothing was removed.",
  )
}

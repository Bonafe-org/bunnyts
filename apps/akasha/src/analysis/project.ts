/** A TypeScript language service over a few files, where any file's text can be replaced in memory. */
import { dirname, resolve } from "node:path"
import ts from "typescript"
import { AkashaError } from "../errors.ts"

const DEFAULT_OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2024,
  lib: ["lib.es2024.d.ts", "lib.dom.d.ts"],
  module: ts.ModuleKind.Preserve,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  strict: true,
  skipLibCheck: true,
}

/** Options Akasha depends on, whatever the project's tsconfig says. */
const FORCED_OPTIONS: ts.CompilerOptions = {
  allowJs: true,
  noEmit: true,
  allowImportingTsExtensions: true,
  composite: false,
  incremental: false,
  declaration: false,
  declarationMap: false,
  isolatedDeclarations: false,
  noUnusedLocals: false,
  noUnusedParameters: false,
}

/** TypeScript looks files up by this exact spelling, so every lookup goes through it. */
const normal = (path: string): string => resolve(path).replaceAll("\\", "/")

function readOptions(near: string): ts.CompilerOptions {
  const config = ts.findConfigFile(dirname(near), ts.sys.fileExists)
  if (config === undefined) return DEFAULT_OPTIONS
  const { config: json } = ts.readConfigFile(config, ts.sys.readFile)
  // No file list is wanted from the config, so the host finds none.
  const host: ts.ParseConfigHost = { ...ts.sys, readDirectory: () => [] }
  return ts.parseJsonConfigFileContent(json ?? {}, host, dirname(config)).options
}

export class Project {
  readonly #service: ts.LanguageService
  readonly #texts = new Map<string, { text: string; version: number }>()

  constructor(files: readonly string[]) {
    const first = files[0]
    if (first === undefined) throw new AkashaError("not_found", "no source files")
    const options = { ...readOptions(first), ...FORCED_OPTIONS }
    const roots = files.map(normal)
    for (const file of roots) {
      const text = ts.sys.readFile(file)
      if (text === undefined) throw new AkashaError("not_found", `cannot read ${file}`)
      this.#texts.set(file, { text, version: 1 })
    }
    const snapshots = new Map<string, ts.IScriptSnapshot>()
    this.#service = ts.createLanguageService({
      getCompilationSettings: () => options,
      getScriptFileNames: () => roots,
      getScriptVersion: (file) => String(this.#texts.get(file)?.version ?? 0),
      getScriptSnapshot: (file) => {
        const own = this.#texts.get(file)
        if (own !== undefined) return ts.ScriptSnapshot.fromString(own.text)
        const cached = snapshots.get(file)
        if (cached !== undefined) return cached
        const text = ts.sys.readFile(file)
        if (text === undefined) return undefined
        const snapshot = ts.ScriptSnapshot.fromString(text)
        snapshots.set(file, snapshot)
        return snapshot
      },
      getCurrentDirectory: () => dirname(first),
      getDefaultLibFileName: (opts) => ts.getDefaultLibFilePath(opts),
      fileExists: ts.sys.fileExists,
      readFile: ts.sys.readFile,
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
    })
  }

  get checker(): ts.TypeChecker {
    return this.#program().getTypeChecker()
  }

  text(file: string): string {
    return this.#entry(file).text
  }

  source(file: string): ts.SourceFile {
    const source = this.#program().getSourceFile(normal(file))
    if (source === undefined) throw new AkashaError("not_found", `${file} is not in the project`)
    return source
  }

  syntaxErrors(file: string): string[] {
    return this.#service.getSyntacticDiagnostics(normal(file)).map(describe)
  }

  /** Runs `read` with the file's text replaced, then puts the real text back. */
  withText<T>(file: string, text: string, read: () => T): T {
    const entry = this.#entry(file)
    const before = entry.text
    entry.text = text
    entry.version++
    try {
      return read()
    } finally {
      entry.text = before
      entry.version++
    }
  }

  /** Syntax and type errors in one file. */
  errors(file: string): string[] {
    const path = normal(file)
    const syntax = this.#service.getSyntacticDiagnostics(path)
    const found = syntax.length > 0 ? syntax : this.#service.getSemanticDiagnostics(path)
    return found.filter((d) => d.category === ts.DiagnosticCategory.Error).map(describe)
  }

  #entry(file: string): { text: string; version: number } {
    const entry = this.#texts.get(normal(file))
    if (entry === undefined) throw new AkashaError("not_found", `${file} is not in the project`)
    return entry
  }

  #program(): ts.Program {
    const program = this.#service.getProgram()
    if (program === undefined)
      throw new AkashaError("execution_failed", "TypeScript gave no program")
    return program
  }
}

function describe(diagnostic: ts.Diagnostic): string {
  return `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")}`
}

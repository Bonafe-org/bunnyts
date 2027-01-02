/** Describes what values a parameter can take, read from its TypeScript type. */
import ts from "typescript"
import type { FunctionNode } from "../analysis/functions.ts"
import type { AbiParam } from "../contracts/index.ts"

export type Shape =
  | { readonly kind: "number" | "integer" | "string" | "boolean" | "json" }
  | { readonly kind: "literal"; readonly value: string | number | boolean | null | undefined }
  | { readonly kind: "array"; readonly element: Shape }
  | { readonly kind: "tuple"; readonly elements: readonly Shape[] }
  | {
      readonly kind: "object"
      readonly fields: readonly {
        readonly name: string
        readonly shape: Shape
        readonly optional: boolean
      }[]
    }
  | { readonly kind: "record"; readonly value: Shape }
  | { readonly kind: "union"; readonly options: readonly Shape[] }

export type ShapeResult =
  | { readonly ok: true; readonly shapes: readonly Shape[] }
  | { readonly ok: false; readonly reason: string }

class NotGeneratable extends Error {}

const MAX_DEPTH = 6

function shapeOf(checker: ts.TypeChecker, type: ts.Type, at: ts.Node, depth: number): Shape {
  const unable = (why: string): never => {
    throw new NotGeneratable(`${checker.typeToString(type, at)} ${why}`)
  }
  if (depth > MAX_DEPTH) return unable("is nested too deeply")
  const next = (inner: ts.Type): Shape => shapeOf(checker, inner, at, depth + 1)
  const { flags } = type

  if (type.isStringLiteral() || type.isNumberLiteral())
    return { kind: "literal", value: type.value }
  if (flags & ts.TypeFlags.BooleanLiteral) {
    return { kind: "literal", value: checker.typeToString(type) === "true" }
  }
  if (flags & ts.TypeFlags.Null) return { kind: "literal", value: null }
  if (flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Void))
    return { kind: "literal", value: undefined }
  if (flags & ts.TypeFlags.Boolean) return { kind: "boolean" }
  if (flags & ts.TypeFlags.Number) return { kind: "number" }
  if (flags & ts.TypeFlags.String) return { kind: "string" }
  if (type.isUnion()) return { kind: "union", options: type.types.map(next) }
  if (flags & ts.TypeFlags.Any) return unable("says nothing about the values")
  if (flags & ts.TypeFlags.Unknown) return { kind: "json" }
  if (flags & ts.TypeFlags.TypeParameter) return unable("is a type parameter")
  if (!(flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)))
    return unable("cannot be generated")

  if (checker.isTupleType(type)) {
    return { kind: "tuple", elements: checker.getTypeArguments(type as ts.TypeReference).map(next) }
  }
  if (checker.isArrayType(type)) {
    return { kind: "array", element: next(checker.getTypeArguments(type as ts.TypeReference)[0]!) }
  }
  if (type.getCallSignatures().length > 0) return unable("is a function")
  // A class from the project or a built-in such as Map needs its own constructor.
  if (type.isClass() || /^(?:Map|Set|Date|RegExp|Promise|.*Array)$/.test(type.symbol?.name ?? "")) {
    return unable("is a class")
  }
  const properties = checker.getPropertiesOfType(type)
  const index = checker.getIndexTypeOfType(type, ts.IndexKind.String)
  if (index !== undefined && properties.length === 0) return { kind: "record", value: next(index) }
  return {
    kind: "object",
    fields: properties.map((property) => {
      const optional = (property.flags & ts.SymbolFlags.Optional) !== 0
      const declared = checker.getTypeOfSymbolAtLocation(property, at)
      return {
        name: property.name,
        shape: next(optional ? checker.getNonNullableType(declared) : declared),
        optional,
      }
    }),
  }
}

/** One shape for each parameter, or why one of them needs inputs written by hand. */
export function shapesOfParameters(checker: ts.TypeChecker, fn: FunctionNode): ShapeResult {
  const shapes: Shape[] = []
  for (const parameter of fn.parameters) {
    const name = parameter.name.getText()
    if (parameter.dotDotDotToken !== undefined) {
      return { ok: false, reason: `...${name} takes any number of arguments` }
    }
    try {
      const type = checker.getTypeAtLocation(parameter)
      const optional = parameter.questionToken !== undefined || parameter.initializer !== undefined
      const shape = shapeOf(
        checker,
        optional ? checker.getNonNullableType(type) : type,
        parameter,
        0,
      )
      const absent: Shape = { kind: "literal", value: undefined }
      shapes.push(optional ? { kind: "union", options: [shape, absent] } : shape)
    } catch (error) {
      if (!(error instanceof NotGeneratable)) throw error
      return { ok: false, reason: `${name}: ${error.message}` }
    }
  }
  return { ok: true, shapes }
}

/** The shapes of a native function's arguments, which allow nothing it could not receive. */
export function shapesOfInterface(params: readonly AbiParam[]): Shape[] {
  return params.map((param) => {
    const number: Shape = { kind: param.startsWith("f64") ? "number" : "integer" }
    return param.endsWith("[]") ? { kind: "array", element: number } : number
  })
}

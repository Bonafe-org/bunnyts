/**
 * Projects the typed HTTP errors a route can fail with into its contract (`throws` and `errors`),
 * so OpenAPI, the client manifest and generated clients describe them.
 *
 * A handler's error channel exists only in the type system, so a route names its errors with
 * `fails`. The status and code come from each class's `TaggedHttpError` defaults.
 */

import type { StandardSchemaV1, TypedResponse } from "@bunnyts/core"
import { Schema } from "effect"
import { type EffectDecoderSchema, effectSchema } from "./schema.ts"

type ErrorBody = EffectDecoderSchema<unknown>

/** The HTTP status and wire code a `TaggedHttpError` class answers with by default. */
export interface HttpErrorContract<
  Tag extends string = string,
  Status extends number = number,
  Code extends string = string,
> {
  readonly tag: Tag
  readonly status: Status
  readonly code: Code
}

/** The body `errorResponse()` sends for an error with this status and code. */
export interface HttpErrorBody<Status extends number = number, Code extends string = string> {
  readonly error: {
    readonly status: Status
    readonly code: Code
    readonly message: string
    readonly why?: string
    readonly fix?: string
    readonly links?: readonly string[]
    readonly details?: Record<string, unknown>
  }
}

/**
 * The typed responses a list of error classes stands for: what `effectRoute().fails(...)`
 * records in the route's type, so typed clients know each failure's status and body.
 */
export type FailureResponse<Declared> = Declared extends {
  readonly contract: HttpErrorContract<string, infer Status, infer Code>
}
  ? TypedResponse<Status, HttpErrorBody<Status, Code>>
  : never

/** Anything that states its contract: every `TaggedHttpError` class does. */
export interface DeclaresHttpError {
  readonly contract: HttpErrorContract
}

/** The entries `fails` adds to a route. */
export interface ProjectedErrors {
  readonly throws: Record<number, StandardSchemaV1>
  readonly errors: Record<string, StandardSchemaV1>
}

/** The body `errorResponse()` sends for one error: `{ error: { status, code, message, ... } }`. */
function errorBody(contract: HttpErrorContract): ErrorBody {
  return Schema.Struct({
    error: Schema.Struct({
      status: Schema.Literal(contract.status),
      code: Schema.Literal(contract.code),
      message: Schema.String,
      why: Schema.optionalKey(Schema.String),
      fix: Schema.optionalKey(Schema.String),
      links: Schema.optionalKey(Schema.Array(Schema.String)),
      details: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
    }),
  })
}

/**
 * Build the `throws` (by status) and `errors` (by code) entries for a list of error classes.
 * Errors that share a status become one union under it.
 */
export function projectErrors(declared: readonly DeclaresHttpError[]): ProjectedErrors {
  const byCode = new Map<string, ErrorBody>()
  const byStatus = new Map<number, ErrorBody[]>()
  for (const { contract } of declared) {
    if (byCode.has(contract.code)) continue
    const body = errorBody(contract)
    byCode.set(contract.code, body)
    const sameStatus = byStatus.get(contract.status)
    if (sameStatus) sameStatus.push(body)
    else byStatus.set(contract.status, [body])
  }

  const throws: Record<number, StandardSchemaV1> = {}
  for (const [status, bodies] of byStatus) {
    throws[status] = effectSchema(bodies.length === 1 ? bodies[0]! : Schema.Union(bodies))
  }
  const errors: Record<string, StandardSchemaV1> = {}
  for (const [code, body] of byCode) errors[code] = effectSchema(body)
  return { throws, errors }
}

/**
 * Add the projection of `declared` to a route's own `throws` and `errors`.
 * What the route declares by hand wins for the same status or code.
 */
export function withProjectedErrors(
  declared: readonly DeclaresHttpError[] | undefined,
  own: {
    readonly throws?: Readonly<Record<number, StandardSchemaV1>> | undefined
    readonly errors?: Readonly<Record<string, StandardSchemaV1>> | undefined
  },
): {
  readonly throws?: Record<number, StandardSchemaV1>
  readonly errors?: Record<string, StandardSchemaV1>
} {
  if (declared === undefined || declared.length === 0) {
    return {
      ...(own.throws !== undefined && { throws: { ...own.throws } }),
      ...(own.errors !== undefined && { errors: { ...own.errors } }),
    }
  }
  const projected = projectErrors(declared)
  return {
    throws: { ...projected.throws, ...own.throws },
    errors: { ...projected.errors, ...own.errors },
  }
}

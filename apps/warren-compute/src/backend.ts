/** What a compute backend is, and the registry that picks one for each request. */
import {
  CAPABILITIES,
  type CapabilityName,
  ComputeFailure,
  type ComputeLimits,
  type ComputeRequest,
  type ComputeResult,
  COMPUTE_SCHEMA_VERSION,
  isCapabilityName,
} from "bunny-warren/compute"
import { resolveRoot } from "./paths.ts"
import { instruments } from "./telemetry.ts"

export type BackendStatus =
  | { readonly available: true; readonly version: string; readonly capabilities: readonly string[] }
  | { readonly available: false; readonly reason: string }

/** A request after the registry checked it: the input matches the capability's schema. */
export interface BackendRequest {
  readonly id: string
  readonly capability: CapabilityName
  /** `root`, where the capability has one, is already resolved and authorised. */
  readonly input: Record<string, unknown>
  readonly limits: ComputeLimits
  readonly deadlineMs: number
}

export interface BackendOutput {
  readonly output: Record<string, unknown>
  readonly truncated: boolean
}

export interface ComputeBackend {
  readonly name: string
  /** Version and capabilities, or why the backend cannot be used. Must not throw. */
  probe(): Promise<BackendStatus>
  /**
   * Runs one request. Rejects with a `ComputeFailure`; when `signal` aborts, with
   * `signal.reason`. Must leave nothing running once it settles.
   */
  run(request: BackendRequest, signal: AbortSignal): Promise<BackendOutput>
}

export interface RegistryOptions {
  /** In order of preference. The last should be the one that is always available. */
  readonly backends: readonly ComputeBackend[]
  /** Directories requests may read. A request naming any other root is refused. */
  readonly roots: readonly string[]
  readonly onLog?: (message: string) => void
}

interface Probed {
  readonly backend: ComputeBackend
  readonly version: string
  readonly capabilities: ReadonlySet<string>
}

/** These would repeat on any backend, so trying the next one only hides them. */
const NO_FALLBACK: ReadonlySet<string> = new Set([
  "invalid_input",
  "deadline_exceeded",
  "cancelled",
  "resource_exhausted",
])

export class ComputeRegistry {
  readonly #o: RegistryOptions
  #probed: readonly Probed[] = []

  constructor(options: RegistryOptions) {
    if (options.roots.length === 0) throw new Error("at least one authorised root is required")
    this.#o = options
  }

  /** Asks every backend what it offers. Call before use, and again to notice a change. */
  async refresh(): Promise<void> {
    const probed: Probed[] = []
    for (const backend of this.#o.backends) {
      const status = await backend.probe()
      if (!status.available) {
        this.#o.onLog?.(`compute backend ${backend.name} unavailable: ${status.reason}`)
        continue
      }
      const known = status.capabilities.filter(isCapabilityName)
      const unknown = status.capabilities.filter((c) => !isCapabilityName(c))
      if (unknown.length > 0) {
        this.#o.onLog?.(
          `compute backend ${backend.name} offers capabilities outside the contract; ignored`,
        )
      }
      probed.push({ backend, version: status.version, capabilities: new Set(known) })
    }
    this.#probed = probed
  }

  /** Capabilities at least one available backend offers, sorted. */
  capabilities(): string[] {
    return [...new Set(this.#probed.flatMap((p) => [...p.capabilities]))].sort()
  }

  /** Names of the available backends, in order of preference. */
  backends(): string[] {
    return this.#probed.map((p) => p.backend.name)
  }

  /** Runs `request` on the first backend offering its capability, then on the next. */
  async execute(id: string, request: ComputeRequest, signal: AbortSignal): Promise<ComputeResult> {
    const started = performance.now()
    const { capability } = request
    try {
      if (!isCapabilityName(capability)) {
        throw new ComputeFailure("unsupported", `unknown capability ${capability}`)
      }
      const spec = CAPABILITIES[capability]
      const parsed = spec.input.safeParse(request.input)
      if (!parsed.success) {
        throw new ComputeFailure("invalid_input", `input does not match ${capability}`)
      }
      const input: Record<string, unknown> = { ...parsed.data }
      if (typeof input["root"] === "string") {
        input["root"] = await resolveRoot(input["root"], this.#o.roots)
      }
      const candidates = this.#probed.filter((p) => p.capabilities.has(capability))
      if (candidates.length === 0) {
        throw new ComputeFailure("unsupported", `no available backend offers ${capability}`)
      }

      const stop = new AbortController()
      const cancel = (): void => stop.abort(new ComputeFailure("cancelled", "cancelled"))
      if (signal.aborted) cancel()
      else signal.addEventListener("abort", cancel, { once: true })
      const timer = setTimeout(
        () =>
          stop.abort(
            new ComputeFailure("deadline_exceeded", `no result within ${request.deadlineMs} ms`),
          ),
        request.deadlineMs,
      )

      try {
        const backendRequest: BackendRequest = {
          id,
          capability,
          input,
          limits: request.limits,
          deadlineMs: request.deadlineMs,
        }
        let fallback: { from: string; code: ComputeFailure["code"] } | undefined
        for (const [i, candidate] of candidates.entries()) {
          try {
            const result = await this.#runOn(candidate, backendRequest, stop.signal)
            const durationMs = performance.now() - started
            const attributes = {
              "warren.compute.capability": capability,
              "warren.compute.backend": candidate.backend.name,
            }
            instruments.durationMs.record(durationMs, attributes)
            return {
              schemaVersion: COMPUTE_SCHEMA_VERSION,
              capability,
              output: result.output,
              truncated: result.truncated,
              provenance: {
                backend: candidate.backend.name,
                backendVersion: candidate.version,
                durationMs: Math.round(durationMs),
                ...(fallback === undefined ? {} : { fallback }),
              },
            }
          } catch (err) {
            const failure = toFailure(err)
            const last = i === candidates.length - 1
            if (last || NO_FALLBACK.has(failure.code)) throw failure
            // Not silent: logged, counted, and carried in the result's provenance.
            fallback ??= { from: candidate.backend.name, code: failure.code }
            instruments.fallbacks.add(1, {
              "warren.compute.capability": capability,
              "warren.compute.backend": candidate.backend.name,
              "warren.compute.error": failure.code,
            })
            this.#o.onLog?.(
              `compute backend ${candidate.backend.name} failed ${capability} (${failure.code}); trying ${candidates[i + 1]!.backend.name}`,
            )
          }
        }
        throw new ComputeFailure("backend_failed", "no backend answered")
      } finally {
        clearTimeout(timer)
        signal.removeEventListener("abort", cancel)
      }
    } catch (err) {
      const failure = toFailure(err)
      instruments.failures.add(1, {
        "warren.compute.capability": capability,
        "warren.compute.error": failure.code,
      })
      throw failure
    }
  }

  /** One backend, with its answer checked against the contract before it is believed. */
  async #runOn(
    candidate: Probed,
    request: BackendRequest,
    signal: AbortSignal,
  ): Promise<BackendOutput> {
    signal.throwIfAborted()
    const result = await candidate.backend.run(request, signal)
    const output = CAPABILITIES[request.capability].output.safeParse(result.output)
    if (!output.success) {
      throw new ComputeFailure(
        "backend_failed",
        `${candidate.backend.name} returned output that does not match ${request.capability}`,
      )
    }
    const bytes = Buffer.byteLength(JSON.stringify(output.data))
    if (bytes > request.limits.maxOutputBytes) {
      throw new ComputeFailure(
        "resource_exhausted",
        `output of ${bytes} bytes exceeds maxOutputBytes ${request.limits.maxOutputBytes}`,
      )
    }
    return { output: output.data, truncated: result.truncated === true }
  }
}

/** Anything a backend threw, as a contract error. Unknown errors keep their text out. */
export function toFailure(err: unknown): ComputeFailure {
  if (err instanceof ComputeFailure) return err
  return new ComputeFailure("backend_failed", "backend raised an unexpected error")
}

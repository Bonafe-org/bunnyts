/** The task handler: check the request against the policy, run it, report how it ended. */
import { PermanentFailure, type TaskHandler } from "bunny-warren/worker"
import { type Engine, run } from "./docker.ts"
import { Denied, plan, type Policy } from "./policy.ts"

export function sandboxHandler(engine: Engine, policy: Policy): TaskHandler {
  return async (ctx) => {
    let p
    try {
      p = plan(policy, ctx.task.input)
    } catch (err) {
      if (err instanceof Denied) throw new PermanentFailure(`sandbox refused: ${err.message}`)
      throw err
    }
    // Recorded on the task before anything runs: which rules this execution got.
    ctx.progress({
      message:
        `sandbox allowed: profile ${p.profile}, isolation ${p.isolation}, program ${p.command[0]}, ` +
        `workspace ${p.workspace === null ? "none" : "read-only"}, network none, ` +
        `${p.limits.timeoutMs} ms, ${p.limits.memoryMb} MB, ${p.limits.cpus} cpu, ${p.limits.pids} pids`,
    })
    // An engine failure is thrown as it is, and the task is tried again.
    const outcome = await run(engine, ctx.task.id, p, ctx.signal)
    return {
      ...outcome,
      profile: p.profile,
      isolation: p.isolation,
      image: p.image,
      limits: p.limits,
      attempt: ctx.attempt,
    }
  }
}

/** Labels a sandbox worker registers: `sandbox`, and one per profile it can run. */
export function sandboxLabels(policy: Policy): string[] {
  return ["sandbox", ...Object.keys(policy.profiles).map((name) => `sandbox:${name}`)]
}

/** Records a person's intervention as an event of the project. */
import type { SQL } from "bun"
import type { Actor } from "../domain/actor.ts"
import { buildEnvelope, type Envelope } from "../domain/envelope.ts"
import { WarrenError } from "../errors.ts"
import { appendEvent } from "../events/publish.ts"
import {
  INTERVENTION_MESSAGE,
  type Intervention,
  type NewIntervention,
  type Recipient,
} from "./domain.ts"

export interface Sent {
  readonly intervention: Intervention
  readonly seq: string
  /** True when this id had been sent before; `intervention` is then the first one. */
  readonly duplicate: boolean
}

function fromEnvelope(envelope: Envelope): Intervention {
  return {
    id: envelope.id,
    kind: "message",
    to: envelope.payload["to"] as Recipient,
    text: envelope.payload["text"] as string,
    by: envelope.actor.id,
    at: envelope.time,
  }
}

/** The recipient has to be something a member of this project can already see. */
async function assertRecipient(tx: SQL, projectId: string, to: Recipient): Promise<void> {
  if (to.kind === "actor") {
    const member = await tx`
      SELECT 1 FROM membership WHERE project_id = ${projectId} AND actor_id = ${to.actorId}`
    if (member.length === 0) throw new WarrenError(404, "not_found", "no such member")
  }
  if (to.kind === "task") {
    const task = await tx`
      SELECT 1 FROM task WHERE id = ${to.taskId} AND project_id = ${projectId}`
    if (task.length === 0) throw new WarrenError(404, "not_found", "task not found")
  }
}

/**
 * A message from a person to the project, one member or one task. It is stored as an
 * event and nothing else: readers find it in the event log, attributed to the sender.
 * Only a person may send one, so that text an agent read cannot speak with a person's
 * voice. The caller has already checked write access to the project.
 */
export async function sendIntervention(
  sql: SQL,
  projectId: string,
  actor: Actor,
  input: NewIntervention,
  correlationId: string,
): Promise<Sent> {
  if (actor.kind !== "human") {
    throw new WarrenError(403, "forbidden", "only a person can intervene")
  }
  return sql.begin(async (tx) => {
    await assertRecipient(tx, projectId, input.to)
    const appended = await appendEvent(
      tx,
      buildEnvelope(
        {
          ...(input.id !== undefined && { id: input.id }),
          type: INTERVENTION_MESSAGE,
          schemaVersion: 1,
          payload: { to: input.to, text: input.text },
          ...(input.to.kind === "task" && { context: { taskId: input.to.taskId } }),
        },
        { projectId, actor, correlationId },
      ),
    )
    // The id was already used by an event that is not a message, or by someone else.
    if (
      appended.duplicate &&
      (appended.envelope.type !== INTERVENTION_MESSAGE || appended.envelope.actor.id !== actor.id)
    ) {
      throw new WarrenError(409, "event_id_conflict", "event id is already in use")
    }
    return {
      intervention: fromEnvelope(appended.envelope),
      seq: appended.seq,
      duplicate: appended.duplicate,
    }
  })
}

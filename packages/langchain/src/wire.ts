/** What goes over the wire: LangChain messages as plain objects, and the events of a run. */

import { type BaseMessage, isBaseMessage } from "@langchain/core/messages"

/** A message as a client reads it. Provider-specific fields stay on the server. */
export interface WireMessage {
  readonly type: string
  readonly content: unknown
  readonly id?: string
  readonly name?: string
  readonly tool_calls?: unknown
  readonly tool_call_id?: string
  readonly status?: string
  readonly usage_metadata?: unknown
}

type MessageFields = Partial<
  Record<"tool_calls" | "tool_call_id" | "status" | "usage_metadata", unknown>
>

function plainMessage(message: BaseMessage): WireMessage {
  const fields: MessageFields = message as BaseMessage & MessageFields
  const toolCalls = fields.tool_calls
  return {
    type: message.getType(),
    content: message.content,
    ...(message.id !== undefined && { id: message.id }),
    ...(message.name !== undefined && { name: message.name }),
    ...(Array.isArray(toolCalls) && toolCalls.length > 0 && { tool_calls: toolCalls }),
    ...(typeof fields.tool_call_id === "string" && { tool_call_id: fields.tool_call_id }),
    ...(typeof fields.status === "string" && { status: fields.status }),
    ...(fields.usage_metadata !== undefined && { usage_metadata: fields.usage_metadata }),
  }
}

/**
 * JSON for a value LangChain produced. A message becomes `{ type, content, ... }` and not the
 * constructor record its own `toJSON()` gives, which carries every provider field.
 */
export function toWire(value: unknown): string {
  const json = JSON.stringify(value, function (this: Record<string, unknown>, key, current) {
    // `current` has been through `toJSON()` already; the holder still has the message.
    const original = key === "" ? value : this[key]
    return isBaseMessage(original) ? plainMessage(original) : (current as unknown)
  })
  return json ?? "null"
}
